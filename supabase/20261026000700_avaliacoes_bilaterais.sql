-- 0700: avaliações bilaterais com publicação simultânea.
-- Estado anterior (migração 0600): qualquer avaliação ficava logo visível (política "using (true)"),
-- as médias contavam todas as avaliações e submit_review devolvia void.
-- Passa a ser: cada parte avalia uma vez; as avaliações ficam PRIVADAS até as duas partes
-- terem avaliado; nesse momento as duas são publicadas no mesmo instante (published_at igual).
-- Se uma parte nunca avaliar, a outra nunca é publicada. Pode ser executada mais de uma vez.
-- Requer 0100 a 0600.

-- 1) Colunas novas
alter table public.reviews add column if not exists published_at timestamptz;
alter table public.reviews add column if not exists comment_hidden boolean not null default false;
create index if not exists reviews_published_idx on public.reviews (reviewed_id) where published_at is not null;

-- 2) Avaliações antigas: só ficam publicadas se a cotação já tinha as duas avaliações
update public.reviews r set published_at = now()
 where r.published_at is null
   and (select count(*) from public.reviews x where x.quotation_id = r.quotation_id) = 2;

-- 3) Regras dos comentários: sem ligações nem e-mails (novas linhas; "not valid" não falha com dados antigos)
alter table public.reviews drop constraint if exists reviews_comment_rules;
alter table public.reviews add constraint reviews_comment_rules
  check (comment is null or comment !~* '(https?://|www\.|[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,})') not valid;

-- 4) Leitura da tabela: cada pessoa só vê as SUAS avaliações enviadas (e o administrador todas).
--    As avaliações publicadas de terceiros lêem-se pela vista public_reviews (comentários ocultados saem a null).
drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to authenticated
  using (reviews.reviewer_id = auth.uid() or public.is_admin());
-- (as políticas restritivas deny_insert / deny_update / deny_delete da 0600 mantêm-se: sem escrita directa)

-- 5) Submissão (única forma de criar avaliações)
drop function if exists public.submit_review(uuid, int, text);
create function public.submit_review(p_quotation uuid, p_rating int, p_comment text default null)
returns boolean  -- true = as duas avaliações ficaram publicadas agora; false = a sua fica privada
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotations%rowtype;
  uid uuid := auth.uid();
  v_comment text := nullif(btrim(p_comment), '');
begin
  if uid is null or not public.is_active_account() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'A classificação deve ser de 1 a 5 estrelas';
  end if;

  -- Bloqueia a cotação: duas submissões em simultâneo ficam em fila e a segunda vê a primeira.
  select * into q from public.quotations where id = p_quotation for update;
  if not found or (q.buyer_id <> uid and q.farmer_id <> uid) then
    raise exception 'Cotação inválida';
  end if;
  if q.status <> 'concluida' then
    raise exception 'Só pode avaliar cotações concluídas';
  end if;
  if v_comment is not null and (char_length(v_comment) > 1000
     or v_comment ~* '(https?://|www\.|[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,})') then
    raise exception 'O comentário não pode ter mais de 1000 caracteres nem conter ligações ou e-mails';
  end if;

  begin
    insert into public.reviews (quotation_id, reviewer_id, reviewed_id, rating, comment)
    values (p_quotation, uid, case when uid = q.buyer_id then q.farmer_id else q.buyer_id end,
            p_rating, v_comment);
  exception when unique_violation then
    raise exception 'Já avaliou esta cotação';
  end;

  -- Publicação simultânea: só quando as duas partes avaliaram (mesmo now() nas duas linhas).
  if (select count(*) from public.reviews where quotation_id = p_quotation) = 2 then
    update public.reviews set published_at = now()
     where quotation_id = p_quotation and published_at is null;
    return true;
  end if;
  return false;
end $$;

revoke execute on function public.submit_review(uuid, int, text) from public, anon;
grant execute on function public.submit_review(uuid, int, text) to authenticated;

-- 6) Moderação de comentários (rating mantém-se; só o texto é ocultado)
create or replace function public.admin_moderate_review(p_review uuid, p_hide boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.reviews set comment_hidden = p_hide where id = p_review;
  if not found then raise exception 'Avaliação não encontrada'; end if;
  perform public.log_audit('avaliacao_comentario', 'reviews', p_review::text,
    jsonb_build_object('hidden', p_hide, 'note', p_note));
end $$;
revoke execute on function public.admin_moderate_review(uuid, boolean, text) from public, anon;
grant execute on function public.admin_moderate_review(uuid, boolean, text) to authenticated;

-- 7) Vistas: médias só com avaliações PUBLICADAS (actualizam-se sozinhas)
create or replace view public.public_farmer_profiles with (security_invoker = false) as
  select p.id, p.full_name, p.company_name, p.province, p.district, p.locality, p.avatar_path,
         p.verified,
         coalesce(r.a, 0)::numeric(3,2) as rating_avg,
         coalesce(r.n, 0)::int as rating_count
    from public.profiles p
    left join (select reviewed_id, avg(rating) as a, count(*) as n
                 from public.reviews where published_at is not null
                group by reviewed_id) r on r.reviewed_id = p.id
   where p.role = 'agricultor' and p.status = 'ativo';

create or replace view public.public_directory with (security_invoker = false) as
  select p.id, p.role, p.full_name, p.company_name, p.province, p.district, p.locality, p.avatar_path,
         p.verified,
         coalesce(r.a, 0)::numeric(3,2) as rating_avg,
         coalesce(r.n, 0)::int as rating_count,
         case when p.show_contact then p.phone else null end as contact_phone
    from public.profiles p
    left join (select reviewed_id, avg(rating) as a, count(*) as n
                 from public.reviews where published_at is not null
                group by reviewed_id) r on r.reviewed_id = p.id
   where p.role in ('agricultor', 'comprador') and p.status = 'ativo';

create or replace view public.public_reviews with (security_invoker = false) as
  select r.id, r.reviewed_id, r.rating,
         case when r.comment_hidden then null else r.comment end as comment,
         r.comment_hidden, r.published_at,
         p.full_name as reviewer_name, p.role as reviewer_role
    from public.reviews r
    join public.profiles p on p.id = r.reviewer_id
   where r.published_at is not null;

grant select on public.public_farmer_profiles to authenticated;
grant select on public.public_directory to authenticated;
grant select on public.public_reviews to authenticated;
