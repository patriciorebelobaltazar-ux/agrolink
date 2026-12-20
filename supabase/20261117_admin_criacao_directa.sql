-- AgroLink Moçambique — criação directa de administradores secundários
-- Aplicar APENAS no projecto de desenvolvimento neukdxoiundrekaorheh.
-- Preserva as 18 permissões existentes e não altera a estrutura das tabelas.

begin;

create or replace function public.admin_register_secondary(
  p_user_id uuid,
  p_permissions text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_allowed constant text[] := array[
    'manage_farmers',
    'manage_buyers',
    'moderate_products',
    'moderate_reviews',
    'manage_payments',
    'manage_quotation_payments',
    'manage_refunds',
    'manage_reports',
    'manage_subscriptions',
    'manage_verification',
    'view_users',
    'view_reports',
    'view_support_tickets',
    'reply_support_tickets',
    'assign_support_tickets',
    'forward_support_tickets',
    'resolve_support_tickets',
    'manage_support_settings'
  ];
  v_invalid_count integer;
begin
  if auth.uid() is null or not public.is_admin_owner() then
    raise exception 'Apenas o administrador principal pode gerir administradores.'
      using errcode = '42501';
  end if;

  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'Identificador de utilizador inválido.';
  end if;

  if p_permissions is null or cardinality(p_permissions) = 0 then
    raise exception 'Seleccione pelo menos uma permissão.';
  end if;

  if cardinality(p_permissions) > cardinality(v_allowed) then
    raise exception 'Número de permissões inválido.';
  end if;

  select count(*) into v_invalid_count
  from unnest(p_permissions) as selected(permission)
  where selected.permission is null
     or not (selected.permission = any(v_allowed));

  if v_invalid_count > 0 then
    raise exception 'A selecção contém permissões não autorizadas.';
  end if;

  if cardinality(p_permissions) <> (
    select count(distinct selected.permission)
    from unnest(p_permissions) as selected(permission)
  ) then
    raise exception 'A selecção contém permissões duplicadas.';
  end if;

  -- A conta passa a ter o papel administrativo. Mantém-se o mesmo utilizador Auth.
  update public.profiles
     set role = 'administrador',
         status = 'ativo'
   where id = p_user_id;

  if not found then
    raise exception 'O perfil do utilizador não foi criado no sistema.';
  end if;

  insert into public.admin_members (user_id, active, created_by)
  values (p_user_id, true, auth.uid())
  on conflict (user_id) do update
    set active = true;

  delete from public.admin_member_permissions
   where user_id = p_user_id;

  insert into public.admin_member_permissions
    (user_id, permission, granted_by, granted_at)
  select p_user_id, selected.permission, auth.uid(), now()
    from unnest(p_permissions) as selected(permission);
end;
$function$;

revoke all on function public.admin_register_secondary(uuid, text[]) from public;
revoke all on function public.admin_register_secondary(uuid, text[]) from anon;
grant execute on function public.admin_register_secondary(uuid, text[]) to authenticated;

commit;

-- Verificação da função criada:
-- select routine_name, security_type
-- from information_schema.routines
-- where routine_schema = 'public'
--   and routine_name = 'admin_register_secondary';
