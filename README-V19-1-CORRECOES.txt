AgroLink Moçambique — V19.1 (correcções de assistência e cotações)

Base: V19 Desenvolvimento. Esta versão preserva V19 e inclui: 
1) entrada Assistência para agricultor e comprador;
2) área de tickets na administração, protegida por permissões;
3) criação, conversa e resolução de tickets via funções SQL;
4) aprovação final da cotação pela administração;
5) agricultor deixa de aprovar/rejeitar, vendo apenas vendas confirmadas e notificação;
6) comprador recebe estado confirmado após aprovação administrativa.

IMPORTANTE: A migração SQL 20261120_v19_1_assistencia_aprovacao_admin.sql é proposta para o projecto de desenvolvimento. NÃO executar no projecto real. Rever e testar a migração antes de aplicar.

Atenção: esta versão ainda precisa de validação no Supabase de desenvolvimento, em especial compatibilidade de nomes/colunas das tabelas e funções existentes, e testes de RLS/permissões.
