-- AgroLink Moçambique V19.1.5 — correcções de segurança e de fluxo.
-- NÃO executar às cegas. Ordem recomendada:
--   1) correr 00_VERIFICACAO_SEGURANCA_V19_1_5.sql (só lê) e guardar o resultado;
--   2) ler este ficheiro e o RELATORIO-AUDITORIA-V19-1-5.md;
--   3) aplicar primeiro num projecto de teste/clone, nunca directamente em produção;
--   4) voltar a correr a verificação e confirmar os pontos A1 a A6.
-- Pode ser executado mais de uma vez (usa "create or replace", "if exists" e testes de existência).
-- Requer as migrações 0100 a 20261124 já aplicadas.

begin;

-- ======================================================================================
-- A1. Concluir uma venda confirmada estava bloqueado pelo guarda de estados.
--     complete_quotation() (V19.1) passa 'confirmado' -> 'concluida' em nome do comprador/agricultor,
--     mas quotations_guard() só previa 'aceite' -> 'concluida'. Resultado: "Confirmar conclusão"
--     falhava sempre e, sem cotação concluída, ninguém podia avaliar.
-- ======================================================================================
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
    when old.status = 'pendente'   and new.status = 'aceite'     then is_f and old.paid_at is not null
    when old.status = 'pendente'   and new.status = 'recusada'   then is_f and old.paid_at is not null
    when old.status = 'pendente'   and new.status = 'cancelada'  then is_b and old.paid_at is null
    when old.status = 'aceite'     and new.status = 'concluida'  then (is_b or is_f) and old.paid_at is not null
    when old.status = 'confirmado' and new.status = 'concluida'  then (is_b or is_f) and old.paid_at is not null
    else false end, false);
  if not ok then
    raise exception 'Transição de estado não permitida: % -> %', old.status, new.status;
  end if;
  return new;
end $$;

-- ======================================================================================
-- A2. A vista do diretório (V8) contava TODAS as avaliações, incluindo as ainda privadas.
--     Isso revelava a nota (média/contagem) de uma avaliação que, pelas regras de publicação
--     simultânea, devia continuar secreta até as duas partes avaliarem.
-- ======================================================================================
create or replace view public.public_directory_safe
with (security_invoker = false) as
select
    p.id, p.role, p.full_name, p.company_name, p.province, p.district, p.locality, p.avatar_path, p.verified,
    coalesce(r.rating_avg, 0)::numeric(3,2) as rating_avg,
    coalesce(r.rating_count, 0)::integer as rating_count
from public.profiles p
left join (
    select reviewed_id, avg(rating) as rating_avg, count(*) as rating_count
      from public.reviews
     where published_at is not null
     group by reviewed_id
) r on r.reviewed_id = p.id
where p.role in ('agricultor', 'comprador')
  and p.status = 'ativo';

revoke all on table public.public_directory_safe from public, anon;
grant select on table public.public_directory_safe to authenticated;

-- ======================================================================================
-- A3. Convites de administrador: só vale uma conta realmente CONVIDADA pelo Supabase Auth.
--     Antes, quem se registasse por conta própria com o metadado agrolink_admin_pending=true e o
--     e-mail de um convite pendente criava um perfil administrativo "por validar" com palavra-passe
--     sua; se o dono do e-mail confirmasse a mensagem, o atacante podia activar o convite.
--     users.invited_at só é preenchido pelo convite feito com a service role (função invite-admin).
-- ======================================================================================
create or replace function public.admin_activate_pending_invite()
returns boolean
language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v_invited timestamptz;
  v_inv public.admin_pending_invites%rowtype;
begin
  if v_uid is null then raise exception 'Autenticação obrigatória' using errcode = '42501'; end if;
  select lower(u.email), u.email_confirmed_at, u.invited_at into v_email, v_confirmed, v_invited
    from auth.users u where u.id = v_uid;
  if v_email is null or v_confirmed is null or v_invited is null then return false; end if;
  if not exists (select 1 from auth.users u where u.id = v_uid and nullif(u.encrypted_password, '') is not null) then return false; end if;

  select * into v_inv from public.admin_pending_invites
   where email = v_email and claimed_at is null and expires_at > now()
   for update;
  if not found then return false; end if;

  if not exists (select 1 from public.profiles p where p.id = v_uid
                  and p.role::text = 'administrador' and p.status::text = 'por_validar') then
    raise exception 'O perfil convidado não está no estado esperado.';
  end if;
  if cardinality(v_inv.permissions) < 1 or cardinality(v_inv.permissions) > 18
     or exists(select 1 from unnest(v_inv.permissions) x(permission) where x.permission is null or x.permission not in (
       'manage_farmers','manage_buyers','moderate_products','moderate_reviews','manage_payments',
       'manage_quotation_payments','manage_refunds','manage_reports','manage_subscriptions',
       'manage_verification','view_users','view_reports','view_support_tickets','reply_support_tickets',
       'assign_support_tickets','forward_support_tickets','resolve_support_tickets','manage_support_settings'
     ))
     or cardinality(v_inv.permissions) <> (select count(distinct x.permission) from unnest(v_inv.permissions) x(permission)) then
    raise exception 'Convite contém permissões inválidas ou duplicadas.';
  end if;

  update public.profiles set status = 'ativo', status_reason = null where id = v_uid;
  insert into public.admin_members(user_id, active, created_by)
  values (v_uid, true, v_inv.created_by)
  on conflict (user_id) do update set active = true;
  delete from public.admin_member_permissions where user_id = v_uid;
  insert into public.admin_member_permissions(user_id, permission, granted_by, granted_at)
  select v_uid, x.permission, v_inv.created_by, now()
    from unnest(v_inv.permissions) as x(permission);
  update public.admin_pending_invites set claimed_by = v_uid, claimed_at = now() where id = v_inv.id;
  return true;
end;
$function$;

revoke all on function public.admin_activate_pending_invite() from public, anon;
grant execute on function public.admin_activate_pending_invite() to authenticated;

-- ======================================================================================
-- A4. Permissões administrativas passam a ser aplicadas no SERVIDOR.
--     Até aqui, as 18 permissões só eram verificadas na assistência (can_manage_support).
--     Todas as outras funções admin_* chamavam apenas assert_admin(): qualquer administrador
--     secundário activo, mesmo com uma única permissão de leitura, podia confirmar pagamentos,
--     criar reembolsos ou alterar mensalidades e IVA chamando a API directamente.
--     O administrador principal (is_admin_owner) tem sempre todas as permissões.
-- ======================================================================================
create or replace function public.has_admin_permission(p_permissions text[])
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.is_admin_owner(), false)
      or exists (select 1
                   from public.admin_members am
                   join public.admin_member_permissions ap on ap.user_id = am.user_id
                  where am.user_id = auth.uid() and am.active
                    and ap.permission = any (p_permissions));
$$;

create or replace function public.assert_admin_permission(p_permissions text[])
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_admin_permission(p_permissions) then
    raise exception 'Não tem permissão para esta operação.' using errcode = '42501';
  end if;
end $$;

-- Permissões do utilizador actual (o frontend usa-as só para esconder menus; o servidor decide).
create or replace function public.my_admin_permissions()
returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Autenticação obrigatória' using errcode = '42501'; end if;
  if coalesce(public.is_admin_owner(), false) then
    return array['manage_farmers','manage_buyers','moderate_products','moderate_reviews','manage_payments',
                 'manage_quotation_payments','manage_refunds','manage_reports','manage_subscriptions',
                 'manage_verification','view_users','view_reports','view_support_tickets','reply_support_tickets',
                 'assign_support_tickets','forward_support_tickets','resolve_support_tickets','manage_support_settings'];
  end if;
  return coalesce((select array_agg(ap.permission order by ap.permission)
                     from public.admin_members am
                     join public.admin_member_permissions ap on ap.user_id = am.user_id
                    where am.user_id = auth.uid() and am.active), array[]::text[]);
end $$;

revoke all on function public.has_admin_permission(text[]) from public, anon, authenticated;
revoke all on function public.assert_admin_permission(text[]) from public, anon, authenticated;
revoke all on function public.my_admin_permissions() from public, anon;
grant execute on function public.my_admin_permissions() to authenticated;

-- Acrescenta a verificação de permissão às funções admin_* existentes SEM reescrever o corpo de cada uma:
-- lê a definição actual, insere a chamada logo a seguir a "perform public.assert_admin();" e volta a criar a função
-- (os privilégios EXECUTE mantêm-se). Funções com outro formato são saltadas e listadas em NOTICE para revisão manual.
do $$
declare
  v_map jsonb := jsonb_build_object(
    'admin_moderate_product',             jsonb_build_array('moderate_products'),
    'admin_set_verified',                 jsonb_build_array('manage_verification'),
    'admin_set_account_status',           jsonb_build_array('manage_farmers', 'manage_buyers'),
    'admin_moderate_review',              jsonb_build_array('moderate_reviews'),
    'admin_set_payment_account',          jsonb_build_array('manage_payments'),
    'admin_start_verification',           jsonb_build_array('manage_payments', 'manage_subscriptions'),
    'admin_confirm_payment',              jsonb_build_array('manage_payments', 'manage_subscriptions'),
    'admin_reject_payment',               jsonb_build_array('manage_payments', 'manage_subscriptions'),
    'admin_membership_overview',          jsonb_build_array('manage_payments', 'manage_subscriptions', 'view_reports'),
    'admin_confirm_quotation_payment',    jsonb_build_array('manage_quotation_payments'),
    'admin_reject_quotation_payment',     jsonb_build_array('manage_quotation_payments'),
    'admin_approve_quotation',            jsonb_build_array('manage_quotation_payments'),
    'admin_save_tariff',                  jsonb_build_array('manage_quotation_payments'),
    'admin_start_refund',                 jsonb_build_array('manage_refunds'),
    'admin_complete_refund',              jsonb_build_array('manage_refunds'),
    'admin_fail_refund',                  jsonb_build_array('manage_refunds'),
    'admin_create_refund',                jsonb_build_array('manage_refunds'),
    'admin_set_setting',                  jsonb_build_array('__owner__')
  );
  r record;
  v_def text;
  v_new text;
  v_list text;
  v_done int := 0;
begin
  for r in
    select p.oid, p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in (select jsonb_object_keys(v_map))
  loop
    v_def := pg_get_functiondef(r.oid);
    if v_def like '%assert_admin_permission%' or v_def like '%assert_admin_owner%' then
      continue;  -- já protegida
    end if;
    if position('perform public.assert_admin();' in v_def) = 0 then
      raise notice 'SALTADA (rever à mão, não usa "perform public.assert_admin();"): %', r.proname;
      continue;
    end if;
    if v_map -> r.proname = jsonb_build_array('__owner__') then
      v_new := replace(v_def, 'perform public.assert_admin();', 'perform public.assert_admin(); perform public.assert_admin_owner();');
    else
      select string_agg(quote_literal(x), ', ') into v_list from jsonb_array_elements_text(v_map -> r.proname) x;
      v_new := replace(v_def, 'perform public.assert_admin();',
                       'perform public.assert_admin(); perform public.assert_admin_permission(array[' || v_list || ']);');
    end if;
    execute v_new;
    v_done := v_done + 1;
    raise notice 'Permissão aplicada: %', r.proname;
  end loop;
  raise notice 'Funções protegidas nesta execução: %', v_done;
  -- Funções do mapa que não existem neste projecto (ex.: admin_create_refund, se vier de outra migração):
  for r in select k from jsonb_object_keys(v_map) k
            where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = k)
  loop
    raise notice 'Função inexistente neste projecto (ignorada): %', r.k;
  end loop;
end $$;

-- ======================================================================================
-- A5. Defesa em profundidade
-- ======================================================================================
-- (a) Distância de transporte: valores absurdos (ex.: 99999999 km) geravam totais irreais.
do $$
begin
  if to_regclass('public.quotation_transport') is not null
     and not exists (select 1 from pg_constraint where conname = 'quotation_transport_distance_max') then
    alter table public.quotation_transport
      add constraint quotation_transport_distance_max check (distance_km <= 5000) not valid;
  end if;
end $$;

-- (b) Novas funções criadas no futuro deixam de ficar executáveis por visitantes sem sessão (anon) por omissão.
--     Não altera funções existentes. Cada nova função deve conceder EXECUTE só a quem precisa.
alter default privileges in schema public revoke execute on functions from public, anon;

-- (c) O guarda "um só administrador" (migração 0800) é incompatível com administradores secundários:
--     admin_register_secondary()/convites definem role='administrador' em mais do que um perfil.
--     Se o índice ainda existir, essas operações falham com violação de unicidade.
drop index if exists public.one_admin_only;

commit;

-- ======================================================================================
-- Verificação rápida depois de aplicar (como postgres, no SQL Editor):
--   select proname, pg_get_functiondef(oid) like '%assert_admin_permission%' as protegida
--     from pg_proc where pronamespace = 'public'::regnamespace and proname like 'admin\_%' order by 1;
--   select pg_get_viewdef('public.public_directory_safe'::regclass) like '%published_at%' as vista_corrigida;
-- Teste funcional: com uma conta de administrador secundário SEM manage_refunds, chamar admin_start_refund
-- deve devolver "Não tem permissão para esta operação."; com a conta principal deve funcionar.
-- ======================================================================================
