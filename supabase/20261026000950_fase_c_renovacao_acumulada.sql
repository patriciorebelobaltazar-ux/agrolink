-- 0950: renovação acumulada da mensalidade (decisão de 09/11/2026).
-- A data inicial continua a ser a da confirmação, mas os 30 dias somam-se ao fim da mensalidade
-- ainda activa, para quem renova antes do vencimento não perder dias.
-- Substitui apenas admin_confirm_payment (as permissões EXECUTE mantêm-se). Pode repetir-se.
create or replace function public.admin_confirm_payment(p_payment uuid, p_amount_received numeric)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  p public.payments%rowtype;
  v_current_end timestamptz;
  v_end timestamptz;
begin
  perform public.assert_admin();
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if p.user_id = auth.uid() then raise exception 'Não pode confirmar o seu próprio pagamento'; end if;
  if p.status not in ('pendente', 'em_verificacao') then raise exception 'Este pagamento já foi decidido'; end if;
  if p_amount_received is null or p_amount_received < p.expected_amount then
    raise exception 'O valor recebido é inferior à mensalidade (% MT). Rejeite o pagamento ou corrija o valor.', p.expected_amount;
  end if;
  select max(ends_at) into v_current_end from public.payments
   where user_id = p.user_id and status = 'confirmado';
  v_end := greatest(now(), coalesce(v_current_end, now())) + interval '30 days';
  update public.payments
     set status = 'confirmado', confirmed_amount = p_amount_received, verified_by = auth.uid(),
         confirmed_at = now(), starts_at = now(), ends_at = v_end, rejection_reason = null
   where id = p_payment;
  insert into public.notifications (user_id, kind, title, body)
  values (p.user_id, 'pagamento_confirmado', 'Pagamento confirmado',
          'A sua mensalidade está activa até ' || to_char(v_end, 'DD/MM/YYYY') || '.');
  perform public.log_audit('pagamento_confirmado', 'payments', p_payment::text,
    jsonb_build_object('amount', p_amount_received, 'ends_at', v_end));
  return v_end;
end $$;
