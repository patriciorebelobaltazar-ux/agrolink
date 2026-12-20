# Auditoria e plano: «Documento único de actualização» (equipa, CRM, cotações mediadas, comissões, crédito)

Trabalho exclusivamente no projecto de desenvolvimento (`neukdxoiundrekaorheh`). Nada foi, nem será, executado no projecto de produção `Agrolink moz.dv`. Não tenho acesso a nenhum dos dois: as migrações são ficheiros que você executa.

## 1. O que existe (migrações 0100 a 0900, frontend v2)
Perfis agricultor / comprador / administrador (um só admin, por regra da base); produtos com moderação e fotos; catálogo público; directório com contacto opcional; cotações directas comprador-agricultor (fase B); avaliações bilaterais com publicação simultânea; termos por versão; mensalidades com pagamentos M-Pesa / e-Mola e confirmação manual (fase C); notificações; auditoria; RLS e funções seguras.

## 2. Conflitos com o documento novo (a resolver antes de implementar)
1. **Fluxo de cotações.** Hoje o pedido do comprador chega logo ao agricultor, que responde directamente. O documento exige passagem pelo administrador em cada passo (análise inicial, contrapropostas, acordo final). Isto obriga a: novos estados, mudar as políticas RLS (o agricultor não pode ver cotações por autorizar), substituir `create_quotation` / `respond_quotation`, nova tabela de versões da negociação, e rever o trigger de transições. As avaliações dependem do estado «concluída».
2. **Validação de quantidade.** `create_quotation` ainda não impede pedir mais do que a quantidade disponível (falha da fase B; corrijo na fase da cotação).
3. **Novos papéis.** A base só conhece 3 papéis. Faltam `gestor_agricultores` e `gestor_compradores` (e nenhum «gestor comercial»). A regra de um só administrador mantém-se.
4. **Criar contas de gestores.** O frontend não pode criar utilizadores no Supabase Auth (exigiria a chave `service_role`, proibida no frontend). Proposta segura: o administrador regista um **convite** (e-mail + papel); a pessoa cria conta e, depois de confirmar o e-mail, o servidor atribui o papel do convite. O gestor nunca escolhe nem eleva o próprio papel.
5. **Dois fluxos de pagamento distintos.** Mensalidade (feito, tabela `payments`) e pagamento da cotação (a criar, tabela própria, com «Anulado»). Não se misturam.
6. **Mensalidade: ciclo.** Implementei à letra: 30 dias a partir da confirmação. Se alguém renovar antes do fim, os dias que restavam perdem-se. Alternativa: somar os 30 dias ao fim actual.
7. **Prémios, transporte/logística, contas «por validar»** vinham do documento anterior e este não os menciona. Mantêm-se no plano ou saem? As «contas por validar» são necessárias para a comissão de 150 MT (exige conta aprovada).
8. **Duplicados.** A comissão pede cliente «não duplicado»: definirei como telefone normalizado único por tipo de cliente.

## 3. Estruturas novas
Equipa: convites, atribuição de clientes (com histórico de datas). CRM: fichas, histórico de contactos, pipeline por tipo (estado comercial separado do estado de aprovação), agenda de reuniões e demonstrações, follow-ups. Cotações: versões de negociação, decisões do administrador, pagamentos de cotação. Comissões: comissão por registo (150 MT, única por cliente) e comissão mensal (40%, única por pagamento, exige follow-up válido). Crédito: requisições, disponibilizações, despesas, prestações de contas. Transversais: notificações por evento, auditoria, relatórios (PDF e Excel).

## 4. Fases e migrações previstas
| Fase | Conteúdo | Migração |
|---|---|---|
| C | Mensalidades e pagamentos | 0900 (**feita**) |
| D | Equipa, convites, papéis, atribuição de clientes, aprovação de contas | 1000 |
| E | Cotações mediadas pelo administrador, versões, pagamentos de cotação, «concluída» | 1100 |
| F | CRM, pipelines, agenda, follow-ups | 1200 |
| G | Comissões (150 MT e 40%) | 1300 |
| H | Crédito para deslocações e prestação de contas | 1400 |
| I | Notificações completas, relatórios PDF/Excel, painéis por perfil | 1500 |
| J | Testes integrados e relatório | |
Cada fase entrega: SQL, ficheiros completos, testes SQL e testes do frontend, e o que ficou por validar.

## 5. Decisões de que preciso
1. Convites para criar gestores (ponto 4). Concorda?
2. Substituir o fluxo directo da fase B pelo fluxo mediado pelo administrador (ponto 1). As cotações de teste actuais ficam arquivadas.
3. O que passa a cotação a «concluída» (e liberta as avaliações)? Proposta: pagamento da cotação confirmado + entrega confirmada pelo administrador.
4. Prémios e transporte/logística: manter depois da fase I ou retirar?
5. Mês de referência do follow-up para a comissão de 40%: o mês em que a mensalidade foi confirmada. Concorda?
6. Renovação antecipada da mensalidade: manter à letra ou somar ao fim actual?

## 6. Testes do documento (47) por fase
Cotações 1 a 13: fase E. Equipa e CRM 14 a 20: fases D e F. Comissões 21 a 26: fase G. Crédito 27 a 39: fase H. Gerais 40 a 47: fase J (permissões, RPC directo, RLS, responsividade, notificações, relatórios, persistência, integração). Os testes SQL só serão dados como «passados» depois de os correr num projecto real; até lá estão marcados como não executados.
