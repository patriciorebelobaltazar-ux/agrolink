-- 1100: cotações com PAGAMENTO PRÉVIO, decisão do agricultor, reembolsos e logística/transporte.
-- Substitui o fluxo da fase B (pedido directo ao agricultor, negociação) por:
--   comprador cria cotação (preço e total calculados no servidor) -> paga (M-Pesa/e-Mola) ->
--   administrador confirma -> só então o agricultor vê a cotação -> aprova ou rejeita
--   (rejeitar gera pedido de reembolso integral, executado manualmente pelo administrador).
-- Pode ser executada mais de uma vez. Requer 0100 a 0950 (não depende da fase D).
-- O IVA fica incluído no total: nunca é mostrado a comprador ou agricultor (guarda-se só para auditoria).

-- ===== 1) Colunas novas =====
alter table public.quotations add column if not exists paid_at timestamptz;
alter table public.quotations add column if not exists decided_at timestamptz;
alter table public.quotations add column if not exists decision_reason text;
alter table public.quotation_items add column if not exists unit_price_mzn numeric(12,2);
alter table public.quotation_items add column if not exists line_subtotal_mzn numeric(14,2);

-- ===== 2) Valores da cotação (histórico imutável) =====
-- Visível ao comprador e ao administrador: transporte e TOTAL.
create table if not exists public.quotation_totals (
  quotation_id uuid primary key references public.quotations (id) on delete restrict,
  transport_mzn numeric(14,2) not null default 0 check (transport_mzn >= 0),
  total_mzn numeric(14,2) not null check (total_mzn > 0),
  created_at timestamptz not null default now()
);
-- Só administrador: taxa, base e valores fiscais, para auditoria.
create table if not exists public.quotation_tax_audit (
  quotation_id uuid primary key references public.quotations (id) on delete restrict,
  vat_rate numeric(5,2) not null,
  subtotal_mzn numeric(14,2) not null,
  vat_amount_mzn numeric(14,2) not null,
  transport_vat_rule text not null check (transport_vat_rule in ('aplica', 'nao_aplica', 'sem_transporte')),
  transport_vat_mzn numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);

-- ===== 3) Tarifários de transporte (editáveis pelo administrador, com histórico) =====
create table if not exists public.transport_tariffs (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  price_per_km numeric(10,2) not null check (price_per_km > 0),
  min_price numeric(10,2) not null check (min_price >= 0),
  active boolean not null default true,
  is_reference boolean not null default false,   -- valor de referência inicial, não preço oficial de transportadora
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.transport_tariff_history (
  id bigint generated always as identity primary key,
  tariff_id uuid not null references public.transport_tariffs (id) on delete cascade,
  action text not null,
  name text, price_per_km numeric(10,2), min_price numeric(10,2), active boolean,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
-- Cópia do que o comprador viu e confirmou: não muda se o tarifário mudar.
create table if not exists public.quotation_transport (
  quotation_id uuid primary key references public.quotations (id) on delete restrict,
  tariff_id uuid references public.transport_tariffs (id) on delete set null,
  vehicle_name text not null,
  distance_km numeric(10,2) not null check (distance_km > 0),
  distance_source text not null default 'estimativa_comprador',
  price_per_km numeric(10,2) not null,
  min_price numeric(10,2) not null,
  estimated_cost numeric(14,2) not null,
  applied_min boolean not null,
  simulated_at timestamptz not null default now()
);

insert into public.transport_tariffs (name, price_per_km, min_price, is_reference) values
  ('Carrinha de carga', 35, 500, true), ('Camião pequeno', 45, 1000, true),
  ('Camião médio', 55, 1500, true), ('Camião grande', 70, 2500, true)
on conflict (name) do nothing;
insert into public.transport_tariff_history (tariff_id, action, name, price_per_km, min_price, active)
select t.id, 'criado', t.name, t.price_per_km, t.min_price, t.active from public.transport_tariffs t
 where t.is_reference and not exists (select 1 from public.transport_tariff_history h where h.tariff_id = t.id);

-- ===== 4) Pagamentos das cotações (independentes das mensalidades) =====
create table if not exists public.quotation_payments (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete restrict,
  buyer_id uuid not null references public.profiles (id) on delete restrict,
  total_mzn numeric(14,2) not null check (total_mzn > 0),
  method text check (method is null or method in ('mpesa', 'emola')),
  payer_name text check (payer_name is null or char_length(btrim(payer_name)) between 2 and 120),
  payer_phone text check (payer_phone is null or payer_phone ~ '^\+?[0-9 ]{7,20}$'),
  reference text check (reference is null or char_length(btrim(reference)) between 4 and 60),
  reference_norm text generated always as (upper(regexp_replace(coalesce(reference, ''), '\s', '', 'g'))) stored,
  paid_amount numeric(14,2) check (paid_amount is null or paid_amount > 0),
  paid_on date,
  proof_path text,
  confirmed_amount numeric(14,2) check (confirmed_amount is null or confirmed_amount > 0),
  status text not null default 'pendente' check (status in ('pendente', 'em_verificacao', 'confirmado', 'rejeitado', 'anulado')),
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status in ('pendente', 'anulado') or (method is not null and payer_name is not null and payer_phone is not null
         and reference is not null and paid_amount is not null and paid_on is not null)),
  check (status <> 'confirmado' or (confirmed_amount is not null and verified_at is not null and verified_by is not null)),
  check (status <> 'rejeitado' or rejection_reason is not null)
);
-- Nunca dois pagamentos vivos/confirmados para a mesma cotação; referência não se repete.
create unique index if not exists quotation_payments_one_live on public.quotation_payments (quotation_id)
  where status in ('pendente', 'em_verificacao', 'confirmado');
create unique index if not exists quotation_payments_reference on public.quotation_payments (method, reference_norm)
  where status in ('em_verificacao', 'confirmado') and reference is not null;
create index if not exists quotation_payments_status_idx on public.quotation_payments (status, created_at desc);
create index if not exists quotation_payments_buyer_idx on public.quotation_payments (buyer_id, created_at desc);
drop trigger if exists trg_quotation_payments_updated_at on public.quotation_payments;
create trigger trg_quotation_payments_updated_at before update on public.quotation_payments
  for each row execute function public.set_updated_at();

create table if not exists public.quotation_payment_events (
  id bigint generated always as identity primary key,
  payment_id uuid not null references public.quotation_payments (id) on delete restrict,
  event text not null,
  actor_id uuid references public.profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists quotation_payment_events_idx on public.quotation_payment_events (payment_id, created_at);

-- A mesma referência não pode servir uma mensalidade e uma cotação.
create or replace function public.payments_cross_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.quotation_payments q
              where q.method = new.method and q.reference_norm = upper(regexp_replace(new.reference, '\s', '', 'g'))
                and q.status in ('em_verificacao', 'confirmado')) then
    raise exception 'Esta referência de transacção já foi submetida';
  end if;
  return new;
end $$;
drop trigger if exists payments_cross_check_trg on public.payments;
create trigger payments_cross_check_trg before insert on public.payments
  for each row execute function public.payments_cross_check();

-- ===== 5) Reembolsos (executados manualmente pelo administrador) =====
create table if not exists public.quotation_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.quotation_payments (id) on delete restrict,  -- um só reembolso integral por pagamento
  quotation_id uuid not null references public.quotations (id) on delete restrict,
  buyer_id uuid not null references public.profiles (id) on delete restrict,
  amount_mzn numeric(14,2) not null check (amount_mzn > 0),
  status text not null default 'pendente' check (status in ('pendente', 'em_processamento', 'reembolsado', 'falhado')),
  method text check (method is null or method in ('mpesa', 'emola')),
  destination_number text check (destination_number is null or destination_number ~ '^\+?[0-9 ]{7,20}$'),
  transfer_reference text check (transfer_reference is null or char_length(btrim(transfer_reference)) between 4 and 60),
  proof_path text,
  processed_by uuid references public.profiles (id) on delete set null,
  processed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'reembolsado' or (method is not null and destination_number is not null and transfer_reference is not null
         and processed_by is not null and processed_at is not null))
);
create unique index if not exists quotation_refunds_reference on public.quotation_refunds (method, upper(transfer_reference))
  where status = 'reembolsado';
create index if not exists quotation_refunds_status_idx on public.quotation_refunds (status, created_at desc);
drop trigger if exists trg_quotation_refunds_updated_at on public.quotation_refunds;
create trigger trg_quotation_refunds_updated_at before update on public.quotation_refunds
  for each row execute function public.set_updated_at();

-- Cotações do fluxo antigo (sem pagamento) continuam visíveis ao agricultor como antes.
update public.quotations set paid_at = created_at
 where paid_at is null and not exists (select 1 from public.quotation_totals t where t.quotation_id = quotations.id);

-- ===== 6) O agricultor só participa em cotações pagas =====
create or replace function public.is_quotation_participant(p_quotation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quotations
                  where id = p_quotation
                    and (buyer_id = auth.uid() or (farmer_id = auth.uid() and paid_at is not null)))
$$;
create or replace function public.shares_quotation_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quotations q
                  where (q.buyer_id = auth.uid() and q.farmer_id = p_user)
                     or (q.farmer_id = auth.uid() and q.buyer_id = p_user and q.paid_at is not null))
$$;

-- Transições de estado: tudo passa por funções; o guarda continua a validar como defesa em profundidade.
create or replace function public.quotations_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  is_b boolean;
  is_f boolean;
  ok boolean;
begin
  if (new.buyer_id, new.farmer_id, new.delivery_province, new.delivery_district, new.delivery_locality,
      new.needed_by, new.notes, new.needs_logistics, new.iva_rate)
     is distinct from
     (old.buyer_id, old.farmer_id, old.delivery_province, old.delivery_district, old.delivery_locality,
      old.needed_by, old.notes, old.needs_logistics, old.iva_rate) then
    raise exception 'Os dados da cotação não podem ser alterados';
  end if;
  if new.status = old.status then return new; end if;
  if uid is null or public.is_admin() then return new; end if;
  is_b := coalesce(uid = old.buyer_id, false);
  is_f := coalesce(uid = old.farmer_id, false);
  ok := coalesce(case
    when old.status = 'pendente' and new.status = 'aceite'    then is_f and old.paid_at is not null
    when old.status = 'pendente' and new.status = 'recusada'  then is_f and old.paid_at is not null
    when old.status = 'pendente' and new.status = 'cancelada' then is_b and old.paid_at is null
    when old.status = 'aceite'   and new.status = 'concluida' then (is_b or is_f) and old.paid_at is not null
    else false end, false);
  if not ok then
    raise exception 'Transição de estado não permitida: % -> %', old.status, new.status;
  end if;
  return new;
end $$;

-- Notificações: ao criar, só o comprador e o administrador (o agricultor só depois do pagamento confirmado).
-- As restantes notificações são criadas pelas funções abaixo (evita duplicados).
create or replace function public.notify_quotation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, kind, title, quotation_id)
    values (new.buyer_id, 'cotacao_criada', 'Cotação criada: aguarda pagamento', new.id);
    insert into public.notifications (user_id, kind, title, quotation_id)
    select a.id, 'cotacao_nova', 'Nova cotação a aguardar pagamento', new.id
      from public.profiles a where a.role = 'administrador' and a.status = 'ativo';
  end if;
  return new;
end $$;

-- ===== 7) Tarifários e simulação de transporte =====
create or replace function public.simulate_transport(p_tariff uuid, p_distance numeric) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.transport_tariffs%rowtype; v_raw numeric;
begin
  if auth.uid() is null or not public.is_active_account() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if p_distance is null or p_distance <= 0 then raise exception 'Indique a distância estimada em km'; end if;
  select * into t from public.transport_tariffs where id = p_tariff and active;
  if not found then raise exception 'Tipo de viatura indisponível'; end if;
  v_raw := round(p_distance * t.price_per_km, 2);
  return jsonb_build_object('tariff_id', t.id, 'vehicle', t.name, 'price_per_km', t.price_per_km, 'min_price', t.min_price,
    'distance_km', p_distance, 'estimated_cost', greatest(v_raw, t.min_price), 'applied_min', v_raw < t.min_price);
end $$;

create or replace function public.admin_save_tariff(p_id uuid, p_name text, p_price_per_km numeric, p_min_price numeric, p_active boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  o public.transport_tariffs%rowtype;
  v_id uuid := p_id;
  v_action text;
begin
  perform public.assert_admin();
  if p_name is null or char_length(btrim(p_name)) < 2 then raise exception 'Indique o nome da viatura'; end if;
  if p_price_per_km is null or p_price_per_km <= 0 then raise exception 'O preço por km deve ser maior que zero'; end if;
  if p_min_price is null or p_min_price < 0 then raise exception 'Preço mínimo inválido'; end if;
  begin
    if p_id is null then
      insert into public.transport_tariffs (name, price_per_km, min_price, active, created_by, updated_by)
      values (btrim(p_name), p_price_per_km, p_min_price, coalesce(p_active, true), auth.uid(), auth.uid())
      returning id into v_id;
      v_action := 'criado';
    else
      select * into o from public.transport_tariffs where id = p_id for update;
      if not found then raise exception 'Tarifário não encontrado'; end if;
      update public.transport_tariffs
         set name = btrim(p_name), price_per_km = p_price_per_km, min_price = p_min_price,
             active = coalesce(p_active, true), updated_by = auth.uid(), updated_at = now()
       where id = p_id;
      v_action := case when o.active and not coalesce(p_active, true) then 'desactivado'
                       when not o.active and coalesce(p_active, true) then 'activado' else 'alterado' end;
    end if;
  exception when unique_violation then
    raise exception 'Já existe uma viatura com esse nome';
  end;
  insert into public.transport_tariff_history (tariff_id, action, name, price_per_km, min_price, active, changed_by)
  values (v_id, v_action, btrim(p_name), p_price_per_km, p_min_price, coalesce(p_active, true), auth.uid());
  perform public.log_audit('tarifario_' || v_action, 'transport_tariffs', v_id::text,
    jsonb_build_object('price_per_km', p_price_per_km, 'min_price', p_min_price, 'active', coalesce(p_active, true)));
  return v_id;
end $$;

-- admin_set_setting: aceita agora também transport_vat (aplica / nao_aplica).
create or replace function public.admin_set_setting(p_key text, p_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_key not in ('iva_rate', 'fee_agricultor', 'fee_comprador', 'terms_version', 'transport_vat') then
    raise exception 'Configuração inválida';
  end if;
  if p_key = 'transport_vat' then
    if p_value not in ('aplica', 'nao_aplica') then raise exception 'Valor inválido para o IVA do transporte'; end if;
  elsif p_value !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'Valor numérico inválido';
  end if;
  insert into public.app_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  perform public.log_audit('configuracao', 'app_settings', p_key, jsonb_build_object('value', p_value));
end $$;

-- ===== 8) Criar a cotação (tudo calculado no servidor, numa só transacção) =====
drop function if exists public.create_quotation(uuid, numeric, text, text, text, date, text, boolean);
create or replace function public.create_quotation(
  p_product uuid, p_quantity numeric, p_province text, p_district text,
  p_locality text default null, p_needed_by date default null, p_notes text default null,
  p_transport_tariff uuid default null, p_distance_km numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pr public.products%rowtype;
  tf public.transport_tariffs%rowtype;
  v_rate numeric;
  v_sub numeric;
  v_vat numeric;
  v_transport numeric := 0;
  v_tvat numeric := 0;
  v_rule text := 'sem_transporte';
  v_raw numeric;
  v_total numeric;
  v_q uuid;
  v_pay uuid;
begin
  if uid is null or not public.has_role('comprador') then
    raise exception 'Só compradores com conta activa podem pedir cotações' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Indique uma quantidade maior que zero'; end if;
  if p_needed_by is not null and p_needed_by < current_date then raise exception 'A data pretendida não pode estar no passado'; end if;
  select * into pr from public.products where id = p_product and active and moderation_status = 'aprovado' for share;
  if not found then raise exception 'Produto indisponível'; end if;
  if p_quantity > pr.quantity then
    raise exception 'A quantidade pedida excede a disponível (% %)', pr.quantity, pr.unit;
  end if;
  select value::numeric into v_rate from public.app_settings where key = 'iva_rate';
  if v_rate is null then raise exception 'A taxa de IVA ainda não está configurada'; end if;

  v_sub := round(pr.price_mzn * p_quantity, 2);
  v_vat := round(v_sub * v_rate / 100, 2);

  if p_transport_tariff is not null then
    if p_distance_km is null or p_distance_km <= 0 then raise exception 'Indique a distância estimada em km'; end if;
    select value into v_rule from public.app_settings where key = 'transport_vat';
    if v_rule is null or v_rule not in ('aplica', 'nao_aplica') then
      raise exception 'O transporte ainda não está disponível: a administração tem de definir o tratamento fiscal';
    end if;
    select * into tf from public.transport_tariffs where id = p_transport_tariff and active;
    if not found then raise exception 'Tipo de viatura indisponível'; end if;
    v_raw := round(p_distance_km * tf.price_per_km, 2);
    v_transport := greatest(v_raw, tf.min_price);
    if v_rule = 'aplica' then v_tvat := round(v_transport * v_rate / 100, 2); end if;
  end if;
  v_total := v_sub + v_vat + v_transport + v_tvat;

  insert into public.quotations (buyer_id, farmer_id, delivery_province, delivery_district, delivery_locality,
                                 needed_by, notes, needs_logistics)
  values (uid, pr.farmer_id, p_province::public.mz_province, btrim(p_district), nullif(btrim(p_locality), ''),
          p_needed_by, nullif(btrim(p_notes), ''), p_transport_tariff is not null)
  returning id into v_q;
  insert into public.quotation_items (quotation_id, product_id, quantity, unit, unit_price_mzn, line_subtotal_mzn)
  values (v_q, pr.id, p_quantity, pr.unit, pr.price_mzn, v_sub);
  insert into public.quotation_totals (quotation_id, transport_mzn, total_mzn) values (v_q, v_transport, v_total);
  insert into public.quotation_tax_audit (quotation_id, vat_rate, subtotal_mzn, vat_amount_mzn, transport_vat_rule, transport_vat_mzn)
  values (v_q, v_rate, v_sub, v_vat, case when p_transport_tariff is null then 'sem_transporte' else v_rule end, v_tvat);
  if p_transport_tariff is not null then
    insert into public.quotation_transport (quotation_id, tariff_id, vehicle_name, distance_km, price_per_km, min_price, estimated_cost, applied_min)
    values (v_q, tf.id, tf.name, p_distance_km, tf.price_per_km, tf.min_price, v_transport, v_raw < tf.min_price);
  end if;
  insert into public.quotation_payments (quotation_id, buyer_id, total_mzn) values (v_q, uid, v_total) returning id into v_pay;
  insert into public.quotation_payment_events (payment_id, event, actor_id) values (v_pay, 'criado', uid);
  perform public.log_audit('cotacao_criada', 'quotations', v_q::text,
    jsonb_build_object('total', v_total, 'transport', v_transport, 'product', pr.id, 'quantity', p_quantity));
  return jsonb_build_object('quotation_id', v_q, 'payment_id', v_pay, 'total_mzn', v_total);
end $$;

-- ===== 9) Pagamento da cotação =====
create or replace function public.submit_quotation_payment(
  p_quotation uuid, p_method text, p_payer_name text, p_payer_phone text, p_reference text,
  p_amount numeric, p_paid_on date, p_proof_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quotations%rowtype;
  pay public.quotation_payments%rowtype;
  v_ref text := btrim(coalesce(p_reference, ''));
begin
  if uid is null or not public.is_active_account() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  select * into q from public.quotations where id = p_quotation for update;
  if not found or q.buyer_id <> uid then raise exception 'Cotação inválida'; end if;
  if q.status <> 'pendente' or q.paid_at is not null then raise exception 'Esta cotação já não aceita pagamento'; end if;
  select * into pay from public.quotation_payments where quotation_id = p_quotation for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if pay.status = 'em_verificacao' then raise exception 'O pagamento já foi submetido e está em verificação'; end if;
  if pay.status not in ('pendente', 'rejeitado') then raise exception 'Esta cotação já não aceita pagamento'; end if;
  if p_method not in ('mpesa', 'emola') then raise exception 'Escolha M-Pesa ou e-Mola'; end if;
  if not exists (select 1 from public.payment_accounts where method = p_method and active and number is not null) then
    raise exception 'Este método de pagamento ainda não está disponível';
  end if;
  if p_payer_name is null or char_length(btrim(p_payer_name)) < 2 then raise exception 'Indique o nome do titular que pagou'; end if;
  if char_length(v_ref) < 4 then raise exception 'Indique a referência da transacção'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Indique o valor pago'; end if;
  if p_paid_on is null or p_paid_on > current_date or p_paid_on < current_date - 90 then raise exception 'Data do pagamento inválida'; end if;
  if p_proof_path is not null and (p_proof_path not like (uid::text || '/%') or p_proof_path like '%..%'
     or not exists (select 1 from storage.objects where bucket_id = 'quotation-proofs' and name = p_proof_path)) then
    raise exception 'Comprovativo inválido';
  end if;
  if exists (select 1 from public.payments pm where pm.method = p_method
              and pm.reference_norm = upper(regexp_replace(v_ref, '\s', '', 'g')) and pm.status <> 'rejeitado') then
    raise exception 'Esta referência de transacção já foi submetida';
  end if;
  begin
    update public.quotation_payments
       set method = p_method, payer_name = btrim(p_payer_name), payer_phone = btrim(p_payer_phone), reference = v_ref,
           paid_amount = p_amount, paid_on = p_paid_on, proof_path = p_proof_path,
           status = 'em_verificacao', rejection_reason = null, verified_by = null, verified_at = null
     where id = pay.id;
  exception when unique_violation then
    raise exception 'Esta referência de transacção já foi submetida';
  end;
  insert into public.quotation_payment_events (payment_id, event, actor_id, note)
  values (pay.id, 'submetido', uid, upper(p_method) || ' ' || v_ref);
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  select a.id, 'pagamento_cotacao', 'Pagamento de cotação para verificar', 'Referência ' || v_ref || ' (' || upper(p_method) || ')', p_quotation
    from public.profiles a where a.role = 'administrador' and a.status = 'ativo';
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (uid, 'pagamento_cotacao', 'Pagamento submetido', 'O seu comprovativo está em verificação pela administração.', p_quotation);
  perform public.log_audit('pagamento_cotacao_submetido', 'quotation_payments', pay.id::text, jsonb_build_object('method', p_method, 'amount', p_amount));
end $$;

create or replace function public.admin_confirm_quotation_payment(p_payment uuid, p_amount_received numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  pay public.quotation_payments%rowtype;
  q public.quotations%rowtype;
  v_what text;
begin
  perform public.assert_admin();
  select * into pay from public.quotation_payments where id = p_payment for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if pay.status <> 'em_verificacao' then raise exception 'Este pagamento não está em verificação'; end if;
  if pay.buyer_id = auth.uid() then raise exception 'Não pode confirmar o seu próprio pagamento'; end if;
  if p_amount_received is null or p_amount_received < pay.total_mzn then
    raise exception 'O valor recebido é inferior ao total da cotação (% MT). Rejeite o pagamento ou corrija o valor.', pay.total_mzn;
  end if;
  select * into q from public.quotations where id = pay.quotation_id for update;
  if q.status <> 'pendente' or q.paid_at is not null then raise exception 'A cotação já não está a aguardar pagamento'; end if;
  update public.quotation_payments
     set status = 'confirmado', confirmed_amount = p_amount_received, verified_by = auth.uid(), verified_at = now(), rejection_reason = null
   where id = p_payment;
  update public.quotations set paid_at = now() where id = q.id;
  insert into public.quotation_payment_events (payment_id, event, actor_id, note)
  values (p_payment, 'confirmado', auth.uid(), 'Valor recebido: ' || p_amount_received);
  select i.quantity::text || ' ' || i.unit || ' de ' || p.name into v_what
    from public.quotation_items i join public.products p on p.id = i.product_id where i.quotation_id = q.id limit 1;
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (q.buyer_id, 'pagamento_confirmado', 'Pagamento confirmado', 'A sua cotação foi enviada ao agricultor.', q.id);
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (q.farmer_id, 'cotacao_paga', 'Nova cotação paga', coalesce(v_what, 'Tem uma nova cotação para aprovar ou rejeitar.'), q.id);
  perform public.log_audit('pagamento_cotacao_confirmado', 'quotation_payments', p_payment::text, jsonb_build_object('amount', p_amount_received));
end $$;

create or replace function public.admin_reject_quotation_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.quotation_payments%rowtype;
begin
  perform public.assert_admin();
  if p_reason is null or char_length(btrim(p_reason)) < 3 then raise exception 'Indique o motivo da rejeição'; end if;
  select * into pay from public.quotation_payments where id = p_payment for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if pay.status <> 'em_verificacao' then raise exception 'Este pagamento não está em verificação'; end if;
  update public.quotation_payments
     set status = 'rejeitado', rejection_reason = btrim(p_reason), verified_by = auth.uid(), verified_at = now()
   where id = p_payment;
  insert into public.quotation_payment_events (payment_id, event, actor_id, note) values (p_payment, 'rejeitado', auth.uid(), btrim(p_reason));
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (pay.buyer_id, 'pagamento_rejeitado', 'Pagamento rejeitado', btrim(p_reason) || ' Pode corrigir os dados e submeter de novo.', pay.quotation_id);
  perform public.log_audit('pagamento_cotacao_rejeitado', 'quotation_payments', p_payment::text, jsonb_build_object('reason', btrim(p_reason)));
end $$;

-- ===== 10) Decisão do agricultor (só depois do pagamento confirmado) =====
create or replace function public.farmer_decide_quotation(p_quotation uuid, p_decision text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quotations%rowtype;
  pay public.quotation_payments%rowtype;
begin
  if uid is null or not public.has_role('agricultor') then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if p_decision not in ('aprovar', 'rejeitar') then raise exception 'Decisão inválida'; end if;
  select * into q from public.quotations where id = p_quotation for update;
  if not found or q.farmer_id <> uid then raise exception 'Cotação inválida'; end if;
  if q.paid_at is null then raise exception 'A cotação ainda não foi paga' using errcode = '42501'; end if;
  if q.status <> 'pendente' then raise exception 'Esta cotação já foi decidida'; end if;

  if p_decision = 'aprovar' then
    update public.quotations set status = 'aceite', decided_at = now(), decision_reason = null where id = q.id;
    insert into public.notifications (user_id, kind, title, body, quotation_id)
    values (q.buyer_id, 'cotacao_aprovada', 'Cotação aprovada pelo agricultor', 'O processo pode continuar.', q.id);
  else
    update public.quotations set status = 'recusada', decided_at = now(), decision_reason = nullif(btrim(p_reason), '') where id = q.id;
    select * into pay from public.quotation_payments where quotation_id = q.id and status = 'confirmado';
    if found then
      insert into public.quotation_refunds (payment_id, quotation_id, buyer_id, amount_mzn)
      values (pay.id, q.id, q.buyer_id, pay.confirmed_amount)
      on conflict (payment_id) do nothing;
      insert into public.notifications (user_id, kind, title, body, quotation_id)
      select a.id, 'reembolso_pendente', 'Reembolso pendente', 'O agricultor rejeitou uma cotação paga. Devolver o valor integral ao comprador.', q.id
        from public.profiles a where a.role = 'administrador' and a.status = 'ativo';
    end if;
    insert into public.notifications (user_id, kind, title, body, quotation_id)
    values (q.buyer_id, 'cotacao_rejeitada', 'Cotação rejeitada pelo agricultor',
            'Vai receber o reembolso integral do valor pago, feito manualmente pela administração.', q.id);
  end if;
  perform public.log_audit('cotacao_decisao_agricultor', 'quotations', q.id::text, jsonb_build_object('decision', p_decision));
end $$;

create or replace function public.buyer_cancel_quotation(p_quotation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quotations%rowtype;
  pay public.quotation_payments%rowtype;
begin
  if uid is null then raise exception 'Acesso negado' using errcode = '42501'; end if;
  select * into q from public.quotations where id = p_quotation for update;
  if not found or q.buyer_id <> uid then raise exception 'Cotação inválida'; end if;
  if q.status <> 'pendente' or q.paid_at is not null then raise exception 'Esta cotação já não pode ser cancelada'; end if;
  select * into pay from public.quotation_payments where quotation_id = q.id for update;
  if found and pay.status = 'em_verificacao' then raise exception 'O pagamento está em verificação: aguarde a decisão da administração'; end if;
  update public.quotations set status = 'cancelada' where id = q.id;
  update public.quotation_payments set status = 'anulado' where quotation_id = q.id and status in ('pendente', 'rejeitado');
  perform public.log_audit('cotacao_cancelada', 'quotations', q.id::text, '{}'::jsonb);
end $$;

create or replace function public.complete_quotation(p_quotation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quotations%rowtype;
begin
  if uid is null then raise exception 'Acesso negado' using errcode = '42501'; end if;
  select * into q from public.quotations where id = p_quotation for update;
  if not found or (q.buyer_id <> uid and q.farmer_id <> uid) then raise exception 'Cotação inválida'; end if;
  if q.status <> 'aceite' then raise exception 'Só uma cotação aprovada pode ser concluída'; end if;
  update public.quotations set status = 'concluida' where id = q.id;
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (case when uid = q.buyer_id then q.farmer_id else q.buyer_id end, 'cotacao_concluida', 'Cotação concluída',
          'Já podem avaliar-se mutuamente.', q.id);
  perform public.log_audit('cotacao_concluida', 'quotations', q.id::text, '{}'::jsonb);
end $$;

-- ===== 11) Reembolsos: só o administrador regista a execução =====
create or replace function public.admin_start_refund(p_refund uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.quotation_refunds%rowtype;
begin
  perform public.assert_admin();
  select * into r from public.quotation_refunds where id = p_refund for update;
  if not found then raise exception 'Reembolso não encontrado'; end if;
  if r.status not in ('pendente', 'falhado') then raise exception 'Este reembolso não pode passar a processamento'; end if;
  update public.quotation_refunds set status = 'em_processamento' where id = p_refund;
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (r.buyer_id, 'reembolso_iniciado', 'Reembolso iniciado', 'A administração está a processar a devolução do valor pago.', r.quotation_id);
  perform public.log_audit('reembolso_iniciado', 'quotation_refunds', p_refund::text, '{}'::jsonb);
end $$;

create or replace function public.admin_complete_refund(
  p_refund uuid, p_method text, p_destination text, p_reference text,
  p_proof_path text default null, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.quotation_refunds%rowtype;
begin
  perform public.assert_admin();
  select * into r from public.quotation_refunds where id = p_refund for update;
  if not found then raise exception 'Reembolso não encontrado'; end if;
  if r.status not in ('pendente', 'em_processamento') then raise exception 'Este reembolso já foi decidido'; end if;
  if p_method not in ('mpesa', 'emola') then raise exception 'Escolha M-Pesa ou e-Mola'; end if;
  if p_destination is null or p_destination !~ '^\+?[0-9 ]{7,20}$' then raise exception 'Número de destino inválido'; end if;
  if p_reference is null or char_length(btrim(p_reference)) < 4 then raise exception 'Indique a referência da transferência'; end if;
  if p_proof_path is not null and not exists (select 1 from storage.objects where bucket_id = 'refund-proofs' and name = p_proof_path) then
    raise exception 'Comprovativo não encontrado';
  end if;
  begin
    update public.quotation_refunds
       set status = 'reembolsado', method = p_method, destination_number = btrim(p_destination),
           transfer_reference = btrim(p_reference), proof_path = p_proof_path, notes = nullif(btrim(p_notes), ''),
           processed_by = auth.uid(), processed_at = now()
     where id = p_refund;
  exception when unique_violation then
    raise exception 'Esta referência de transferência já foi registada';
  end;
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (r.buyer_id, 'reembolso_concluido', 'Reembolso concluído', 'O valor pago foi devolvido. Verifique a sua carteira móvel.', r.quotation_id);
  perform public.log_audit('reembolso_concluido', 'quotation_refunds', p_refund::text,
    jsonb_build_object('method', p_method, 'reference', btrim(p_reference), 'amount', r.amount_mzn));
end $$;

create or replace function public.admin_fail_refund(p_refund uuid, p_notes text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.quotation_refunds%rowtype;
begin
  perform public.assert_admin();
  if p_notes is null or char_length(btrim(p_notes)) < 3 then raise exception 'Indique o motivo da falha'; end if;
  select * into r from public.quotation_refunds where id = p_refund for update;
  if not found then raise exception 'Reembolso não encontrado'; end if;
  if r.status not in ('pendente', 'em_processamento') then raise exception 'Este reembolso já foi decidido'; end if;
  update public.quotation_refunds set status = 'falhado', notes = btrim(p_notes) where id = p_refund;
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (r.buyer_id, 'reembolso_falhado', 'Reembolso com problema', 'A administração vai contactá-lo para resolver.', r.quotation_id);
  perform public.log_audit('reembolso_falhado', 'quotation_refunds', p_refund::text, jsonb_build_object('notes', btrim(p_notes)));
end $$;

-- ===== 12) RLS das tabelas novas =====
alter table public.quotation_totals enable row level security;
alter table public.quotation_tax_audit enable row level security;
alter table public.transport_tariffs enable row level security;
alter table public.transport_tariff_history enable row level security;
alter table public.quotation_transport enable row level security;
alter table public.quotation_payments enable row level security;
alter table public.quotation_payment_events enable row level security;
alter table public.quotation_refunds enable row level security;

-- Cotações: comprador (as suas), agricultor (só pagas), administrador.
drop policy if exists quotations_select on public.quotations;
create policy quotations_select on public.quotations for select to authenticated
  using (quotations.buyer_id = auth.uid()
         or (quotations.farmer_id = auth.uid() and quotations.paid_at is not null)
         or public.is_admin());

drop policy if exists quotation_totals_select on public.quotation_totals;
create policy quotation_totals_select on public.quotation_totals for select to authenticated
  using (public.is_admin() or exists (select 1 from public.quotations q
          where q.id = quotation_totals.quotation_id and q.buyer_id = auth.uid()));
drop policy if exists quotation_tax_audit_select on public.quotation_tax_audit;
create policy quotation_tax_audit_select on public.quotation_tax_audit for select to authenticated using (public.is_admin());
drop policy if exists transport_tariffs_select on public.transport_tariffs;
create policy transport_tariffs_select on public.transport_tariffs for select to authenticated
  using (transport_tariffs.active or public.is_admin());
drop policy if exists transport_tariff_history_select on public.transport_tariff_history;
create policy transport_tariff_history_select on public.transport_tariff_history for select to authenticated using (public.is_admin());
drop policy if exists quotation_transport_select on public.quotation_transport;
create policy quotation_transport_select on public.quotation_transport for select to authenticated
  using (public.is_admin() or exists (select 1 from public.quotations q
          where q.id = quotation_transport.quotation_id and q.buyer_id = auth.uid()));
drop policy if exists quotation_payments_select on public.quotation_payments;
create policy quotation_payments_select on public.quotation_payments for select to authenticated
  using (quotation_payments.buyer_id = auth.uid() or public.is_admin());
drop policy if exists quotation_payment_events_select on public.quotation_payment_events;
create policy quotation_payment_events_select on public.quotation_payment_events for select to authenticated
  using (public.is_admin() or exists (select 1 from public.quotation_payments p
          where p.id = quotation_payment_events.payment_id and p.buyer_id = auth.uid()));
drop policy if exists quotation_refunds_select on public.quotation_refunds;
create policy quotation_refunds_select on public.quotation_refunds for select to authenticated
  using (quotation_refunds.buyer_id = auth.uid() or public.is_admin());

do $$
declare r record;
begin
  for r in select t.tbl, c.cmd from (values
      ('quotation_totals'), ('quotation_tax_audit'), ('transport_tariffs'), ('transport_tariff_history'),
      ('quotation_transport'), ('quotation_payments'), ('quotation_payment_events'), ('quotation_refunds')) as t(tbl)
    cross join (values ('insert'), ('update'), ('delete')) as c(cmd)
  loop
    execute format('drop policy if exists %I on public.%I', 'deny_' || r.cmd, r.tbl);
    execute format('create policy %I on public.%I as restrictive for %s to authenticated %s',
      'deny_' || r.cmd, r.tbl, r.cmd, case when r.cmd = 'insert' then 'with check (false)' else 'using (false)' end);
  end loop;
end $$;

-- ===== 13) Privilégios =====
revoke all on public.quotation_totals, public.quotation_tax_audit, public.transport_tariffs, public.transport_tariff_history,
  public.quotation_transport, public.quotation_payments, public.quotation_payment_events, public.quotation_refunds
  from anon, authenticated;
grant select on public.quotation_totals, public.quotation_tax_audit, public.transport_tariffs, public.transport_tariff_history,
  public.quotation_transport, public.quotation_payments, public.quotation_payment_events, public.quotation_refunds
  to authenticated;

-- Cotações, itens e respostas deixam de ser escritos pelo cliente: só pelas funções acima.
revoke insert, update on public.quotations from authenticated;
revoke insert, update on public.quotation_items from authenticated;
revoke insert on public.quotation_responses from authenticated;
-- A taxa de IVA da cotação deixa de ser legível por comprador e agricultor (o administrador usa quotation_tax_audit).
revoke select on public.quotations from authenticated;
grant select (id, buyer_id, farmer_id, status, delivery_province, delivery_district, delivery_locality, needed_by, notes,
              needs_logistics, created_at, updated_at, paid_at, decided_at, decision_reason)
  on public.quotations to authenticated;

-- ===== 14) Comprovativos privados =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('quotation-proofs', 'quotation-proofs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']),
  ('refund-proofs', 'refund-proofs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists agrolink_qproofs_select on storage.objects;
create policy agrolink_qproofs_select on storage.objects for select to authenticated
  using (bucket_id = 'quotation-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists agrolink_qproofs_insert on storage.objects;
create policy agrolink_qproofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'quotation-proofs' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_account());
drop policy if exists agrolink_qproofs_delete on storage.objects;
create policy agrolink_qproofs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'quotation-proofs' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.quotation_payments p where p.proof_path = name));
drop policy if exists agrolink_rproofs_select on storage.objects;
create policy agrolink_rproofs_select on storage.objects for select to authenticated
  using (bucket_id = 'refund-proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists agrolink_rproofs_insert on storage.objects;
create policy agrolink_rproofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'refund-proofs' and public.is_admin());

-- ===== 15) EXECUTE =====
-- A negociação antiga deixa de existir.
revoke execute on function public.respond_quotation(uuid, numeric, text, date, numeric) from authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_quotation(uuid, numeric, text, text, text, date, text, uuid, numeric)',
    'public.simulate_transport(uuid, numeric)',
    'public.submit_quotation_payment(uuid, text, text, text, text, numeric, date, text)',
    'public.admin_confirm_quotation_payment(uuid, numeric)',
    'public.admin_reject_quotation_payment(uuid, text)',
    'public.farmer_decide_quotation(uuid, text, text)',
    'public.buyer_cancel_quotation(uuid)',
    'public.complete_quotation(uuid)',
    'public.admin_start_refund(uuid)',
    'public.admin_complete_refund(uuid, text, text, text, text, text)',
    'public.admin_fail_refund(uuid, text)',
    'public.admin_save_tariff(uuid, text, numeric, numeric, boolean)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
