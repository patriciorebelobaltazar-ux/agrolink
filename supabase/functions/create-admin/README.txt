CREATE-ADMIN — AgroLink Moçambique

Secrets necessários na Edge Function:
- SUPABASE_URL (normalmente disponibilizado pelo Supabase)
- SUPABASE_ANON_KEY ou SUPABASE_PUBLISHABLE_KEY
- SUPABASE_SERVICE_ROLE_KEY (somente no servidor/Edge Function; nunca no frontend)
- AGROLINK_FRONTEND_ORIGIN (por exemplo, http://localhost:8000)

A função valida a sessão e chama is_admin_owner() com o JWT do administrador principal.
Usa a service role exclusivamente para criar/pesquisar/apagar utilizadores no Supabase Auth.
A atribuição das permissões é feita por RPC autenticada, protegida por is_admin_owner().

Comportamento:
- E-mail novo: cria conta confirmada com a palavra-passe temporária e atribui permissões.
- E-mail existente: associa o utilizador como administrador e não altera a palavra-passe existente.
- Se a atribuição falhar depois de criar uma conta nova, tenta apagar a conta Auth recém-criada.

Antes de publicar:
1. Aplicar a migração 20261117_admin_criacao_directa.sql no projecto de desenvolvimento neukdxoiundrekaorheh.
2. Criar/confirmar os Secrets acima.
3. Publicar a função create-admin.
4. Publicar o frontend actualizado.
5. Testar com uma conta de teste e confirmar o papel, admin_members e admin_member_permissions.

Não aplicar no projecto Agrolink moz.dv.
