# AgroLink Moçambique — Revisão V19.1.5 (compatibilidade do suporte)

## Base utilizada
Pacote recebido: `AgroLink_Mocambique_V19_1_5_Seguranca(1).zip`.

Esta revisão mantém a estrutura e a versão V19.1.5. Não migra o projecto para uma framework nem recria as tabelas existentes.

## Incompatibilidades encontradas

1. `support_tickets` no Supabase usa `requester_id` e `assigned_admin_id`; o frontend consultava `user_id`.
2. A tabela de mensagens existente é `support_messages`; o frontend consultava `support_ticket_messages`.
3. O frontend não usava a RPC existente `support_get_ticket_messages`, que valida o requerente ou a permissão administrativa.
4. Os estados reais incluem `aberto`, `em_analise`, `aguarda_utilizador`, `resolvido` e `fechado`; a interface apresentava apenas um subconjunto.
5. A interface administrativa mostrava a acção de resolver mesmo a administradores sem `resolve_support_tickets`.

## Alterações feitas

- A listagem do utilizador usa `support_list_my_tickets()` em vez de SELECT directo.
- A abertura de um ticket usa `support_get_ticket()` (nova RPC com validação de requerente/permissão).
- As mensagens usam `support_get_ticket_messages()` já existente.
- Criada migração de compatibilidade para os nomes RPC usados pelo frontend:
  - `create_support_ticket(text,text,text,text)`
  - `reply_support_ticket(uuid,text)`
  - `admin_list_support_tickets()`
  - `admin_resolve_support_ticket(uuid)`
- A listagem do próprio utilizador é implementada como `SECURITY DEFINER`, limitada a `requester_id = auth.uid()`.
- A interface reconhece todos os estados actuais e esconde as acções administrativas sem a permissão correspondente.
- `assert_admin_permission(text)` e as tabelas de suporte existentes não são alteradas.

## Ordem de aplicação

1. Fazer uma cópia de segurança da base de dados.
2. Confirmar que as funções de suporte existentes continuam presentes.
3. Executar `supabase/20261206_v19_1_5_compatibilidade_suporte.sql`.
4. Confirmar que a consulta de verificação no final da migração lista as funções esperadas.
5. Publicar os ficheiros frontend actualizados.

**Não executar a secção antiga de suporte** em `supabase/20261120_v19_1_assistencia_aprovacao_admin.sql` sobre a base de dados actual. Essa secção pressupõe outro esquema (`support_tickets.user_id` e `support_ticket_messages`) e não corresponde às tabelas reais do projecto. O ficheiro antigo foi mantido no pacote para histórico e para preservar as restantes alterações que possa conter.

## Segurança e limites desta revisão

- As operações de criação, resposta, listagem administrativa, resolução e leitura de mensagens passam por funções `SECURITY DEFINER` com validação de identidade/permissões.
- Não foram criadas políticas RLS permissivas nem concedido SELECT directo nas tabelas de suporte.
- A revisão do ZIP não permite confirmar as políticas, triggers e privilégios efectivos do projecto Supabase remoto. A migração deve ser aplicada primeiro no projecto de desenvolvimento e testada com contas reais de agricultor, comprador, administrador principal e administrador secundário.
- Não foi possível executar testes end-to-end contra o Supabase remoto nesta revisão.

## Testes manuais obrigatórios após publicação

- Agricultor: criar ticket, listar, abrir conversa, responder.
- Comprador: repetir os mesmos quatro passos.
- Administrador com `view_support_tickets`: listar e abrir, sem conseguir resolver se não tiver `resolve_support_tickets`.
- Administrador com `reply_support_tickets`: responder.
- Administrador com `resolve_support_tickets`: resolver.
- Utilizador A não consegue abrir ticket do utilizador B.
- Ticket `resolvido` ou `fechado` não apresenta formulário de resposta.
