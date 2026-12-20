-- AgroLink Moçambique — apoio de backend para o frontend V8
-- Executar APENAS no projecto de desenvolvimento Agrolink moz.
-- Cria uma vista pública sem telefone e adiciona a categoria Fruta se faltar.
-- Não altera mensalidades, avaliações, cotações, pagamentos ou reembolsos.

begin;

-- 1) Vista segura do diretório: não inclui telefone nem qualquer contacto pessoal.
create or replace view public.public_directory_safe
with (security_invoker = false) as
select
    p.id,
    p.role,
    p.full_name,
    p.company_name,
    p.province,
    p.district,
    p.locality,
    p.avatar_path,
    p.verified,
    coalesce(r.rating_avg, 0)::numeric(3,2) as rating_avg,
    coalesce(r.rating_count, 0)::integer as rating_count
from public.profiles p
left join (
    select
        reviewed_id,
        avg(rating) as rating_avg,
        count(*) as rating_count
    from public.reviews
    group by reviewed_id
) r on r.reviewed_id = p.id
where p.role in ('agricultor', 'comprador')
  and p.status = 'ativo';

revoke all on table public.public_directory_safe from public, anon, authenticated;
grant select on table public.public_directory_safe to authenticated;

-- A vista antiga contém contact_phone. Revogar acesso directo evita que
-- versões antigas do frontend continuem a consultar os contactos.
revoke all on table public.public_directory from public, anon, authenticated;

-- 2) Criar a categoria Fruta apenas se ainda não existir (sem duplicação).
do $$
begin
    if not exists (
        select 1
        from public.categories
        where lower(btrim(name)) = 'fruta'
    ) then
        insert into public.categories (name, active)
        values ('Fruta', true);
    end if;
end;
$$;

commit;
