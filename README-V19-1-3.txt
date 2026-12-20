AGROLINK MOÇAMBIQUE — V19.1.3
Autosave Global e avaliação bilateral nas cotações

ALTERAÇÕES FRONTEND
1. Mantém o autosave específico do formulário de novo produto.
2. Acrescenta autosave automático aos restantes formulários não sensíveis, incluindo registo (apenas campos não sensíveis), perfil, edição de produto, cotação, assistência, avaliação e configurações administrativas.
3. Os rascunhos ficam separados por utilizador autenticado; o registo inicial usa uma chave temporária local de visitante.
4. Não guarda palavras-passe, e-mails, telefones, referências de transacção, comprovativos, BI, ficheiros, campos ocultos, dados de pagamento ou aceitação dos Termos.
5. Mostra o estado de gravação e recuperação do rascunho.
6. Os rascunhos ficam no navegador/dispositivo utilizado; não sincronizam entre dispositivos.
7. O botão “Ver detalhes da cotação” abre uma página própria com os dados da operação e a secção de avaliação.
8. As listas de actividade do agricultor incluem cotações concluídas, para que a avaliação não desapareça depois da conclusão.
9. “Meus produtos” do comprador e notificações com quotation_id abrem directamente os detalhes da cotação.
10. A avaliação continua a exigir cotação concluída, uma avaliação por participante e publicação simultânea.
11. Depois da primeira avaliação, o outro participante recebe uma notificação na plataforma para abrir os detalhes e avaliar.
12. Quando a segunda avaliação é submetida, o outro participante recebe uma notificação de publicação das duas avaliações.

FORMULÁRIOS EXCLUÍDOS DO AUTOSAVE
- Login, recuperação e alteração de palavra-passe.
- Mensalidades, pagamentos de cotações, confirmações e rejeições financeiras, reembolsos e configuração de contas móveis.
- Qualquer campo de senha, e-mail, telefone, referência, comprovativo, BI, ficheiro ou campo oculto.

ALTERAÇÃO SQL PREPARADA (NÃO EXECUTADA)
- Migration: supabase/20261124_v19_1_3_avaliacoes_notificacoes.sql
- Substitui apenas public.submit_review para criar notificações dentro da mesma transacção da avaliação.
- Não cria tabelas nem altera as regras de publicação simultânea.
- Executar primeiro o ficheiro de pré-verificação read-only: supabase/00_PRECHECK_V19_1_3.sql.
- Só aplicar a migration no Supabase de desenvolvimento depois de verificar o resultado da pré-verificação e guardar a função actual.

TESTES TÉCNICOS EXECUTADOS
- node --check js/app.js: sem erros de sintaxe.
- node --check js/quotes.js: sem erros de sintaxe.
- Inspecção estática dos pontos de integração de autosave, detalhe da cotação, avaliações e notificações.

TESTES FUNCIONAIS PENDENTES NO NAVEGADOR E SUPABASE DE DESENVOLVIMENTO
1. Testar autosave/recuperação em registo, perfil, edição de produto, cotação, assistência, avaliação e formulários administrativos.
2. Confirmar que os campos sensíveis não aparecem em localStorage.
3. Comprador e agricultor abrem “Ver detalhes da cotação”.
4. Apenas cotações concluídas mostram o formulário de avaliação.
5. Primeira avaliação cria notificação para a outra parte.
6. O outro participante abre a cotação a partir da notificação e submete a sua avaliação.
7. As duas avaliações são publicadas simultaneamente.
8. A mesma conta não consegue avaliar duas vezes a mesma cotação.
9. Confirmar que uma cotação de outro utilizador não pode ser aberta por URL/ID sem autorização (RLS).

IMPORTANTE
- Nenhuma migração foi executada.
- Testar exclusivamente no ambiente de desenvolvimento.
- Preservar V19.1.2 como versão anterior.
