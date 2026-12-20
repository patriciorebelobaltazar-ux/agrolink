-- V20 (18/12/2026): conformidade de privacidade.
--  1) consentimentos separados (marketing, IA) com histórico;
--  2) pedidos de direitos dos titulares (acesso, correcção, eliminação, portabilidade, encerramento) com prazo de 30 dias;
--  3) lista de marketing apenas com quem consentiu;
--  4) nova versão dos Termos (2.0) e limpeza periódica de dados (prazos de conservação).
-- Pode repetir-se. APLICAR PRIMEIRO no projecto de desenvolvimento, testar, e só depois publicar o frontend V20
-- (o frontend V20 exige terms_version = 2.0; esta migração define-a).

-- ===== 1) Consentimentos (histórico só de acrescentar: nunca se apaga nem se altera) =====
create table if not exists public.consents (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('marketing', 'ai_training')),
  granted    boolean not null,
  source     text,
  version    text,
  created_at timestamptz not null default now()
);
create index if not exists consents_user_kind_idx on public.consents (user_id, kind, created_at desc);
alter table public.consents enable row level security;
drop policy if exists consents_select on public.consents;
create policy consents_select on public.consents for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists deny_insert on public.consents;
create policy deny_insert on public.consents as restrictive for insert to authenticated with check (false);
drop policy if exists deny_update on public.consents;
create policy deny_update on public.consents as restrictive for update to authenticated using (false);
drop policy if exists deny_delete on public.consents;
create policy deny_delete on public.consents as restrictive for delete to authenticated using (false);
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;

create or replace function public.set_consent(p_kind text, p_granted boolean, p_source text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if p_kind not in ('marketing', 'ai_training') then raise exception 'Tipo de consentimento inválido'; end if;
  insert into public.consents (user_id, kind, granted, source, version)
  values (auth.uid(), p_kind, coalesce(p_granted, false), left(p_source, 40),
          (select value from public.app_settings where key = 'terms_version'));
end $$;

-- Para qualquer funcionalidade de IA futura: só tratar dados do utilizador com consentimento separado e actual.
create or replace function public.has_consent(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.granted from public.consents c
                    where c.user_id = p_user and c.kind = p_kind
                    order by c.created_at desc limit 1), false);
$$;
revoke all on function public.has_consent(uuid, text) from public, anon, authenticated;

-- ===== 2) Pedidos dos titulares dos dados =====
create table if not exists public.data_requests (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  kind            text not null check (kind in ('acesso','correccao','eliminacao','portabilidade','retirar_consentimento','cancelamento')),
  status          text not null default 'recebido' check (status in ('recebido','em_analise','concluido','recusado')),
  details         text check (details is null or char_length(details) <= 1000),
  created_at      timestamptz not null default now(),
  due_at          timestamptz not null default (now() + interval '30 days'),
  resolved_at     timestamptz,
  resolved_by     uuid references auth.users(id),
  resolution_note text
);
create index if not exists data_requests_user_idx on public.data_requests (user_id, created_at desc);
create index if not exists data_requests_open_idx on public.data_requests (status, due_at);
alter table public.data_requests enable row level security;
drop policy if exists data_requests_select on public.data_requests;
create policy data_requests_select on public.data_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists deny_insert on public.data_requests;
create policy deny_insert on public.data_requests as restrictive for insert to authenticated with check (false);
drop policy if exists deny_update on public.data_requests;
create policy deny_update on public.data_requests as restrictive for update to authenticated using (false);
drop policy if exists deny_delete on public.data_requests;
create policy deny_delete on public.data_requests as restrictive for delete to authenticated using (false);
revoke all on public.data_requests from anon, authenticated;
grant select on public.data_requests to authenticated;

create or replace function public.request_data_action(p_kind text, p_details text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if p_kind not in ('acesso','correccao','eliminacao','portabilidade','retirar_consentimento','cancelamento') then
    raise exception 'Tipo de pedido inválido';
  end if;
  if exists (select 1 from public.data_requests
              where user_id = auth.uid() and kind = p_kind and status in ('recebido','em_analise')) then
    raise exception 'Já tem um pedido deste tipo em curso.';
  end if;
  insert into public.data_requests (user_id, kind, details)
  values (auth.uid(), p_kind, left(nullif(btrim(p_details), ''), 1000))
  returning id into v_id;
  insert into public.notifications (user_id, kind, title, body)
  values (auth.uid(), 'pedido_dados', 'Pedido recebido',
          'Registámos o seu pedido e respondemos no prazo máximo de 30 dias.');
  perform public.log_audit('pedido_dados', 'data_requests', v_id::text, jsonb_build_object('kind', p_kind));
  return v_id;
end $$;

create or replace function public.admin_list_data_requests()
returns table (id uuid, user_id uuid, kind text, status text, details text, created_at timestamptz, due_at timestamptz,
               full_name text, email text)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
    select r.id, r.user_id, r.kind, r.status, r.details, r.created_at, r.due_at, p.full_name, u.email::text
      from public.data_requests r
      left join public.profiles p on p.id = r.user_id
      left join auth.users u on u.id = r.user_id
     order by (r.status in ('recebido','em_analise')) desc, r.due_at asc
     limit 200;
end $$;

create or replace function public.admin_resolve_data_request(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.data_requests%rowtype;
begin
  perform public.assert_admin();
  if p_status not in ('em_analise','concluido','recusado') then raise exception 'Estado inválido'; end if;
  select * into r from public.data_requests where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if r.status in ('concluido','recusado') then raise exception 'Este pedido já foi decidido'; end if;
  update public.data_requests
     set status = p_status, resolution_note = left(p_note, 500),
         resolved_at = case when p_status in ('concluido','recusado') then now() end,
         resolved_by = case when p_status in ('concluido','recusado') then auth.uid() end
   where id = p_id;
  if r.kind = 'retirar_consentimento' and p_status = 'concluido' then
    insert into public.consents (user_id, kind, granted, source) values (r.user_id, 'marketing', false, 'pedido');
  end if;
  insert into public.notifications (user_id, kind, title, body)
  values (r.user_id, 'pedido_dados', 'Pedido de dados: ' || p_status,
          'O seu pedido foi actualizado para «' || p_status || '».');
  perform public.log_audit('pedido_dados_decisao', 'data_requests', p_id::text, jsonb_build_object('status', p_status));
end $$;

-- ===== 3) Lista de marketing: SÓ quem tem consentimento actual = true =====
create or replace function public.admin_marketing_list()
returns table (email text, full_name text, role text, consented_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
    select u.email::text, p.full_name, p.role::text, c.created_at
      from (select distinct on (user_id) user_id, granted, created_at
              from public.consents where kind = 'marketing'
             order by user_id, created_at desc) c
      join auth.users u on u.id = c.user_id
      join public.profiles p on p.id = c.user_id
     where c.granted and p.status = 'ativo'
     order by c.created_at;
end $$;

-- ===== 4) Termos 2.0 e limpeza por prazos de conservação =====
insert into public.app_settings (key, value) values ('terms_version', '2.0')
on conflict (key) do update set value = excluded.value;

-- Elimina o que ultrapassou o prazo (valores = js/config.js SITE.retention; ajustar aqui e lá em simultâneo).
-- NÃO apaga contas, pagamentos nem ficheiros: isso exige decisão humana e a API de Storage (ver RETENCAO no relatório).
create or replace function public.purge_expired_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_notif int; n_req int;
begin
  delete from public.notifications where created_at < now() - interval '12 months';
  get diagnostics n_notif = row_count;
  delete from public.data_requests
   where status in ('concluido','recusado') and resolved_at < now() - interval '3 years';
  get diagnostics n_req = row_count;
  return jsonb_build_object('notifications', n_notif, 'data_requests', n_req);
end $$;
revoke all on function public.purge_expired_data() from public, anon, authenticated;
-- Agendar (Supabase › Database › Extensions › pg_cron), p. ex. todos os domingos às 03:00 UTC:
--   select cron.schedule('agrolink-purge', '0 3 * * 0', $$select public.purge_expired_data()$$);

-- ===== 5) Permissões de execução =====
revoke execute on function public.set_consent(text, boolean, text) from public, anon;
revoke execute on function public.request_data_action(text, text) from public, anon;
revoke execute on function public.admin_list_data_requests() from public, anon;
revoke execute on function public.admin_resolve_data_request(uuid, text, text) from public, anon;
revoke execute on function public.admin_marketing_list() from public, anon;
grant execute on function public.set_consent(text, boolean, text) to authenticated;
grant execute on function public.request_data_action(text, text) to authenticated;
grant execute on function public.admin_list_data_requests() to authenticated;
grant execute on function public.admin_resolve_data_request(uuid, text, text) to authenticated;
grant execute on function public.admin_marketing_list() to authenticated;
