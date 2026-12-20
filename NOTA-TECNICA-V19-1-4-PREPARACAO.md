# AgroLink Moçambique — Nota técnica V19.1.4 (preparação)

## Estado do pacote
Este pacote parte integralmente do ZIP V19.1.3 recebido em 24/11/2026. Não substitui nem altera as migrações já existentes. Nenhuma migração SQL foi executada.

## Verificações feitas no código
- O projecto usa Supabase JS v2 carregado por CDN (`@supabase/supabase-js@2`).
- O login e o registo actuais usam e-mail/palavra-passe.
- Não existe ainda integração Google OAuth no `app.js`.
- O trigger `public.handle_new_user()` cria o perfil no momento da criação do utilizador. Quando não recebe `raw_user_meta_data.role = 'agricultor'`, atribui `comprador` por omissão.
- Por isso, acrescentar apenas um botão Google seria inseguro: um agricultor poderia ser criado como comprador, e os Termos/aceitação e dados obrigatórios não seriam registados correctamente.
- A avaliação bilateral já está ligada à página de detalhes da cotação. A avaliação só aparece quando `quotations.status = 'concluida'`; o comprador tem de confirmar a conclusão e depois ambos podem avaliar. A função SQL `submit_review` publica as duas avaliações apenas depois de ambas serem submetidas.
- O autosave existente é parcial e local ao navegador (`localStorage`), não é ainda um autosave universal. Alguns formulários e campos sensíveis estão excluídos intencionalmente.

## Requisitos antes de activar “Continuar com Google”
1. Criar uma função RPC segura de conclusão de registo OAuth, que valide `auth.uid()`, aceite apenas `agricultor` ou `comprador`, valide a versão actual dos Termos, e actualize/crie o perfil sem permitir alteração de papel após o onboarding.
2. Definir como tratar contas existentes com o mesmo e-mail para evitar perfis duplicados ou associação indevida de identidades.
3. Só depois acrescentar os botões Google ao registo e ao login, com selecção explícita do tipo de conta antes do redireccionamento.
4. Configurar o fornecedor Google no Supabase e os URLs autorizados no painel Google/Supabase. O Client Secret deve ser inserido apenas no painel do fornecedor, nunca no frontend nem enviado por chat.

## Próximo passo SQL recomendado
Antes de criar a RPC ou uma migração, executar apenas o ficheiro `supabase/00_PRECHECK_V19_1_3.sql` e analisar os resultados. Não executar ainda `20261124_v19_1_3_avaliacoes_notificacoes.sql` sem confirmar que os objectos e funções existentes correspondem ao precheck.

## Segurança dos rascunhos
Não guardar palavras-passe, códigos OTP, documentos BI, imagens, comprovativos, referências de pagamento, tokens ou valores financeiros em `localStorage`. O autosave deve guardar apenas campos de texto não sensíveis, isolados por utilizador e formulário, e limpar o rascunho apenas depois de submissão confirmada.

## Limite desta preparação
Esta versão é uma preparação técnica e de diagnóstico. Não anuncia Google OAuth como implementado, não cria automaticamente uma nova migração e não altera o comportamento de autenticação ou pagamentos em produção.
