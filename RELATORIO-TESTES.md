# Relatório de testes

## O que foi executado (simulado, no computador)
O site foi testado em Node com um Supabase simulado (respostas fixas), sem rede e sem base de dados real:
- Fluxo novo de cotações, pagamentos, reembolsos e tarifários: 48 verificações, 0 falhas.
- Mensalidades (fase C): 20 verificações, 0 falhas.
- Páginas públicas, login, termos: 13 verificações, 0 falhas.
Estas verificações confirmam que o frontend chama as funções certas com os argumentos certos, esconde o IVA e o total ao agricultor, e bloqueia entradas inválidas antes do servidor. NÃO provam as regras do servidor.

## O que NÃO foi executado
Nenhuma migração e nenhum teste SQL correu num Supabase real (não há PostgreSQL neste ambiente). Os testes SQL estão escritos, só com verificação estática (delimitadores e parênteses).
Correr, num projecto de DESENVOLVIMENTO e depois das migrações, `psql "<LIGAÇÃO>" -v ON_ERROR_STOP=1 -f supabase/tests/<ficheiro>`:
- `fase_e.test.sql`: cotações com pagamento prévio, agricultor sem acesso antes do pagamento, confirmação e rejeição, aprovação, reembolso, simulação e alteração de tarifários, tentativas indevidas, notificações, mensalidades independentes (cobre os testes 1 a 10 do documento).
- `fase_c.test.sql`, `fase_b.test.sql` (só termos e administrador único), `avaliacoes_bilaterais.test.sql`, `migracao0600.test.sql`, `permissoes.test.sql` (RLS, EXECUTE; assume todas as migrações aplicadas, incluindo a fase D).
Cada teste imprime `OK` ou aborta com `FALHOU`. Os testes não gravam nada (terminam em ROLLBACK).
Teste de interface em telemóvel, tablet e computador: não feito (precisa de ser visto num ecrã real).
