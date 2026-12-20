# Relatório técnico — V8

## Verificações locais realizadas

- `node --check js/app.js` — passou.
- `node --check js/quotes.js` — passou.
- Ordem de carregamento preservada: `js/quotes.js` antes de `js/app.js`.
- Não foram introduzidas chaves `service_role` ou `sb_secret`.
- Avaliações bilaterais e lógica de mensalidades foram preservadas no código-base V7.

## Não verificado neste ambiente

- Execução do patch SQL V8 no Supabase.
- Upload e leitura de frente/verso do B.I. com as políticas Storage reais.
- Consulta da vista `public_directory_safe` no Supabase.
- Fluxo real de cotação paga → rejeição do agricultor → pedido de reembolso → processamento administrativo.
- Testes de responsividade em dispositivos reais.

A entrega está preparada para teste controlado no projecto de desenvolvimento, não certificada para produção.
