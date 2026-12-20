# AgroLink Moçambique — V17: gestão de administradores

## Base
- Continuação directa da V16 (base V15 + canais digitais Facebook/YouTube + parceria Vortex Digital).
- Escopo limitado à gestão de administradores secundários.
- O administrador principal existente (`admin_owner`) não é recriado nem alterado.
- As 18 chaves de permissões existentes são preservadas sem renomeação.

## Fluxos implementados
1. E-mail já existente no Auth: associação imediata, sem enviar e-mail e sem alterar password. Por segurança, só converte perfis activos de agricultor/comprador; perfis suspensos ou por validar são recusados, nunca reactivados implicitamente.
2. E-mail novo: cria convite Supabase, com estado administrativo pendente e permissões guardadas numa tabela privada. O trigger `handle_new_user()` reconhece o marcador `agrolink_admin_pending` e cria apenas o perfil administrativo pendente, sem executar mensalidades, referrals ou notificações de registo normal.
3. O destinatário confirma o e-mail, define a sua própria palavra-passe (mínimo 12 caracteres) e só então o RPC `admin_activate_pending_invite()` activa o perfil e aplica as permissões.
4. O painel lista administradores secundários, permite editar permissões e suspender/reactivar a associação. A suspensão define `admin_members.active=false`, sem suspender a conta pessoal do Supabase nem alterar o perfil de outros módulos.

## Ficheiros novos/alterados
- `js/app.js`: interface, convite, definição de password e gestão de permissões/estado.
- `supabase/20261118_reconstrucao_gestao_administradores.sql`: tabela privada de convites, branch isolado do trigger e RPCs owner-only.
- `supabase/functions/invite-admin/index.ts`: Edge Function que valida sessão/owner, distingue contas existentes e envia convites novos.
- `supabase/config.toml`: `verify_jwt=true` para a Edge Function.

## Instalação no projecto de desenvolvimento
1. Confirmar que o projecto Supabase seleccionado é `neukdxoiundrekaorheh` (Agrolink moz). Não aplicar em `Agrolink moz.dv`.
2. Fazer backup/export da função actual `public.handle_new_user()` e rever a função incluída nesta migração contra a definição actual do projecto. A migração substitui essa função para inserir o desvio de convites administrativos, preservando o fluxo normal documentado na migração 1010.
3. Executar `supabase/20261118_reconstrucao_gestao_administradores.sql` no SQL Editor do projecto de desenvolvimento.
4. Em Authentication > URL Configuration, adicionar o URL de redireccionamento do frontend usado no teste (por exemplo `http://localhost:8000`) e o domínio de produção quando estiver configurado. Manter Email confirmation/Confirm email activo.
5. Configurar os secrets da Edge Function no projecto: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (ou `SUPABASE_PUBLISHABLE_KEY`), `SUPABASE_SERVICE_ROLE_KEY` e `AGROLINK_FRONTEND_ORIGIN`. A chave service role é exclusivamente de servidor; nunca colocar no frontend nem partilhar no chat.
6. Deploy da função nova e desactivação do endpoint legado: `supabase functions deploy invite-admin` e `supabase functions deploy create-admin`. O `create-admin` incluído nesta versão responde 410 e já não cria contas. Manter JWT verification activo.
7. Publicar/testar o frontend V17 no mesmo domínio/URL definido em `AGROLINK_FRONTEND_ORIGIN`.

## Testes obrigatórios após instalação
- Conta nova: convite recebido; e-mail confirmado; utilizador define password; perfil muda de `por_validar` para `ativo`; associação e permissões são criadas uma única vez.
- Conta existente activa: associação imediata; sem novo e-mail e sem alteração da password.
- Conta suspensa/por validar: associação recusada e estado preservado.
- Administrador secundário sem permissão: chamadas protegidas pelos módulos devem continuar a ser recusadas por `assert_admin_permission`.
- Suspensão: `admin_members.active=false` bloqueia as operações protegidas; reactivação repõe apenas a associação.
- Tentativa de executar RPCs como administrador secundário: recusada por `assert_admin_owner()`.
- Confirmar que o registo normal de agricultores/compradores continua a gerar os perfis, mensalidades e notificações esperados.

## Estado de validação
- JavaScript do frontend validado com `node --check`.
- ZIP verificado estruturalmente.
- Não foi executada migração SQL nem deploy no Supabase; estas operações requerem execução explícita no projecto correcto e testes de integração.
