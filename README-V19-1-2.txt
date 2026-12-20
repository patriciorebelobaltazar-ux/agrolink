AGROLINK MOÇAMBIQUE — V19.1.2
Melhoria: gravação automática de rascunhos no formulário de carregamento de produtos.

BASE
- Pacote V19.1.1 — Correcção de Assistência.
- Mantém as funcionalidades e ficheiros SQL da versão de origem.

ALTERAÇÕES
1. Os campos textuais do formulário de novo produto são guardados automaticamente no localStorage do navegador.
2. O rascunho é separado por utilizador autenticado, usando o ID da conta na chave de armazenamento.
3. Ao regressar à página "Meus produtos" e ao formulário "Carregar produtos", os campos são recuperados.
4. O formulário apresenta o estado do rascunho: guardado, recuperado ou sem rascunho.
5. O rascunho é apagado depois de o produto e as respectivas fotografias serem registados com sucesso.
6. Fotografias, BI, palavras-passe, referências de pagamento e comprovativos não são guardados no rascunho.
7. Nenhuma migração SQL foi adicionada ou executada. Não houve alterações à base de dados.

LIMITAÇÕES E PRIVACIDADE
- O rascunho fica guardado apenas no navegador/dispositivo onde foi preenchido; não sincroniza entre dispositivos.
- A limpeza dos dados do navegador pode apagar o rascunho.
- Os campos guardados são dados comerciais do produto. Em dispositivos partilhados, o utilizador deve terminar a sessão e evitar deixar o dispositivo desbloqueado.

TESTES TÉCNICOS EXECUTADOS
- Verificação sintáctica de js/app.js com Node.js (node --check): sem erros.
- Inspecção dos pontos de integração: renderização da página de produtos, eventos input/change e sucesso do registo.

TESTES FUNCIONAIS PENDENTES NO NAVEGADOR E SUPABASE DE DESENVOLVIMENTO
1. Preencher alguns campos e confirmar a indicação de gravação automática.
2. Sair de "Meus produtos" e voltar; confirmar recuperação.
3. Actualizar a página e confirmar recuperação após novo carregamento e autenticação.
4. Confirmar que outra conta não recebe o rascunho da primeira conta.
5. Registar um produto com sucesso e confirmar que o rascunho é removido.
6. Confirmar que fotografias continuam a ser seleccionadas e carregadas normalmente.

IMPORTANTE
Esta versão deve ser testada no ambiente de desenvolvimento. Não executar migrações SQL por causa desta melhoria. Preservar a V19.1.1 como cópia de segurança.
