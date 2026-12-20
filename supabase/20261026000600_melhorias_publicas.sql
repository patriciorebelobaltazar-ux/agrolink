-- 0600: melhorias públicas: catálogo visível sem conta, diretório com contactos opcionais,
-- avaliações (estrelas), selo de verificação, registo com telefone/província.
-- Pode ser executada mais do que uma vez (usa "if not exists", "or replace" e "drop ... if exists").
-- Requer as migrações 0100 a 0500 já aplicadas.

-- ===== 1) Novas colunas do perfil =====
alter table public.profiles add column if not exists show_contact boolean not null default true;
alter table public.profiles add column if not exists verified boolean not null default false;
alter table public.profiles add column if not exists verified_at timestamptz;

-- O selo só muda por admin_set_verified(); o utilizador só pode alterar show_contact.
grant update (show_contact) on public.profiles to authenticated;

create or replace function public.profiles_protect() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.role, new.status, new.verified, new.verified_at)
         is distinct from (old.role, old.status, old.verified, old.verified_at) then
    raise exception 'Não pode alterar o papel, o estado ou a verificação da conta' using errcode = '42501';
  end if;
  return new;
end $$;

-- ===== 2) Registo: copia telefone, província e distrito (validados) dos metadados =====
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
  v_name text;
  v_phone text;
  v_prov text;
  v_dist text;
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
  return new;
end $$;

-- ===== 3) Avaliações =====
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  reviewed_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (quotation_id, reviewer_id),
  check (reviewer_id <> reviewed_id)
);
create index if not exists reviews_reviewed_idx on public.reviews (reviewed_id);
alter table public.reviews enable row level security;

drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to authenticated using (true);
drop policy if exists deny_insert on public.reviews;
create policy deny_insert on public.reviews as restrictive for insert to authenticated with check (false);
drop policy if exists deny_update on public.reviews;
create policy deny_update on public.reviews as restrictive for update to authenticated using (false);
drop policy if exists deny_delete on public.reviews;
create policy deny_delete on public.reviews as restrictive for delete to authenticated using (false);

revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;

-- Só quem participou numa cotação CONCLUÍDA pode avaliar a outra parte, uma vez por cotação.
create or replace function public.submit_review(p_quotation uuid, p_rating int, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.quotations%rowtype;
  uid uuid := auth.uid();
begin
  if uid is null or not public.is_active_account() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  select * into q from public.quotations where id = p_quotation;
  if not found or (q.buyer_id <> uid and q.farmer_id <> uid) then
    raise exception 'Cotação inválida';
  end if;
  if q.status <> 'concluida' then
    raise exception 'Só pode avaliar cotações concluídas';
  end if;
  insert into public.reviews (quotation_id, reviewer_id, reviewed_id, rating, comment)
  values (p_quotation, uid, case when uid = q.buyer_id then q.farmer_id else q.buyer_id end,
          p_rating, nullif(btrim(p_comment), ''));
end $$;

-- ===== 4) Selo de verificação (só administrador) =====
create or replace function public.admin_set_verified(p_user uuid, p_verified boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.profiles
     set verified = p_verified, verified_at = case when p_verified then now() else null end
   where id = p_user and role in ('agricultor', 'comprador');
  if not found then raise exception 'Utilizador não encontrado'; end if;
  perform public.log_audit('verificacao', 'profiles', p_user::text, jsonb_build_object('verified', p_verified));
end $$;

-- ===== 5) Vistas públicas (sem telefone para visitantes) =====
create or replace view public.public_farmer_profiles with (security_invoker = false) as
  select p.id, p.full_name, p.company_name, p.province, p.district, p.locality, p.avatar_path,
         p.verified,
         coalesce(r.a, 0)::numeric(3,2) as rating_avg,
         coalesce(r.n, 0)::int as rating_count
    from public.profiles p
    left join (select reviewed_id, avg(rating) as a, count(*) as n
                 from public.reviews group by reviewed_id) r on r.reviewed_id = p.id
   where p.role = 'agricultor' and p.status = 'ativo';

-- Catálogo para toda a gente (inclui visitantes sem conta): só produtos activos e aprovados.
create or replace view public.public_catalog with (security_invoker = false) as
  select pr.id, pr.name, pr.description, pr.price_mzn, pr.quantity, pr.unit,
         pr.province, pr.district, pr.locality, pr.harvest_period, pr.created_at,
         c.name as category_name, pr.farmer_id,
         f.full_name as farmer_name, f.company_name as farmer_company, f.avatar_path as farmer_avatar,
         f.verified as farmer_verified, f.rating_avg, f.rating_count,
         coalesce((select jsonb_agg(pi.storage_path order by pi.sort_order)
                     from public.product_images pi where pi.product_id = pr.id), '[]'::jsonb) as images
    from public.products pr
    join public.categories c on c.id = pr.category_id
    join public.public_farmer_profiles f on f.id = pr.farmer_id
   where pr.active and pr.moderation_status = 'aprovado';

-- Diretório para contas com sessão: o telefone só aparece se a pessoa mantiver "show_contact".
create or replace view public.public_directory with (security_invoker = false) as
  select p.id, p.role, p.full_name, p.company_name, p.province, p.district, p.locality, p.avatar_path,
         p.verified,
         coalesce(r.a, 0)::numeric(3,2) as rating_avg,
         coalesce(r.n, 0)::int as rating_count,
         case when p.show_contact then p.phone else null end as contact_phone
    from public.profiles p
    left join (select reviewed_id, avg(rating) as a, count(*) as n
                 from public.reviews group by reviewed_id) r on r.reviewed_id = p.id
   where p.role in ('agricultor', 'comprador') and p.status = 'ativo';

grant select on public.public_farmer_profiles to authenticated;
grant select on public.public_catalog to anon, authenticated;
grant select on public.public_directory to authenticated;

-- ===== 6) EXECUTE: só as duas funções novas ficam acessíveis à API =====
revoke execute on function public.submit_review(uuid, int, text) from public, anon;
revoke execute on function public.admin_set_verified(uuid, boolean) from public, anon;
grant execute on function public.submit_review(uuid, int, text) to authenticated;
grant execute on function public.admin_set_verified(uuid, boolean) to authenticated;
