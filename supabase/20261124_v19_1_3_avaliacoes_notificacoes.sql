-- AgroLink Moçambique V19.1.3
-- Notificar o outro participante quando uma avaliação é submetida.
-- Mantém as regras existentes: uma avaliação por participante, cotação concluída,
-- comentários moderados e publicação simultânea apenas quando existem duas avaliações.

create or replace function public.submit_review(p_quotation uuid, p_rating int, p_comment text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotations%rowtype;
  uid uuid := auth.uid();
  v_comment text := nullif(btrim(p_comment), '');
  v_other uuid;
  v_count integer;
begin
  if uid is null or not public.is_active_account() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'A classificação deve ser de 1 a 5 estrelas';
  end if;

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

  v_other := case when uid = q.buyer_id then q.farmer_id else q.buyer_id end;
  begin
    insert into public.reviews (quotation_id, reviewer_id, reviewed_id, rating, comment)
    values (p_quotation, uid, v_other, p_rating, v_comment);
  exception when unique_violation then
    raise exception 'Já avaliou esta cotação';
  end;

  select count(*) into v_count from public.reviews where quotation_id = p_quotation;
  if v_count = 2 then
    update public.reviews set published_at = now()
     where quotation_id = p_quotation and published_at is null;
    insert into public.notifications (user_id, kind, title, body, quotation_id)
    values (v_other, 'avaliacoes_publicadas', 'Avaliações publicadas',
            'As duas avaliações desta cotação foram publicadas. Consulte os detalhes da operação.', p_quotation);
    return true;
  end if;

  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (v_other, 'avaliacao_pendente', 'Nova avaliação recebida',
          'A outra parte já submeteu a sua avaliação. Abra os detalhes da cotação para avaliar também.', p_quotation);
  return false;
end $$;

revoke execute on function public.submit_review(uuid, int, text) from public, anon;
grant execute on function public.submit_review(uuid, int, text) to authenticated;
