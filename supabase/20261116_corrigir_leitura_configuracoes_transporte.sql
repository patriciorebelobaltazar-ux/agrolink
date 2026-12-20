-- AgroLink Moçambique
-- Corrige a leitura das configurações no frontend sem abrir SELECT directo
-- da tabela app_settings aos compradores/agricultores.
--
-- Aplicar apenas no projecto de desenvolvimento: Agrolink moz
-- Project ref: neukdxoiundrekaorheh

begin;

create or replace function public.get_client_app_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_settings jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sessão não autenticada.'
      using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status in ('ativo', 'por_validar')
  ) then
    raise exception 'A conta não está autorizada a consultar as configurações.'
      using errcode = '42501';
  end if;

  select coalesce(
    jsonb_object_agg(s.key, s.value),
    '{}'::jsonb
  )
  into v_settings
  from public.app_settings s
  where s.key in (
    'iva_rate',
    'transport_vat',
    'fee_agricultor',
    'fee_comprador'
  );

  return v_settings;
end;
$function$;

revoke all on function public.get_client_app_settings() from public;
revoke all on function public.get_client_app_settings() from anon;
grant execute on function public.get_client_app_settings() to authenticated;

commit;

-- Verificação após executar:
-- select public.get_client_app_settings();
-- Executar esta verificação no SQL Editor como postgres confirma o retorno,
-- mas o teste funcional deve ser feito também com uma sessão autenticada
-- de comprador no frontend.
