-- AgroLink Moçambique: reconstrução segura da gestão de administradores secundários.
-- Aplicar APENAS no projecto de desenvolvimento neukdxoiundrekaorheh.
-- Não altera admin_owner, os 18 nomes de permissões, nem os módulos funcionais existentes.
-- A migração altera handle_new_user para separar convites administrativos do registo comum.

begin;

create table if not exists public.admin_pending_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  permissions text[] not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  claimed_by uuid references public.profiles(id),
  claimed_at timestamptz
);

alter table public.admin_pending_invites enable row level security;
revoke all on public.admin_pending_invites from anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
  v_name text;
  v_phone text;
  v_prov text;
  v_dist text;
  v_terms text;
  v_ref text;
  v_mgr uuid;
  v_fee text;
begin
  -- Contas convidadas para administração não entram no fluxo normal de agricultor/comprador.
  -- O acesso permanece pendente até o destinatário confirmar o e-mail e reclamar o convite.
  if new.raw_user_meta_data ->> 'agrolink_admin_pending' = 'true'
     and exists (select 1 from public.admin_pending_invites i
                  where i.email = lower(coalesce(new.email, ''))
                    and i.claimed_at is null and i.expires_at > now()) then
    v_name := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                            nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
                            'Administrador'), 120);
    if char_length(v_name) < 2 then v_name := v_name || '_'; end if;
    insert into public.profiles (id, role, status, full_name)
    values (new.id, 'administrador'::public.user_role, 'por_validar', v_name);
    return new;
  end if;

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

  insert into public.profiles (id, role, status, full_name, phone, province, district)
  values (new.id, v_role, 'por_validar', v_name, v_phone, v_prov::public.mz_province, v_dist);

  v_terms := new.raw_user_meta_data ->> 'terms_version';
  if v_terms is not null and v_terms = (select value from public.app_settings where key = 'terms_version') then
    insert into public.terms_acceptances (user_id, version) values (new.id, v_terms)
    on conflict (user_id, version) do nothing;
  end if;

  -- Atribuição automática se o registo veio da ligação de um gestor do mesmo tipo de cliente.
  v_ref := upper(nullif(btrim(new.raw_user_meta_data ->> 'referral'), ''));
  if v_ref is not null then
    select s.user_id into v_mgr
      from public.staff_profiles s join public.profiles m on m.id = s.user_id
     where s.referral_code = v_ref and s.active and m.status = 'ativo'
       and ((m.role = 'gestor_agricultores' and v_role = 'agricultor')
         or (m.role = 'gestor_compradores' and v_role = 'comprador'));
    if v_mgr is not null then
      insert into public.client_assignments (client_id, manager_id, assigned_by) values (new.id, v_mgr, v_mgr);
      insert into public.notifications (user_id, kind, title, body)
      values (v_mgr, 'cliente_atribuido', 'Novo cliente atribuído', v_name || ' registou-se pela sua ligação.');
    end if;
  end if;

  select value into v_fee from public.app_settings where key = 'fee_' || v_role::text;
  insert into public.notifications (user_id, kind, title, body)
  values (new.id, 'boas_vindas', 'Bem-vindo ao AgroLink',
    'A sua conta foi criada com sucesso e aguarda validação administrativa. A mensalidade aplicável é de '
    || coalesce(v_fee, '—') || ' MT por 30 dias. Pode submeter o primeiro pagamento por M-Pesa ou e-Mola em Minha conta > Mensalidade; '
    || 'o comprovativo será verificado pela administração. A aprovação depende da confirmação do pagamento e da validação dos dados.');
  insert into public.notifications (user_id, kind, title, body)
  select a.id, 'novo_registo', 'Novo registo', v_name || ' (' || v_role::text || ')'
    from public.profiles a where a.role = 'administrador' and a.status = 'ativo';
  return new;
end $$;



-- Associação imediata de conta existente: só converte perfis activos de agricultor/comprador.
-- Não reactiva contas suspensas/por validar nem altera a palavra-passe existente.
create or replace function public.admin_register_secondary(p_user_id uuid, p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_allowed constant text[] := array[
    'manage_farmers','manage_buyers','moderate_products','moderate_reviews','manage_payments',
    'manage_quotation_payments','manage_refunds','manage_reports','manage_subscriptions',
    'manage_verification','view_users','view_reports','view_support_tickets','reply_support_tickets',
    'assign_support_tickets','forward_support_tickets','resolve_support_tickets','manage_support_settings'
  ];
  v_role text;
  v_status text;
begin
  perform public.assert_admin_owner();
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'Utilizador inválido.'; end if;
  if p_permissions is null or cardinality(p_permissions) < 1 or cardinality(p_permissions) > 18
     or exists(select 1 from unnest(p_permissions) x(permission) where x.permission is null or not (x.permission = any(v_allowed)))
     or cardinality(p_permissions) <> (select count(distinct x.permission) from unnest(p_permissions) x(permission)) then
    raise exception 'Permissões inválidas ou duplicadas.';
  end if;
  select p.role::text, p.status::text into v_role, v_status from public.profiles p where p.id=p_user_id for update;
  if not found then raise exception 'O perfil do utilizador não existe.'; end if;
  if v_role = 'administrador' then
    raise exception 'A conta já tem perfil administrativo. Utilize a gestão de administradores para alterar permissões ou reactivar.';
  elsif v_role not in ('agricultor','comprador') then
    raise exception 'Só é possível associar contas existentes de agricultores ou compradores.';
  end if;
  if v_status <> 'ativo' then raise exception 'A conta existente tem de estar activa; contas suspensas ou por validar não podem ser reactivadas por esta operação.'; end if;
  update public.profiles set role='administrador' where id=p_user_id;
  insert into public.admin_members(user_id,active,created_by) values(p_user_id,true,auth.uid())
    on conflict(user_id) do update set active=true;
  delete from public.admin_member_permissions where user_id=p_user_id;
  insert into public.admin_member_permissions(user_id,permission,granted_by,granted_at)
  select p_user_id,x.permission,auth.uid(),now() from unnest(p_permissions) x(permission);
end;
$function$;

-- Activação só pode ser feita pelo destinatário autenticado com e-mail confirmado.
create or replace function public.admin_activate_pending_invite()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v_inv public.admin_pending_invites%rowtype;
begin
  if v_uid is null then raise exception 'Autenticação obrigatória' using errcode = '42501'; end if;
  select lower(u.email), u.email_confirmed_at into v_email, v_confirmed
    from auth.users u where u.id = v_uid;
  if v_email is null or v_confirmed is null then return false; end if;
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

create or replace function public.admin_list_secondary()
returns table(user_id uuid, email text, full_name text, active boolean, created_at timestamptz, permissions text[])
language plpgsql stable security definer set search_path = '' as $function$
begin
  perform public.assert_admin_owner();
  return query
    select am.user_id, u.email::text, p.full_name, am.active, am.created_at,
           coalesce(array_agg(amp.permission order by amp.permission) filter (where amp.permission is not null), array[]::text[])
      from public.admin_members am
      join public.profiles p on p.id = am.user_id
      left join auth.users u on u.id = am.user_id
      left join public.admin_member_permissions amp on amp.user_id = am.user_id
     where am.user_id <> auth.uid() and p.role::text = 'administrador'
     group by am.user_id, u.email, p.full_name, am.active, am.created_at
     order by am.created_at desc;
end;
$function$;

create or replace function public.admin_update_secondary_permissions(p_user_id uuid, p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_allowed constant text[] := array[
    'manage_farmers','manage_buyers','moderate_products','moderate_reviews','manage_payments',
    'manage_quotation_payments','manage_refunds','manage_reports','manage_subscriptions',
    'manage_verification','view_users','view_reports','view_support_tickets','reply_support_tickets',
    'assign_support_tickets','forward_support_tickets','resolve_support_tickets','manage_support_settings'
  ];
begin
  perform public.assert_admin_owner();
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'Administrador inválido.'; end if;
  if p_permissions is null or cardinality(p_permissions) < 1 or cardinality(p_permissions) > 18 then
    raise exception 'Seleccione entre 1 e 18 permissões.';
  end if;
  if exists(select 1 from unnest(p_permissions) x(permission) where x.permission is null or not (x.permission = any(v_allowed)))
     or cardinality(p_permissions) <> (select count(distinct x.permission) from unnest(p_permissions) x(permission)) then
    raise exception 'A lista contém permissões inválidas ou duplicadas.';
  end if;
  if not exists(select 1 from public.admin_members am join public.profiles p on p.id=am.user_id
                 where am.user_id=p_user_id and p.role::text='administrador') then
    raise exception 'Administrador secundário não encontrado.';
  end if;
  delete from public.admin_member_permissions where user_id=p_user_id;
  insert into public.admin_member_permissions(user_id,permission,granted_by,granted_at)
  select p_user_id, x.permission, auth.uid(), now() from unnest(p_permissions) x(permission);
end;
$function$;

create or replace function public.admin_set_secondary_active(p_user_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  perform public.assert_admin_owner();
  if p_user_id is null or p_user_id = auth.uid() then raise exception 'Administrador inválido.'; end if;
  update public.admin_members am set active = coalesce(p_active,false)
   where am.user_id=p_user_id
     and exists(select 1 from public.profiles p where p.id=am.user_id and p.role::text='administrador');
  if not found then raise exception 'Administrador secundário não encontrado.'; end if;
end;
$function$;

revoke all on function public.admin_activate_pending_invite() from public, anon;
grant execute on function public.admin_activate_pending_invite() to authenticated;
revoke all on function public.admin_list_secondary() from public, anon;
grant execute on function public.admin_list_secondary() to authenticated;
revoke all on function public.admin_update_secondary_permissions(uuid,text[]) from public, anon;
grant execute on function public.admin_update_secondary_permissions(uuid,text[]) to authenticated;
revoke all on function public.admin_set_secondary_active(uuid,boolean) from public, anon;
grant execute on function public.admin_set_secondary_active(uuid,boolean) to authenticated;

commit;

-- Verificação pós-aplicação:
-- select proname, prosecdef from pg_proc join pg_namespace n on n.oid=pronamespace
-- where n.nspname='public' and proname in ('admin_activate_pending_invite','admin_list_secondary',
-- 'admin_update_secondary_permissions','admin_set_secondary_active');
-- select count(*) from public.admin_members;
-- select count(*) from public.admin_member_permissions;
