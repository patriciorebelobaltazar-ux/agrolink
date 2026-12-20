# AgroLink Moçambique — Auditoria V19.1.4 → V19.1.5

Âmbito: js/app.js, js/quotes.js, js/ui.js, index.html, Edge Functions e migrações SQL fornecidas.
**Não foi possível rever** as migrações base 0100–0500 (não vieram no ZIP): políticas RLS de profiles/products, funções
is_admin/assert_admin e políticas de storage. Corra `supabase/00_VERIFICACAO_SEGURANCA_V19_1_5.sql` e envie o resultado.

## Erros reais encontrados e corrigidos
| # | Gravidade | Problema | Correcção |
|---|---|---|---|
| 1 | Alta | Concluir venda confirmada falhava: `quotations_guard` não previa `confirmado → concluida` (sem conclusão não há avaliações). Reproduzido em PostgreSQL. | SQL A1 |
| 2 | Alta | Permissões dos administradores secundários só eram aplicadas na assistência; qualquer secundário activo podia confirmar pagamentos, criar reembolsos, alterar IVA/mensalidades via API. | SQL A4 (permissão por função; `admin_set_setting` só principal) + menus filtrados no frontend |
| 3 | Média | Vista `public_directory_safe` incluía avaliações ainda privadas na média/contagem (quebra a avaliação simultânea). | SQL A2 |
| 4 | Média | Convite de admin: registo próprio com metadado `agrolink_admin_pending` + e-mail convidado podia reclamar o convite. | SQL A3 (exige `invited_at`) |
| 5 | Alta | "Criar administrador" nunca funcionava: regex de e-mail com `\\` rejeitava todos os e-mails e `create-admin` é um stub 410. | Formulário passa a usar `invite-admin` (convite por e-mail, sem palavra-passe) |
| 6 | Alta | Assistência chamava funções/tabelas inexistentes no SQL fornecido (`support_*`). | Frontend alinhado com `create_support_ticket`, `reply_support_ticket`, `support_tickets`, `support_ticket_messages` |
| 7 | Média | Índice `one_admin_only` impede administradores secundários. | SQL A5(c) |
| 8 | Média | Renovação do token/regresso ao separador recarregava a app (perdia formulários); login carregava o perfil duas vezes (Termos duplicados). | Eventos filtrados + carregamento deduplicado |
| 9 | Baixa | Estado da conta anterior e rascunhos ficavam no dispositivo após sair. | `clearSessionState()` |
| 10 | Baixa | `data-tab` ignorado quando havia `data-view`; mensagens técnicas de BD mostradas ao utilizador. | Corrigido; `friendly()` oculta detalhes técnicos |

## Melhorias de segurança
Palavra-passe mínima 10 (+ lista de comuns, sem conter o e-mail); limitação local de tentativas de login; Termos "falham fechado";
Content-Security-Policy e referrer-policy; `noopener noreferrer` em ligações assinadas; Escape fecha janelas; distância ≤ 5000 km;
mensagem clara para ligações de e-mail expiradas; privilégios por omissão sem `anon` em novas funções.

## Aplicar
1. Correr `00_VERIFICACAO_SEGURANCA_V19_1_5.sql`. 2. Aplicar `20261204_v19_1_5_correccoes_seguranca.sql` primeiro num clone.
3. Ler os NOTICE (funções "SALTADA" precisam de revisão manual). 4. Publicar o frontend.
Nota: `admin_approve_quotation` ficou com `manage_quotation_payments`, mas o ecrã diz "só administrador principal": decida qual vale.

## Pendente / recomendado (não alterável só no código)
- Alojar o SDK Supabase localmente ou fixar versão + SRI (hoje `@2` é flutuante; não consegui obter o hash daqui).
- `frame-ancestors` e HSTS só como cabeçalhos HTTP do alojamento.
- No painel Supabase: confirmação de e-mail, protecção de palavras-passe vazadas, CAPTCHA, MFA do admin principal, Redirect URLs (lista no fim do script de verificação).
- Políticas SELECT com `is_admin()` dão leitura total a qualquer admin; restringir por permissão é o passo seguinte.
- Sem paginação nas listas (catálogo 60, utilizadores 200); sem reserva de stock em cotações.
- `admin_register_secondary` pode converter uma conta com histórico em admin: convém bloquear.
- Pasta `backup-fase1/` (código antigo) foi retirada do pacote: não a publique.

## Testes feitos
SQL em PostgreSQL 16 (esquema simulado): bug reproduzido antes e resolvido depois, idempotente, permissões, convites, distância.
Frontend em Chromium com SDK simulado: 14 verificações (registo, login, convite, menus por permissão, CSP sem violações). Não testado contra o vosso Supabase real.


## Revisão complementar de compatibilidade do suporte (06-12-2026)
A análise posterior da estrutura real do Supabase identificou que o esquema de suporte já existente usa
`requester_id`, `support_messages` e `support_ticket_events`. A migração histórica V19.1 que pressupõe
`user_id` e `support_ticket_messages` não deve ser aplicada à base de dados actual.
Consultar `RELATORIO-REVISAO-V19-1-5-COMPATIBILIDADE-SUPORTE.md` e aplicar, em ambiente de desenvolvimento,
`supabase/20261206_v19_1_5_compatibilidade_suporte.sql`.
