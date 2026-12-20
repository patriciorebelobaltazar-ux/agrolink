# AgroLink Moçambique — Frontend V8

A V8 parte do pacote V7 `agrolink-frontend-v7-mensalidade-atualizado.zip`.
Mantém a estrutura HTML/CSS/JavaScript puro e a ligação ao projecto Supabase de desenvolvimento `neukdxoiundrekaorheh` (`Agrolink moz`).

## O que foi actualizado

1. **Reembolsos:** motivo da rejeição do agricultor passa a ser obrigatório (3–500 caracteres); o comprador vê o motivo e o estado do reembolso; o painel administrativo mostra motivo, comprador, produto, agricultor, valor e estado; comprovativos têm validação de tipo e limite de 5 MB.
2. **Reembolso manual excepcional:** em Pagamentos de cotações, o administrador pode criar um pedido manual para pagamento confirmado que não pertença a cotação concluída. O servidor continua a validar `manage_refunds`, o pagamento confirmado, o motivo e a inexistência de reembolso anterior.
3. **Pagamentos de cotações:** o painel passa a mostrar o nome do produto e do agricultor, além do comprador e dos dados do pagamento.
4. **B.I.:** dois carregamentos obrigatórios separados — frente e verso — no bucket privado `private-documents`. A administração pode abrir os dois documentos por ligações assinadas com validade de 60 segundos. Documentos antigos continuam identificáveis como legado.
5. **Contactos:** o frontend deixa de apresentar telefones pessoais no catálogo, diretório e perfil público. A V8 passa a consultar `public_directory_safe`.
6. **Produtos:** maior largura mínima dos cartões, fotografias mais altas e tipografia mais legível.
7. **Preservado:** avaliações bilaterais, mensalidades, quantidades/unidades, fluxo de cotações, pagamento prévio, simulação de transporte, IVA oculto ao comprador/agricultor, e navegação existente.

## Passo obrigatório antes de abrir a V8

No SQL Editor do projecto **Agrolink moz** (`neukdxoiundrekaorheh`), executar uma vez o ficheiro:

`supabase/20261115_v8_privacidade_categoria_fruta.sql`

Este patch cria a vista `public_directory_safe`, revoga o acesso directo à vista antiga que incluía `contact_phone` e adiciona a categoria `Fruta` apenas se ainda não existir.

**Não executar no projecto `Agrolink moz.dv` nem em qualquer projecto com dados reais.**

O patch não altera as funções de reembolso nem as mensalidades. A V8 pressupõe que as funções e políticas de reembolso já verificadas no projecto de desenvolvimento continuam aplicadas, incluindo `reason`, `can_manage_refunds`, `admin_create_refund` e a política `quotation_refunds_select_authorized`.

## Abrir a plataforma localmente

1. Extrair o ZIP.
2. Abrir a pasta `agrolink-frontend-v2` no terminal.
3. Executar:

```bat
python -m http.server 8000
```

4. Abrir `http://localhost:8000`.

A configuração Supabase continua em `js/app.js`. A V8 usa apenas a URL e a chave publishable; nunca inserir `service_role` ou `sb_secret` no frontend.

## Testes recomendados na plataforma

1. Entrar como comprador e agricultor em sessões separadas.
2. Criar uma cotação de teste com produto e quantidade de teste.
3. Submeter o pagamento de teste e confirmar pela conta de administrador de teste, usando apenas uma referência de teste autorizada.
4. Entrar como agricultor e rejeitar a cotação com motivo de 3–500 caracteres.
5. Entrar como comprador e confirmar a notificação, motivo e estado do reembolso.
6. Entrar como administrador com `manage_refunds`, iniciar o processamento e registar a transferência apenas se ela tiver sido realmente efectuada. Para testar sem movimentar dinheiro, parar antes de marcar como reembolsado.
7. Verificar que a cotação concluída antiga de 609 MT não foi alterada.
8. Confirmar que no painel de utilizadores aparecem os dois documentos do B.I. quando forem enviados.

Não usar pagamentos reais nem registos de produção para simular reembolsos.

## Limitações ainda não implementadas nesta entrega

- O encerramento automático da sessão após 30 minutos de inactividade e o autosave dos rascunhos continuam pendentes de implementação e teste próprios.
- O patch de privacidade remove o acesso REST directo à vista antiga e a V8 deixa de consultar telefones públicos; os números de telefone continuam visíveis em ecrãs administrativos que precisam deles para operações autorizadas.
- O teste de interface deve ser feito na plataforma com contas de comprador, agricultor e administrador. `node --check` valida sintaxe JavaScript, não substitui o teste real no Supabase.


## Actualização V11 — Transporte e logística

A secção de transporte na criação da cotação mostra agora uma explicação explícita quando a configuração fiscal do transporte ainda não foi definida ou quando não existem viaturas activas. Erros ao carregar o tarifário também são apresentados claramente.
