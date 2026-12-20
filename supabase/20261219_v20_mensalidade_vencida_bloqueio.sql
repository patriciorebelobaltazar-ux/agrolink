-- V20 (19/12/2026): mensalidade VENCIDA = modo de consulta.
-- Agricultores e compradores com mensalidade vencida não podem publicar/editar produtos, criar cotações,
-- pagar cotações nem avaliar. Continuam a poder: ver as suas informações, descarregar relatórios em PDF (feitos no navegador),
-- pagar/renovar a mensalidade, usar a Assistência e exercer direitos de privacidade.
-- Aplicação no servidor (triggers) para não depender só do navegador. Administradores e processos internos (auth.uid() nulo) não são afectados.
-- «Por pagar» (nunca pagou) mantém o comportamento actual. Pode repetir-se.

create or replace function public.membership_expired(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null
     and exists (select 1 from public.payments where user_id = p_user and status = 'confirmado')
     and not exists (select 1 from public.payments where user_id = p_user and status = 'confirmado' and ends_at > now());
$$;
revoke all on function public.membership_expired(uuid) from public, anon, authenticated;

create or replace function public.enforce_active_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() and public.membership_expired(auth.uid()) then
    raise exception 'Mensalidade vencida: só pode consultar as suas informações e descarregar relatórios. Renove a mensalidade para continuar.'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.enforce_active_membership() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['products', 'product_images', 'quotations', 'quotation_payments', 'reviews'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_enforce_membership on public.%I', t);
      execute format('create trigger trg_enforce_membership before insert or update or delete on public.%I
                      for each row execute function public.enforce_active_membership()', t);
    end if;
  end loop;
end $$;

-- Teste rápido (como utilizador com mensalidade vencida): inserir um produto deve falhar com a mensagem acima.
