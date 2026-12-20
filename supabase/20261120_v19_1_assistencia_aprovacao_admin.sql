-- AgroLink V19.1: assistência e aprovação final de cotações pela administração
-- Aplicar apenas no projecto de desenvolvimento depois de rever o diff.

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (char_length(btrim(subject)) between 4 and 140),
  category text not null default 'Outro',
  priority text not null default 'normal' check (priority in ('normal','alta')),
  status text not null default 'aberto' check (status in ('aberto','em_atendimento','resolvido')),
  assigned_to uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  message text not null check (char_length(btrim(message)) between 2 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists support_tickets_user_created_idx on public.support_tickets(user_id, created_at desc);
create index if not exists support_ticket_messages_ticket_created_idx on public.support_ticket_messages(ticket_id, created_at);

create or replace function public.can_manage_support(p_permission text default 'view_support_tickets')
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.is_admin_owner(), false)
      or exists (select 1 from public.admin_members am
                 join public.admin_member_permissions ap on ap.user_id = am.user_id
                 where am.user_id = auth.uid() and am.active and ap.permission = p_permission);
$$;
revoke all on function public.can_manage_support(text) from public, anon;
grant execute on function public.can_manage_support(text) to authenticated;

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
revoke all on public.support_tickets, public.support_ticket_messages from anon;
grant select on public.support_tickets, public.support_ticket_messages to authenticated;

drop policy if exists support_ticket_owner_read on public.support_tickets;
create policy support_ticket_owner_read on public.support_tickets for select to authenticated
using (user_id = auth.uid() or public.can_manage_support('view_support_tickets'));
drop policy if exists support_message_participant_read on public.support_ticket_messages;
create policy support_message_participant_read on public.support_ticket_messages for select to authenticated
using (exists(select 1 from public.support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or public.can_manage_support('view_support_tickets'))));

create or replace function public.create_support_ticket(p_subject text, p_category text, p_priority text, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Autenticação obrigatória.' using errcode='42501'; end if;
  if char_length(btrim(coalesce(p_subject,''))) not between 4 and 140 or char_length(btrim(coalesce(p_message,''))) not between 10 and 3000 then raise exception 'Assunto ou descrição inválidos.'; end if;
  if not exists(select 1 from public.profiles where id=uid and role in ('agricultor','comprador')) then raise exception 'Apenas agricultores e compradores podem abrir pedidos.'; end if;
  insert into public.support_tickets(user_id,subject,category,priority) values(uid,btrim(p_subject),left(coalesce(p_category,'Outro'),60),case when p_priority='alta' then 'alta' else 'normal' end) returning id into v_id;
  insert into public.support_ticket_messages(ticket_id,sender_id,message) values(v_id,uid,btrim(p_message));
  insert into public.notifications(user_id,kind,title,body) select id,'support_ticket','Novo pedido de assistência','Foi submetido um pedido de assistência.' from public.profiles where role='administrador' and status='ativo';
  return v_id;
end $$;

create or replace function public.reply_support_ticket(p_ticket uuid, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v_owner uuid; v_status text;
begin
  if uid is null or char_length(btrim(coalesce(p_message,''))) not between 2 and 3000 then raise exception 'Mensagem inválida.'; end if;
  select user_id,status into v_owner,v_status from public.support_tickets where id=p_ticket for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if uid <> v_owner and not public.can_manage_support('reply_support_tickets') then raise exception 'Sem permissão para responder.' using errcode='42501'; end if;
  if v_status='resolvido' then raise exception 'Este pedido já foi resolvido.'; end if;
  insert into public.support_ticket_messages(ticket_id,sender_id,message) values(p_ticket,uid,btrim(p_message));
  update public.support_tickets set status=case when uid=v_owner then 'em_atendimento' else 'em_atendimento' end, updated_at=now() where id=p_ticket;
  insert into public.notifications(user_id,kind,title,body)
  values(case when uid=v_owner then (select id from public.profiles where role='administrador' and status='ativo' order by created_at limit 1) else v_owner end,
         'support_reply','Actualização de assistência','Foi adicionada uma resposta ao seu pedido de assistência.');
end $$;

create or replace function public.admin_list_support_tickets()
returns table(id uuid,user_name text,user_role text,subject text,category text,priority text,status text,created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_support('view_support_tickets') then raise exception 'Não tem permissão para consultar tickets de assistência.' using errcode='42501'; end if;
  return query select t.id,coalesce(p.company_name,p.full_name),p.role::text,t.subject,t.category,t.priority,t.status,t.created_at
    from public.support_tickets t join public.profiles p on p.id=t.user_id order by t.created_at desc limit 200;
end $$;

create or replace function public.admin_resolve_support_ticket(p_ticket uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not public.can_manage_support('resolve_support_tickets') then raise exception 'Não tem permissão para resolver tickets.' using errcode='42501'; end if;
  update public.support_tickets set status='resolvido',updated_at=now() where id=p_ticket returning user_id into v_user;
  if v_user is null then raise exception 'Pedido não encontrado.'; end if;
  insert into public.notifications(user_id,kind,title,body) values(v_user,'support_resolved','Pedido de assistência resolvido','O seu pedido foi marcado como resolvido.');
end $$;

revoke all on function public.create_support_ticket(text,text,text,text) from public,anon;
revoke all on function public.reply_support_ticket(uuid,text) from public,anon;
revoke all on function public.admin_list_support_tickets() from public,anon;
revoke all on function public.admin_resolve_support_ticket(uuid) from public,anon;
grant execute on function public.create_support_ticket(text,text,text,text) to authenticated;
grant execute on function public.reply_support_ticket(uuid,text) to authenticated;
grant execute on function public.admin_list_support_tickets() to authenticated;
grant execute on function public.admin_resolve_support_ticket(uuid) to authenticated;

-- Confirmar pagamento não notifica o agricultor: a venda só lhe é comunicada após aprovação administrativa.
create or replace function public.admin_confirm_quotation_payment(p_payment uuid, p_amount_received numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.quotation_payments%rowtype; q public.quotations%rowtype;
begin
  perform public.assert_admin();
  select * into pay from public.quotation_payments where id=p_payment for update;
  if not found then raise exception 'Pagamento não encontrado'; end if;
  if pay.status <> 'em_verificacao' then raise exception 'Este pagamento não está em verificação'; end if;
  if pay.buyer_id=auth.uid() then raise exception 'Não pode confirmar o seu próprio pagamento'; end if;
  if p_amount_received is null or p_amount_received < pay.total_mzn then raise exception 'O valor recebido é inferior ao total da cotação (% MT).',pay.total_mzn; end if;
  select * into q from public.quotations where id=pay.quotation_id for update;
  if q.status<>'pendente' or q.paid_at is not null then raise exception 'A cotação já não está a aguardar pagamento'; end if;
  update public.quotation_payments set status='confirmado',confirmed_amount=p_amount_received,verified_by=auth.uid(),verified_at=now(),rejection_reason=null where id=p_payment;
  update public.quotations set paid_at=now() where id=q.id;
  insert into public.quotation_payment_events(payment_id,event,actor_id,note) values(p_payment,'confirmado',auth.uid(),'Valor recebido: '||p_amount_received);
  insert into public.notifications(user_id,kind,title,body,quotation_id)
    values(q.buyer_id,'pagamento_confirmado','Pagamento confirmado','O pagamento foi confirmado. A cotação aguarda agora a aprovação final da administração.',q.id);
  perform public.log_audit('pagamento_cotacao_confirmado','quotation_payments',p_payment::text,jsonb_build_object('amount',p_amount_received));
end $$;

-- A aprovação final passa a ser exclusivamente administrativa.
create or replace function public.admin_approve_quotation(p_quotation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.quotations%rowtype; pay public.quotation_payments%rowtype; v_product text;
begin
  perform public.assert_admin();
  select * into q from public.quotations where id=p_quotation for update;
  if not found then raise exception 'Cotação não encontrada.'; end if;
  if q.status <> 'pendente' or q.paid_at is null then raise exception 'A cotação deve estar pendente e com pagamento confirmado.'; end if;
  select * into pay from public.quotation_payments where quotation_id=q.id and status='confirmado' for update;
  if not found then raise exception 'Não existe pagamento confirmado para esta cotação.'; end if;
  select pr.name into v_product from public.quotation_items qi join public.products pr on pr.id=qi.product_id where qi.quotation_id=q.id limit 1;
  update public.quotations set status='confirmado',decided_at=now(),decision_reason=null where id=q.id;
  insert into public.notifications(user_id,kind,title,body,quotation_id)
    values(q.buyer_id,'cotacao_aprovada','Cotação aprovada pela administração',coalesce(v_product,'A sua cotação') || ' foi aprovada pela administração. A venda está confirmada.',q.id);
  insert into public.notifications(user_id,kind,title,body,quotation_id)
    values(q.farmer_id,'venda_confirmada','Venda confirmada',coalesce(v_product,'O seu produto') || ' foi confirmado numa venda pela administração. Não é necessária outra aprovação.',q.id);
  perform public.log_audit('cotacao_aprovada_administracao','quotations',q.id::text,jsonb_build_object('payment_id',pay.id));
end $$;
revoke all on function public.admin_approve_quotation(uuid) from public,anon;
grant execute on function public.admin_approve_quotation(uuid) to authenticated;

-- O agricultor deixa de poder decidir/aprovar/rejeitar; a decisão pertence à administração.
revoke execute on function public.farmer_decide_quotation(uuid,text,text) from authenticated;

-- O comprador e o agricultor podem concluir uma venda já confirmada, se necessário.
create or replace function public.complete_quotation(p_quotation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); q public.quotations%rowtype;
begin
  if uid is null then raise exception 'Acesso negado' using errcode='42501'; end if;
  select * into q from public.quotations where id=p_quotation for update;
  if not found or (q.buyer_id<>uid and q.farmer_id<>uid) then raise exception 'Cotação inválida'; end if;
  if q.status <> 'confirmado' then raise exception 'Só uma venda confirmada pode ser concluída'; end if;
  update public.quotations set status='concluida' where id=q.id;
  insert into public.notifications(user_id,kind,title,body,quotation_id)
    values(case when uid=q.buyer_id then q.farmer_id else q.buyer_id end,'cotacao_concluida','Venda concluída','A venda foi marcada como concluída.',q.id);
  perform public.log_audit('cotacao_concluida','quotations',q.id::text,'{}'::jsonb);
end $$;
revoke all on function public.complete_quotation(uuid) from public,anon;
grant execute on function public.complete_quotation(uuid) to authenticated;
