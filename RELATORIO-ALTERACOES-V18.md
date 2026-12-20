# AgroLink Moçambique — V18 (acabamento visual)

Base: V17 — Gestão de Administradores.

## Alterações
- Removido o bloco de canais digitais da área superior do ecrã de autenticação.
- Mantidos Facebook e YouTube no rodapé.
- Rodapé reorganizado em colunas: identidade AgroLink, informação legal, comunidade e parceria tecnológica Vortex Digital.
- Botão “Sair da conta” passou a usar vermelho suave, com contraste e estados hover próprios.
- Refinados tipografia, cabeçalho, navegação, cartões, formulários, tabelas, botões, espaçamentos e comportamento responsivo.
- Mantidos os ficheiros de lógica, integração Supabase, permissões e gestão de administradores da V17, sem alterações de backend ou migrações.

## Verificações efectuadas
- `node --check` em `js/app.js`, `js/pages.js` e `js/quotes.js`.
- Análise estrutural de `index.html`.
- Verificação da remoção do bloco superior e presença dos canais no rodapé.

## Nota
Esta versão é uma actualização de interface. Não executa testes de autenticação ou operações reais contra o Supabase.
