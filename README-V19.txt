AGROLINK MOCAMBIQUE — V19 DESENVOLVIMENTO

Estado inicial: cópia de trabalho baseada no pacote V18_Completo_Atualizado.

Objetivo: desenvolver melhorias incrementais sem alterar o projeto real nem perder a versão V18.

Regras de trabalho:
1. Manter V18 intacto como cópia de segurança.
2. Não executar migrações SQL nem alterar dados do Supabase sem autorização explícita.
3. Implementar uma melhoria de cada vez e testar antes de avançar.
4. Preservar o design aprovado e as funcionalidades existentes.
5. Registar cada alteração neste ficheiro.

Melhorias planeadas (ainda não implementadas nesta cópia inicial):
- Rever e implementar salvamento automático seguro de rascunhos.
- Rever gestão de sessão e eventual aviso/expiração por inatividade.
- Continuar correção da criação de administradores secundários.
- Auditar permissões, pagamentos, cotações e experiência móvel.

Primeira verificação: integridade do ZIP V18 confirmada. A validação funcional no navegador e no Supabase ainda está pendente.
