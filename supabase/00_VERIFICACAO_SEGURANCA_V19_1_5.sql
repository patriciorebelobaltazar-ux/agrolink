-- AgroLink Moçambique V19.1.5 — VERIFICAÇÃO DE SEGURANÇA (SÓ LEITURA: não altera nada).
-- Cole no SQL Editor do Supabase (como postgres) e carregue em Run. Cada bloco devolve uma tabela.
-- O ideal é cada bloco marcado "DEVE ESTAR VAZIO" devolver 0 linhas. Envie o resultado completo para análise.
-- Nota: as migrações 0100–0500 (base) não vieram no pacote; este script serve para confirmar o que lá está.

-- 1) Tabelas do schema public SEM row level security  [DEVE ESTAR VAZIO]
select 'sem_rls' as controlo, c.relname as objecto
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
 order by 2;

-- 2) Políticas que dão acesso total (using true) ao papel anon ou a "public"  [REVER cada linha]
select tablename, policyname, cmd, roles, qual
  from pg_policies
 where schemaname = 'public' and (qual = 'true' or with_check = 'true')
   and (roles::text like '%anon%' or roles::text like '%public%');

-- 3) Funções SECURITY DEFINER sem search_path fixo (risco de sequestro de funções)  [DEVE ESTAR VAZIO]
select p.proname as funcao
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prosecdef
   and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
 order by 1;

-- 4) Funções executáveis por visitantes sem sessão (anon)  [REVER: só deviam estar as realmente públicas]
select p.proname as funcao, pg_get_function_identity_arguments(p.oid) as argumentos
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and has_function_privilege('anon', p.oid, 'EXECUTE')
 order by 1;

-- 5) Funções admin_* sem verificação de permissão (aplicar a migração V19.1.5 e voltar a correr)  [DEVE ESTAR VAZIO]
select p.proname as funcao
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%'
   and p.proname <> 'admin_activate_pending_invite'  -- exceção legítima: é o convidado a activar o seu próprio convite
   and pg_get_functiondef(p.oid) !~ '(assert_admin_permission|assert_admin_owner|can_manage_support)'
 order by 1;

-- 6) Armazenamento: buckets, visibilidade, limites e tipos permitidos
--    Esperado: avatars e product-images públicos; private-documents, payment-proofs, quotation-proofs, refund-proofs PRIVADOS.
select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id;

-- 7) Políticas de storage.objects (quem lê/escreve/apaga cada bucket)
select policyname, cmd, roles, qual, with_check from pg_policies
 where schemaname = 'storage' and tablename = 'objects' order by policyname;

-- 8) Colunas que "authenticated" pode ESCREVER em profiles e products
--    Em profiles NÃO devem aparecer: role, status, verified, verified_at, status_reason.
select table_name, column_name, privilege_type
  from information_schema.column_privileges
 where table_schema = 'public' and table_name in ('profiles', 'products', 'product_images', 'notifications')
   and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE')
 order by table_name, column_name, privilege_type;

-- 9) Vistas: definer/invoker e quem lê  (vistas definer com acesso anon expõem dados a visitantes)
select c.relname as vista, coalesce(c.reloptions::text, '(definer por omissão)') as opcoes,
       has_table_privilege('anon', c.oid, 'SELECT') as anon_le,
       has_table_privilege('authenticated', c.oid, 'SELECT') as autenticado_le
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'v' order by 1;

-- 10) Administradores: o índice one_admin_only impede administradores secundários  [DEVE ESTAR VAZIO]
select indexname, indexdef from pg_indexes where schemaname = 'public' and indexname = 'one_admin_only';
select count(*) as perfis_administrador from public.profiles where role = 'administrador';
select count(*) as membros_activos, (select count(*) from public.admin_member_permissions) as permissoes_atribuidas
  from public.admin_members where active;

-- 11) A vista do diretório só pode contar avaliações publicadas  [vista_corrigida deve ser true]
select pg_get_viewdef('public.public_directory_safe'::regclass) like '%published_at%' as vista_corrigida;

-- 12) O guarda de estados permite concluir venda confirmada  [permite_confirmado_concluida deve ser true]
select pg_get_functiondef('public.quotations_guard()'::regprocedure) like '%''confirmado''%''concluida''%' as permite_confirmado_concluida;

-- 13) Funções que o frontend chama e têm de existir  [DEVE ESTAR VAZIO]
select f as funcao_em_falta
  from unnest(array[
    'get_client_app_settings','is_admin_owner','my_membership','submit_payment','simulate_transport','create_quotation',
    'submit_quotation_payment','buyer_cancel_quotation','complete_quotation','submit_review','accept_terms',
    'admin_moderate_product','admin_set_verified','admin_set_account_status','admin_moderate_review',
    'admin_confirm_quotation_payment','admin_reject_quotation_payment','admin_approve_quotation','admin_create_refund',
    'admin_start_refund','admin_complete_refund','admin_fail_refund','admin_save_tariff','admin_set_setting',
    'admin_list_secondary','admin_update_secondary_permissions','admin_set_secondary_active','admin_register_secondary',
    'admin_activate_pending_invite','create_support_ticket','reply_support_ticket','admin_list_support_tickets',
    'admin_resolve_support_ticket','my_admin_permissions','support_get_ticket'
  ]) f
 where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f);

-- 14) Contas de administração pendentes e convites por reclamar
select email, created_at, expires_at, claimed_at from public.admin_pending_invites order by created_at desc limit 20;

-- 15) Últimos eventos sensíveis no registo de auditoria (se a tabela se chamar audit_log)
-- select * from public.audit_log order by created_at desc limit 50;

-- LISTA MANUAL (painel Supabase → Authentication / Project Settings) — não consultável por SQL:
--  [ ] Confirmação de e-mail obrigatória (Authentication → Providers → Email → Confirm email)
--  [ ] Comprimento mínimo de palavra-passe 10 ou mais + "Leaked password protection" activada (plano Pro)
--  [ ] Site URL e Redirect URLs só com o domínio de produção (sem localhost em produção)
--  [ ] CAPTCHA (Turnstile/hCaptcha) no registo e na recuperação de palavra-passe
--  [ ] Limites de e-mail/OTP (Rate Limits) revistos
--  [ ] Edge Functions invite-admin e create-admin com "Verify JWT" ligado; AGROLINK_FRONTEND_ORIGIN = domínio de produção
--  [ ] MFA (TOTP) activo para a conta do administrador principal
--  [ ] Cópias de segurança automáticas / Point-in-time recovery activos; service_role nunca em ficheiros do frontend
