-- AgroLink Moçambique V19.1.5 — compatibilidade do suporte com o esquema actual
-- Data: 2026-12-06
--
-- IMPORTANTE:
-- 1. Esta migração destina-se ao esquema já existente:
--    support_tickets.requester_id / assigned_admin_id
--    support_messages
--    support_ticket_events
-- 2. NÃO aplicar a antiga secção de suporte de
--    20261120_v19_1_assistencia_aprovacao_admin.sql neste esquema.
--    Essa secção pressupõe support_tickets.user_id e support_ticket_messages.
-- 3. Não cria tabelas de suporte, não apaga dados e não altera
--    assert_admin_permission(text).
-- 4. O frontend passa a usar RPCs para ler tickets e mensagens;
--    não são necessárias políticas SELECT directas para estas operações.

BEGIN;

-- -----------------------------------------------------------------
-- A. Permissões administrativas visíveis no frontend
-- -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_admin_permissions()
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória'
            USING ERRCODE = '42501';
    END IF;

    IF COALESCE(public.is_admin_owner(), false) THEN
        RETURN ARRAY[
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
        ]::text[];
    END IF;

    RETURN COALESCE(
        (
            SELECT array_agg(amp.permission ORDER BY amp.permission)
            FROM public.admin_members am
            JOIN public.admin_member_permissions amp
              ON amp.user_id = am.user_id
            WHERE am.user_id = auth.uid()
              AND am.active = true
        ),
        ARRAY[]::text[]
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.my_admin_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_admin_permissions() TO authenticated;


-- -----------------------------------------------------------------
-- B. Listagem dos tickets do próprio utilizador (sem SELECT directo)
-- -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_list_my_tickets()
RETURNS TABLE(
    id uuid,
    ticket_number bigint,
    subject text,
    category text,
    status text,
    priority text,
    assigned_admin_id uuid,
    created_at timestamptz,
    updated_at timestamptz,
    last_message_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        t.id,
        t.ticket_number,
        t.subject,
        t.category,
        t.status,
        t.priority,
        t.assigned_admin_id,
        t.created_at,
        t.updated_at,
        t.last_message_at
    FROM public.support_tickets t
    WHERE t.requester_id = v_user_id
    ORDER BY t.created_at DESC
    LIMIT 100;
END;
$function$;

REVOKE ALL ON FUNCTION public.support_list_my_tickets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_list_my_tickets() TO authenticated;


-- -----------------------------------------------------------------
-- C. Obter um ticket: requerente ou administrador com permissão view
--    Retorna JSON para facilitar o consumo no frontend.
-- -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_get_ticket(p_ticket_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_ticket record;
    v_user_id uuid := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória'
            USING ERRCODE = '42501';
    END IF;

    SELECT
        t.id,
        t.requester_id,
        t.subject,
        t.status,
        t.category,
        t.priority,
        t.created_at
    INTO v_ticket
    FROM public.support_tickets t
    WHERE t.id = p_ticket_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ticket não encontrado';
    END IF;

    IF v_ticket.requester_id <> v_user_id THEN
        PERFORM public.assert_admin_permission('view_support_tickets');
    END IF;

    RETURN jsonb_build_object(
        'id', v_ticket.id,
        'subject', v_ticket.subject,
        'status', v_ticket.status,
        'category', v_ticket.category,
        'priority', v_ticket.priority,
        'created_at', v_ticket.created_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.support_get_ticket(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_get_ticket(uuid) TO authenticated;


-- -----------------------------------------------------------------
-- D. Compatibilidade com os nomes RPC usados pelo frontend V19.1.5
-- -----------------------------------------------------------------

-- Criação: reutiliza a validação e os eventos da função já existente.
-- A prioridade é validada contra a CHECK constraint da tabela actual.
CREATE OR REPLACE FUNCTION public.create_support_ticket(
    p_subject text,
    p_category text,
    p_priority text,
    p_message text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_ticket_id uuid;
BEGIN
    IF p_priority IS NULL OR p_priority NOT IN (
        'baixa', 'normal', 'alta', 'urgente'
    ) THEN
        RAISE EXCEPTION 'Prioridade inválida';
    END IF;

    v_ticket_id := public.support_create_ticket(
        p_subject,
        p_category,
        p_message
    );

    UPDATE public.support_tickets
       SET priority = p_priority
     WHERE id = v_ticket_id
       AND requester_id = auth.uid();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Não foi possível definir a prioridade do ticket';
    END IF;

    RETURN v_ticket_id;
END;
$function$;


-- Resposta: reutiliza a função actual, que valida requerente/admin,
-- permissões de resposta, estados e regista o evento.
CREATE OR REPLACE FUNCTION public.reply_support_ticket(
    p_ticket uuid,
    p_message text
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT public.support_send_message(p_ticket, p_message);
$function$;


-- Listagem administrativa: reutiliza assert_admin_permission('view_support_tickets')
-- da função support_list_admin_tickets já existente.
CREATE OR REPLACE FUNCTION public.admin_list_support_tickets()
RETURNS TABLE(
    id uuid,
    user_name text,
    user_role text,
    subject text,
    category text,
    priority text,
    status text,
    created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT
        t.id,
        t.requester_name,
        t.requester_role,
        t.subject,
        t.category,
        t.priority,
        t.status,
        t.created_at
    FROM public.support_list_admin_tickets(NULL) AS t;
$function$;


-- Resolução: reutiliza a função actual e a permissão resolve_support_tickets.
CREATE OR REPLACE FUNCTION public.admin_resolve_support_ticket(p_ticket uuid)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT public.support_resolve_ticket(p_ticket);
$function$;


-- -----------------------------------------------------------------
-- E. Privilégios explícitos
-- -----------------------------------------------------------------
REVOKE ALL ON FUNCTION public.create_support_ticket(text, text, text, text)
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reply_support_ticket(uuid, text)
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_support_tickets()
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_resolve_support_ticket(uuid)
    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_support_ticket(text, text, text, text)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.reply_support_ticket(uuid, text)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_support_tickets()
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_support_ticket(uuid)
    TO authenticated;

-- As funções existentes de leitura de mensagens já verificam a identidade
-- e a permissão view_support_tickets. Apenas garantir EXECUTE autenticado.
GRANT EXECUTE ON FUNCTION public.support_get_ticket_messages(uuid)
    TO authenticated;

COMMIT;

-- -----------------------------------------------------------------
-- F. Verificação pós-migração (só leitura)
-- -----------------------------------------------------------------
SELECT
    p.proname AS funcao,
    pg_get_function_identity_arguments(p.oid) AS argumentos,
    pg_get_function_result(p.oid) AS retorno
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
      'my_admin_permissions',
      'support_list_my_tickets',
      'support_get_ticket',
      'create_support_ticket',
      'reply_support_ticket',
      'admin_list_support_tickets',
      'admin_resolve_support_ticket',
      'support_get_ticket_messages'
  )
ORDER BY p.proname;
