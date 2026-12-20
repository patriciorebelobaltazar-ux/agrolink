-- AgroLink Moçambique — fixar o montante submetido pelo comprador
-- Aplicar APENAS no projecto de desenvolvimento Agrolink moz
-- Project ref: neukdxoiundrekaorheh
-- Requer a migração 1100 e as correcções de segurança posteriores já aplicadas.
-- O valor da cotação é obtido da linha de pagamento criada pelo servidor.
-- O cliente não pode reduzir, aumentar ou substituir esse valor.

begin;

create or replace function public.submit_quotation_payment(
  p_quotation uuid, p_method text, p_payer_name text, p_payer_phone text, p_reference text,
  p_amount numeric, p_paid_on date, p_proof_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q public.quotations%rowtype;
  pay public.quotation_payments%rowtype;
  v_ref text := btrim(coalesce(p_reference, ''));
begin
  if uid is null or not public.is_active_account() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  select * into q from public.quotations where id = p_quotation for update;
  if not found or q.buyer_id <> uid then raise exception 'Cotação inválida'; end if;
  if q.status <> 'pendente' or q.paid_at is not null then raise exception 'Esta cotação já não aceita pagamento'; end if;
  select * into pay from public.quotation_payments where quotation_id = p_quotation for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if pay.status = 'em_verificacao' then raise exception 'O pagamento já foi submetido e está em verificação'; end if;
  if pay.status not in ('pendente', 'rejeitado') then raise exception 'Esta cotação já não aceita pagamento'; end if;
  if p_method not in ('mpesa', 'emola') then raise exception 'Escolha M-Pesa ou e-Mola'; end if;
  if not exists (select 1 from public.payment_accounts where method = p_method and active and number is not null) then
    raise exception 'Este método de pagamento ainda não está disponível';
  end if;
  if p_payer_name is null or char_length(btrim(p_payer_name)) < 2 then raise exception 'Indique o nome do titular que pagou'; end if;
  if char_length(v_ref) < 4 then raise exception 'Indique a referência da transacção'; end if;
  if p_amount is null or p_amount <> pay.total_mzn then
    raise exception 'O valor submetido não corresponde ao total fixado da cotação (% MT).', pay.total_mzn;
  end if;
  if p_paid_on is null or p_paid_on > current_date or p_paid_on < current_date - 90 then raise exception 'Data do pagamento inválida'; end if;
  if p_proof_path is not null and (p_proof_path not like (uid::text || '/%') or p_proof_path like '%..%'
     or not exists (select 1 from storage.objects where bucket_id = 'quotation-proofs' and name = p_proof_path)) then
    raise exception 'Comprovativo inválido';
  end if;
  if exists (select 1 from public.payments pm where pm.method = p_method
              and pm.reference_norm = upper(regexp_replace(v_ref, '\s', '', 'g')) and pm.status <> 'rejeitado') then
    raise exception 'Esta referência de transacção já foi submetida';
  end if;
  begin
    update public.quotation_payments
       set method = p_method, payer_name = btrim(p_payer_name), payer_phone = btrim(p_payer_phone), reference = v_ref,
           paid_amount = pay.total_mzn, paid_on = p_paid_on, proof_path = p_proof_path,
           status = 'em_verificacao', rejection_reason = null, verified_by = null, verified_at = null
     where id = pay.id;
  exception when unique_violation then
    raise exception 'Esta referência de transacção já foi submetida';
  end;
  insert into public.quotation_payment_events (payment_id, event, actor_id, note)
  values (pay.id, 'submetido', uid, upper(p_method) || ' ' || v_ref);
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  select a.id, 'pagamento_cotacao', 'Pagamento de cotação para verificar', 'Referência ' || v_ref || ' (' || upper(p_method) || ')', p_quotation
    from public.profiles a where a.role = 'administrador' and a.status = 'ativo';
  insert into public.notifications (user_id, kind, title, body, quotation_id)
  values (uid, 'pagamento_cotacao', 'Pagamento submetido', 'O seu comprovativo está em verificação pela administração.', p_quotation);
  perform public.log_audit('pagamento_cotacao_submetido', 'quotation_payments', pay.id::text, jsonb_build_object('method', p_method, 'amount', pay.total_mzn));
end $$;

revoke all on function public.submit_quotation_payment(uuid, text, text, text, text, numeric, date, text) from public;
revoke all on function public.submit_quotation_payment(uuid, text, text, text, text, numeric, date, text) from anon;
grant execute on function public.submit_quotation_payment(uuid, text, text, text, text, numeric, date, text) to authenticated;

commit;
