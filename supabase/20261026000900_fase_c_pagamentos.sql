-- 0900 (fase C): pagamentos de mensalidade por M-Pesa / e-Mola com confirmação manual do administrador.
-- Pode ser executada mais de uma vez. Requer 0100 a 0800.
-- Não há integração automática com M-Pesa/e-Mola: o utilizador paga fora da plataforma e submete a
-- referência e o comprovativo; só o administrador confirma (activa 30 dias a partir da confirmação).
-- A tabela antiga "subscriptions" fica apenas como histórico (as funções antigas deixam de ser executáveis).

-- ===== 1) Números oficiais de pagamento (configurados pelo administrador, com histórico) =====
create table if not exists public.payment_accounts (
  method text primary key check (method in ('mpesa', 'emola')),
  number text check (number is null or number ~ '^\+?[0-9 ]{7,20}$'),
  holder text check (holder is null or char_length(holder) <= 120),
  active boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.payment_accounts (method) values ('mpesa'), ('emola') on conflict do nothing;

create table if not exists public.payment_account_history (
  id bigint generated always as identity primary key,
  method text not null,
  old_number text, new_number text,
  old_holder text, new_holder text,
  old_active boolean, new_active boolean,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);

-- ===== 2) Pagamentos =====
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,  -- o histórico financeiro não se apaga
  method text not null check (method in ('mpesa', 'emola')),
  reference text not null check (char_length(btrim(reference)) between 4 and 60),
  reference_norm text generated always as (upper(regexp_replace(reference, '\s', '', 'g'))) stored,
  payer_phone text not null check (payer_phone ~ '^\+?[0-9 ]{7,20}$'),
  submitted_amount numeric(12,2) not null check (submitted_amount > 0),
  expected_amount numeric(12,2) not null check (expected_amount > 0),   -- valor da mensalidade, fixado pelo servidor
  confirmed_amount numeric(12,2) check (confirmed_amount is null or confirmed_amount > 0),
  transaction_date date not null,
  proof_path text,
  status text not null default 'pendente' check (status in ('pendente', 'em_verificacao', 'confirmado', 'rejeitado')),
  verified_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz,
  rejection_reason text,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'confirmado' or (confirmed_at is not null and starts_at is not null and ends_at is not null and confirmed_amount is not null)),
  check (status <> 'rejeitado' or rejection_reason is not null)
);
-- Impede referências duplicadas (um pagamento rejeitado liberta a referência).
create unique index if not exists payments_reference_unique on public.payments (method, reference_norm) where status <> 'rejeitado';
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create index if not exists payments_status_idx on public.payments (status, created_at desc);
create index if not exists payments_ends_idx on public.payments (user_id, ends_at) where status = 'confirmado';

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments for each row execute function public.set_updated_at();

-- ===== 3) RLS =====
alter table public.payment_accounts enable row level security;
alter table public.payment_account_history enable row level security;
alter table public.payments enable row level security;

drop policy if exists payment_accounts_select on public.payment_accounts;
create policy payment_accounts_select on public.payment_accounts for select to authenticated using (true);
drop policy if exists payment_history_select on public.payment_account_history;
create policy payment_history_select on public.payment_account_history for select to authenticated using (public.is_admin());
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (payments.user_id = auth.uid() or public.is_admin());

do $$
declare r record;
begin
  for r in select * from (values
    ('payment_accounts','insert'), ('payment_accounts','update'), ('payment_accounts','delete'),
    ('payment_account_history','insert'), ('payment_account_history','update'), ('payment_account_history','delete'),
    ('payments','insert'), ('payments','update'), ('payments','delete')
  ) as t(tbl, cmd)
  loop
    execute format('drop policy if exists %I on public.%I', 'deny_' || r.cmd, r.tbl);
    execute format('create policy %I on public.%I as restrictive for %s to authenticated %s',
      'deny_' || r.cmd, r.tbl, r.cmd,
      case when r.cmd = 'insert' then 'with check (false)' else 'using (false)' end);
  end loop;
end $$;

revoke all on public.payment_accounts, public.payment_account_history, public.payments from anon, authenticated;
grant select on public.payment_accounts, public.payment_account_history, public.payments to authenticated;

-- ===== 4) Números oficiais: só o administrador, com histórico =====
create or replace function public.admin_set_payment_account(p_method text, p_number text, p_holder text, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.payment_accounts%rowtype;
begin
  perform public.assert_admin();
  select * into o from public.payment_accounts where method = p_method for update;
  if not found then raise exception 'Método inválido'; end if;
  if coalesce(p_active, false) and nullif(btrim(p_number), '') is null then
    raise exception 'Indique o número para activar este método';
  end if;
  insert into public.payment_account_history (method, old_number, new_number, old_holder, new_holder, old_active, new_active, changed_by)
  values (p_method, o.number, nullif(btrim(p_number), ''), o.holder, nullif(btrim(p_holder), ''), o.active, coalesce(p_active, false), auth.uid());
  update public.payment_accounts
     set number = nullif(btrim(p_number), ''), holder = nullif(btrim(p_holder), ''),
         active = coalesce(p_active, false), updated_at = now(), updated_by = auth.uid()
   where method = p_method;
  perform public.log_audit('pagamento_conta', 'payment_accounts', p_method, jsonb_build_object('active', coalesce(p_active, false)));
end $$;

-- ===== 5) Submissão do pagamento pelo utilizador (só para a própria conta) =====
create or replace function public.submit_payment(
  p_method text, p_reference text, p_payer_phone text, p_amount numeric,
  p_transaction_date date, p_proof_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_role public.user_role;
  v_fee numeric;
  v_id uuid;
  v_ref text := btrim(coalesce(p_reference, ''));
begin
  if uid is null or not public.is_active_account() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  select role into v_role from public.profiles where id = uid;
  if v_role not in ('agricultor', 'comprador') then raise exception 'Só agricultores e compradores pagam mensalidade'; end if;
  if p_method not in ('mpesa', 'emola') then raise exception 'Escolha M-Pesa ou e-Mola'; end if;
  if not exists (select 1 from public.payment_accounts where method = p_method and active and number is not null) then
    raise exception 'Este método de pagamento ainda não está disponível';
  end if;
  if char_length(v_ref) < 4 then raise exception 'Indique a referência da transacção'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Indique o valor pago'; end if;
  if p_transaction_date is null or p_transaction_date > current_date or p_transaction_date < current_date - 90 then
    raise exception 'Data da transacção inválida';
  end if;
  if p_proof_path is null or p_proof_path not like (uid::text || '/%') or p_proof_path like '%..%'
     or not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_proof_path) then
    raise exception 'Anexe o comprovativo do pagamento';
  end if;
  if exists (select 1 from public.payments where user_id = uid and status in ('pendente', 'em_verificacao')) then
    raise exception 'Já tem um pagamento em análise. Aguarde a decisão da administração.';
  end if;
  select value::numeric into v_fee from public.app_settings where key = 'fee_' || v_role::text;
  if v_fee is null then raise exception 'Mensalidade não configurada'; end if;

  begin
    insert into public.payments (user_id, method, reference, payer_phone, submitted_amount, expected_amount, transaction_date, proof_path)
    values (uid, p_method, v_ref, btrim(p_payer_phone), p_amount, v_fee, p_transaction_date, p_proof_path)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Esta referência de transacção já foi submetida';
  end;

  insert into public.notifications (user_id, kind, title, body)
  select a.id, 'pagamento_submetido', 'Novo pagamento para verificar',
         'Referência ' || v_ref || ' (' || upper(p_method) || ')'
    from public.profiles a where a.role = 'administrador' and a.status = 'ativo';
  insert into public.notifications (user_id, kind, title, body)
  values (uid, 'pagamento_submetido', 'Pagamento submetido', 'O seu comprovativo está em verificação pela administração.');
  perform public.log_audit('pagamento_submetido', 'payments', v_id::text,
    jsonb_build_object('method', p_method, 'amount', p_amount));
  return v_id;
end $$;

-- ===== 6) Decisão da administração =====
create or replace function public.admin_start_verification(p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.payments set status = 'em_verificacao', verified_by = auth.uid()
   where id = p_payment and status = 'pendente';
  if not found then raise exception 'Pagamento não está pendente'; end if;
  perform public.log_audit('pagamento_verificacao', 'payments', p_payment::text, '{}'::jsonb);
end $$;

create or replace function public.admin_confirm_payment(p_payment uuid, p_amount_received numeric)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  p public.payments%rowtype;
  v_end timestamptz;
begin
  perform public.assert_admin();
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if p.user_id = auth.uid() then raise exception 'Não pode confirmar o seu próprio pagamento'; end if;
  if p.status not in ('pendente', 'em_verificacao') then raise exception 'Este pagamento já foi decidido'; end if;
  if p_amount_received is null or p_amount_received < p.expected_amount then
    raise exception 'O valor recebido é inferior à mensalidade (% MT). Rejeite o pagamento ou corrija o valor.', p.expected_amount;
  end if;
  v_end := now() + interval '30 days';
  update public.payments
     set status = 'confirmado', confirmed_amount = p_amount_received, verified_by = auth.uid(),
         confirmed_at = now(), starts_at = now(), ends_at = v_end, rejection_reason = null
   where id = p_payment;
  insert into public.notifications (user_id, kind, title, body)
  values (p.user_id, 'pagamento_confirmado', 'Pagamento confirmado',
          'A sua mensalidade está activa até ' || to_char(v_end, 'DD/MM/YYYY') || '.');
  perform public.log_audit('pagamento_confirmado', 'payments', p_payment::text,
    jsonb_build_object('amount', p_amount_received, 'ends_at', v_end));
  return v_end;
end $$;

create or replace function public.admin_reject_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments%rowtype;
begin
  perform public.assert_admin();
  if p_reason is null or char_length(btrim(p_reason)) < 3 then raise exception 'Indique o motivo da rejeição'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if p.status not in ('pendente', 'em_verificacao') then raise exception 'Este pagamento já foi decidido'; end if;
  update public.payments
     set status = 'rejeitado', rejection_reason = btrim(p_reason), verified_by = auth.uid()
   where id = p_payment;
  insert into public.notifications (user_id, kind, title, body)
  values (p.user_id, 'pagamento_rejeitado', 'Pagamento rejeitado', btrim(p_reason));
  perform public.log_audit('pagamento_rejeitado', 'payments', p_payment::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;

-- ===== 7) Estado da mensalidade (por pagar / activa / vencida), calculado no servidor =====
create or replace function public.my_membership() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_end timestamptz;
  v_n int;
begin
  if uid is null then raise exception 'Acesso negado' using errcode = '42501'; end if;
  select max(ends_at), count(*) into v_end, v_n from public.payments where user_id = uid and status = 'confirmado';
  return jsonb_build_object(
    'state', case when v_n = 0 then 'por_pagar' when v_end > now() then 'activa' else 'vencida' end,
    'valid_until', v_end,
    'days_left', case when v_end > now() then ceil(extract(epoch from (v_end - now())) / 86400)::int else 0 end);
end $$;

create or replace function public.admin_membership_overview()
returns table (user_id uuid, full_name text, role public.user_role, state text, valid_until timestamptz, last_payment_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
    select p.id, p.full_name, p.role,
           case when c.n = 0 then 'por_pagar' when c.m > now() then 'activa' else 'vencida' end,
           c.m, l.status
      from public.profiles p
      left join lateral (select max(ends_at) as m, count(*) as n from public.payments
                          where payments.user_id = p.id and payments.status = 'confirmado') c on true
      left join lateral (select payments.status from public.payments
                          where payments.user_id = p.id order by payments.created_at desc limit 1) l on true
     where p.role in ('agricultor', 'comprador') and p.status = 'ativo'
     order by p.full_name;
end $$;

-- ===== 8) Comprovativos: armazenamento privado (dono e administrador) =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists agrolink_proofs_select on storage.objects;
create policy agrolink_proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists agrolink_proofs_insert on storage.objects;
create policy agrolink_proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_account());
-- O dono só pode apagar comprovativos que ainda não estejam ligados a um pagamento.
drop policy if exists agrolink_proofs_delete on storage.objects;
create policy agrolink_proofs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.payments p where p.proof_path = name));

-- ===== 9) EXECUTE =====
-- Funções antigas (registo manual na tabela subscriptions) deixam de ser executáveis: histórico apenas.
revoke execute on function public.admin_register_payment(uuid, text, text, text) from authenticated;
revoke execute on function public.admin_void_payment(uuid, text) from authenticated;

revoke execute on function public.admin_set_payment_account(text, text, text, boolean) from public, anon;
revoke execute on function public.submit_payment(text, text, text, numeric, date, text) from public, anon;
revoke execute on function public.admin_start_verification(uuid) from public, anon;
revoke execute on function public.admin_confirm_payment(uuid, numeric) from public, anon;
revoke execute on function public.admin_reject_payment(uuid, text) from public, anon;
revoke execute on function public.my_membership() from public, anon;
revoke execute on function public.admin_membership_overview() from public, anon;
grant execute on function public.admin_set_payment_account(text, text, text, boolean) to authenticated;
grant execute on function public.submit_payment(text, text, text, numeric, date, text) to authenticated;
grant execute on function public.admin_start_verification(uuid) to authenticated;
grant execute on function public.admin_confirm_payment(uuid, numeric) to authenticated;
grant execute on function public.admin_reject_payment(uuid, text) to authenticated;
grant execute on function public.my_membership() to authenticated;
grant execute on function public.admin_membership_overview() to authenticated;
