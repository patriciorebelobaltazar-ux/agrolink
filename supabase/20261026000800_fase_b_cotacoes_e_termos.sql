-- 0800 (fase B): pedir e responder a cotações por funções seguras, aceitação de Termos por versão
-- e um único administrador. Pode ser executada mais de uma vez. Requer 0100 a 0700.

-- ===== 1) Termos de Uso: versão corrente e registo de aceitação =====
insert into public.app_settings (key, value) values ('terms_version', '1.0') on conflict (key) do nothing;

create table if not exists public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  version text not null,
  accepted_at timestamptz not null default now(),
  unique (user_id, version)
);
alter table public.terms_acceptances enable row level security;
drop policy if exists terms_acceptances_select on public.terms_acceptances;
create policy terms_acceptances_select on public.terms_acceptances for select to authenticated
  using (terms_acceptances.user_id = auth.uid() or public.is_admin());
drop policy if exists deny_insert on public.terms_acceptances;
create policy deny_insert on public.terms_acceptances as restrictive for insert to authenticated with check (false);
drop policy if exists deny_update on public.terms_acceptances;
create policy deny_update on public.terms_acceptances as restrictive for update to authenticated using (false);
drop policy if exists deny_delete on public.terms_acceptances;
create policy deny_delete on public.terms_acceptances as restrictive for delete to authenticated using (false);
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;

-- Aceitar a versão corrente (a data/hora é a do servidor; não se repete para a mesma versão).
create or replace function public.accept_terms(p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_version is distinct from (select value from public.app_settings where key = 'terms_version') then
    raise exception 'A versão dos Termos de Uso mudou. Actualize a página.';
  end if;
  insert into public.terms_acceptances (user_id, version) values (auth.uid(), p_version)
  on conflict (user_id, version) do nothing;
end $$;

-- O registo passa a guardar a aceitação feita no formulário (metadado terms_version), se for a versão corrente.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
  v_name text;
  v_phone text;
  v_prov text;
  v_dist text;
  v_terms text;
begin
  v_role := case when new.raw_user_meta_data ->> 'role' = 'agricultor'
                 then 'agricultor'::public.user_role else 'comprador'::public.user_role end;
  v_name := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                          nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
                          'Utilizador'), 120);
  if char_length(v_name) < 2 then v_name := v_name || '_'; end if;

  v_phone := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
  if v_phone is not null and v_phone !~ '^\+?[0-9 ]{7,20}$' then v_phone := null; end if;

  v_prov := nullif(btrim(new.raw_user_meta_data ->> 'province'), '');
  if v_prov is not null and v_prov not in ('Cabo Delgado','Niassa','Nampula','Zambézia','Tete','Manica',
                                           'Sofala','Inhambane','Gaza','Maputo','Maputo Cidade') then
    v_prov := null;
  end if;

  v_dist := left(nullif(btrim(new.raw_user_meta_data ->> 'district'), ''), 80);
  if v_dist is not null and char_length(v_dist) < 2 then v_dist := null; end if;

  insert into public.profiles (id, role, full_name, phone, province, district)
  values (new.id, v_role, v_name, v_phone, v_prov::public.mz_province, v_dist);

  v_terms := new.raw_user_meta_data ->> 'terms_version';
  if v_terms is not null and v_terms = (select value from public.app_settings where key = 'terms_version') then
    insert into public.terms_acceptances (user_id, version) values (new.id, v_terms)
    on conflict (user_id, version) do nothing;
  end if;
  return new;
end $$;

-- admin_set_setting passa a aceitar também a versão dos termos (alterar força nova aceitação).
create or replace function public.admin_set_setting(p_key text, p_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_key not in ('iva_rate', 'fee_agricultor', 'fee_comprador', 'terms_version') then
    raise exception 'Configuração inválida';
  end if;
  if p_value !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'Valor numérico inválido'; end if;
  insert into public.app_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  perform public.log_audit('configuracao', 'app_settings', p_key, jsonb_build_object('value', p_value));
end $$;

-- ===== 2) Pedir cotação a partir de um produto (atómico: cotação + item) =====
create or replace function public.create_quotation(
  p_product uuid, p_quantity numeric, p_province text, p_district text,
  p_locality text default null, p_needed_by date default null,
  p_notes text default null, p_logistics boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pr public.products%rowtype;
  v_id uuid;
begin
  if uid is null or not public.has_role('comprador') then
    raise exception 'Só compradores com conta activa podem pedir cotações' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Indique uma quantidade maior que zero'; end if;
  if p_needed_by is not null and p_needed_by < current_date then
    raise exception 'A data pretendida não pode estar no passado';
  end if;
  select * into pr from public.products where id = p_product and active and moderation_status = 'aprovado';
  if not found then raise exception 'Produto indisponível'; end if;

  insert into public.quotations (buyer_id, farmer_id, delivery_province, delivery_district, delivery_locality,
                                 needed_by, notes, needs_logistics)
  values (uid, pr.farmer_id, p_province::public.mz_province, btrim(p_district), nullif(btrim(p_locality), ''),
          p_needed_by, nullif(btrim(p_notes), ''), coalesce(p_logistics, true))
  returning id into v_id;

  insert into public.quotation_items (quotation_id, product_id, quantity, unit)
  values (v_id, pr.id, p_quantity, pr.unit);
  return v_id;
end $$;

-- ===== 3) Resposta do agricultor (preço por unidade + condições) =====
create or replace function public.respond_quotation(
  p_quotation uuid, p_unit_price numeric, p_conditions text,
  p_valid_until date default null, p_delivery_cost numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quotations%rowtype;
begin
  if uid is null or not public.has_role('agricultor') then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_unit_price is null or p_unit_price <= 0 then raise exception 'Indique um preço por unidade maior que zero'; end if;
  if p_conditions is null or char_length(btrim(p_conditions)) < 2 then raise exception 'Indique as condições da proposta'; end if;
  if p_delivery_cost is not null and p_delivery_cost < 0 then raise exception 'Custo de entrega inválido'; end if;
  if p_valid_until is not null and p_valid_until < current_date then raise exception 'A validade não pode estar no passado'; end if;

  select * into q from public.quotations where id = p_quotation for update;
  if not found or q.farmer_id <> uid then raise exception 'Cotação inválida'; end if;
  if q.status not in ('pendente', 'em_negociacao') then raise exception 'Esta cotação já não aceita resposta'; end if;

  update public.quotation_items set offered_unit_price_mzn = p_unit_price, offered_quantity = quantity
   where quotation_id = p_quotation;
  insert into public.quotation_responses (quotation_id, farmer_id, conditions, valid_until, delivery_cost_mzn)
  values (p_quotation, uid, btrim(p_conditions), p_valid_until, p_delivery_cost);  -- o trigger passa o estado a 'respondida'
end $$;

-- EXECUTE só para contas autenticadas (cada função valida o papel por dentro)
revoke execute on function public.accept_terms(text) from public, anon;
revoke execute on function public.create_quotation(uuid, numeric, text, text, text, date, text, boolean) from public, anon;
revoke execute on function public.respond_quotation(uuid, numeric, text, date, numeric) from public, anon;
grant execute on function public.accept_terms(text) to authenticated;
grant execute on function public.create_quotation(uuid, numeric, text, text, text, date, text, boolean) to authenticated;
grant execute on function public.respond_quotation(uuid, numeric, text, date, numeric) to authenticated;

-- ===== 4) Um só administrador (se já houver mais de um, avisa e não cria a regra) =====
do $$
begin
  if (select count(*) from public.profiles where role = 'administrador') > 1 then
    raise notice 'Existe mais de um administrador: a regra de administrador único NÃO foi criada. Corrija e volte a executar.';
  else
    create unique index if not exists one_admin_only on public.profiles ((true)) where role = 'administrador';
  end if;
end $$;
