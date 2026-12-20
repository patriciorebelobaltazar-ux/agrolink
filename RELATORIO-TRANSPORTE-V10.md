# AgroLink Moçambique — V11 Correcção de Transporte e Logística

## Escopo

- Transporte opcional na criação da cotação, recolhido por defeito.
- O comprador pode abrir a secção, escolher uma viatura, indicar a distância e pedir uma simulação.
- A simulação é obtida por RPC `simulate_transport`; alterar viatura ou distância invalida imediatamente a simulação e qualquer transporte previamente seleccionado.
- Uma simulação desactualizada não pode ser incluída na cotação.
- Ao submeter, o frontend envia apenas `p_transport_tariff` e `p_distance_km` para `create_quotation`; o servidor volta a calcular e grava os valores definitivos.
- Na página de pagamento, o resumo apresenta viatura, distância, tarifa por km, custo estimado e indicação de aplicação do preço mínimo, quando houver transporte.
- Sem transporte, a cotação prossegue sem custo logístico.
- Se o tarifário falhar ao carregar, o frontend apresenta um erro explícito; se o tratamento fiscal ainda não estiver configurado ou não houver viaturas activas, apresenta a causa em vez de ocultar silenciosamente a funcionalidade.

## Tarifas de referência preservadas

- Carrinha: 35 MT/km, mínimo 500 MT.
- Camião pequeno: 45 MT/km, mínimo 1.000 MT.
- Camião médio: 55 MT/km, mínimo 1.500 MT.
- Camião grande: 70 MT/km, mínimo 2.500 MT.

## Segurança e cálculo

- O valor final continua a ser calculado no servidor por `create_quotation`; o valor mostrado antes da submissão é apenas uma pré-visualização.
- A taxa de IVA do transporte mantém-se na configuração existente (`nao_aplica`); não foi alterada qualquer configuração fiscal.
- Não foram alteradas mensalidades, regras de pagamento, avaliações, aprovações, reembolsos ou dados do projecto real.
- Nenhuma chave `service_role`, `sb_secret` ou credencial foi adicionada ao frontend.

## Verificações locais

- `node --check` executado em todos os ficheiros JavaScript do pacote.
- ZIP testado para integridade (`unzip -t`).
- Melhorada a mensagem de indisponibilidade para distinguir configuração fiscal em falta de ausência de viaturas activas.
- Não foi executado qualquer SQL nem realizado teste em runtime contra o Supabase nesta entrega.

## Próximo teste

Testar no projecto de desenvolvimento `Agrolink moz` (`neukdxoiundrekaorheh`) com conta de comprador activa:
1. Criar cotação sem abrir a secção de transporte e confirmar custo logístico zero.
2. Criar cotação com cada tipo de viatura e distância de teste.
3. Alterar viatura/distância após simular e confirmar que a simulação anterior é invalidada.
4. Confirmar que a página de pagamento apresenta os detalhes e o total calculado pelo servidor.

Não executar testes no projecto `Agrolink moz.dv` com dados reais.
