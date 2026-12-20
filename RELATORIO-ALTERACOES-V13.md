# AgroLink Moçambique — alterações sobre a base v12

## Alterações incluídas
- Catálogo: cartões mais compactos e horizontais, imagem com moldura fina e `object-fit: contain` para mostrar a fotografia inteira sem corte.
- Pagamento de cotação: total apresentado em campo somente de leitura; o JavaScript envia o total associado ao formulário, não um valor editável.
- Backend: migração SQL exige que o montante recebido na RPC seja exactamente igual ao total armazenado pelo servidor na cotação e grava esse total.

## Migração necessária
Executar `supabase/20261117_fixar_valor_pagamento_cotacao.sql` apenas no projecto de desenvolvimento `Agrolink moz` (`neukdxoiundrekaorheh`), depois de confirmar que as migrações e correcções de segurança anteriores estão aplicadas. Não executar em `Agrolink moz.dv`.

## Validações locais
- `node --check` em todos os ficheiros JavaScript do frontend.
- Revisão estática da função SQL e do fluxo de submissão.
- Não foi executado SQL no Supabase nem realizado teste de pagamento real.
