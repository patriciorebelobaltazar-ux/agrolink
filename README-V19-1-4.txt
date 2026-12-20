AGROLINK MOÇAMBIQUE — V19.1.4 (PREPARAÇÃO TÉCNICA)

Base: V19.1.3 recebida em 24/11/2026.

Inclui a nota técnica NOTA-TECNICA-V19-1-4-PREPARACAO.md com a auditoria do estado actual de:
- autenticação Google (ainda não implementada; exige RPC segura para preservar papel e aceitação dos Termos);
- avaliações bilaterais (apenas após cotação concluída);
- autosave (parcial; rascunhos locais e exclusão de dados sensíveis).

IMPORTANTE:
- Não executar novas migrações automaticamente.
- Executar apenas o precheck indicado e enviar os resultados para análise antes de qualquer alteração SQL.
- Não inserir Client Secret Google no frontend.
- Esta preparação não altera o fluxo de login, registo, pagamentos ou permissões.
