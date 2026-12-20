# AgroLink Moçambique: frontend v2 (Supabase)

Esta versão estende o seu `app.js` da fase 1 (guardado em `backup-fase1/`). A ligação ao seu projecto Supabase não mudou.

## Passo 1: executar a migração 0600 (obrigatório, antes de abrir o site)
1. Supabase > SQL Editor > New query.
2. Abra `supabase/20261026000600_melhorias_publicas.sql`, copie TUDO, cole no editor (sem texto selecionado) e carregue em Run.
3. Deve aparecer "Success". Pode correr outra vez sem problema.
4. Confirmar: nova query com `select count(*) from public.public_catalog;` (deve devolver um número, mesmo que 0).
Sem este passo o site mostra erros (faltam colunas e vistas novas).

## Passo 2: configurar a autenticação (para criar conta e recuperar palavra-passe)
Authentication > URL Configuration:
- Site URL: `http://localhost:8000` (em desenvolvimento) e, mais tarde, o endereço real do site.
- Redirect URLs: acrescente o mesmo endereço.
Authentication > Providers > Email: decida se exige confirmação por e-mail (recomendado em produção).

## Passo 3: abrir o site
Na pasta `agrolink-frontend-v2`: `python -m http.server 8000` e abra `http://localhost:8000`. Não abra o HTML com duplo clique.

## Passo 4: preencher os dados da empresa
Edite `js/config.js` (e-mail, telefone, WhatsApp, morada, horário). Campos vazios não aparecem; não foram inventados dados.

## Estrutura
- `index.html` estrutura | `css/styles.css` estilos | `img/` logótipo
- `js/config.js` dados do site | `js/ui.js` splash, estrelas, galeria, imagens | `js/pages.js` termos, privacidade, direitos de autor, contactos | `js/app.js` lógica e Supabase

## O que ainda falta
Cotações e mensagens no frontend, formulário para submeter avaliações (a base de dados já suporta), pagamentos. Os textos legais são um modelo e devem ser revistos por um advogado.


## Actualização: avaliações bilaterais (migração 0700)
Ordem: (1) `supabase/00-DIAGNOSTICO-ANTES-DE-MIGRAR.sql` (só leitura, para ver o estado real) e (2) `supabase/20261026000700_avaliacoes_bilaterais.sql`, no SQL Editor, com nada selecionado, depois Run. Pode correr mais de uma vez. Requer a 0600 já aplicada.
Como funciona: cada parte avalia uma vez uma cotação concluída (1 a 5 estrelas + comentário opcional). As avaliações ficam privadas; quando as duas existem, são publicadas no mesmo instante. Se uma parte não avaliar, a outra nunca é publicada. As médias contam só avaliações publicadas.
Frontend: separador **Cotações** (comprador e agricultor) com o formulário de avaliação; **Ver perfil** nos cartões; **Avaliações** para o administrador ocultar comentários. "Sair da conta" passou para o fim de **Minha conta**, com confirmação.
Nota: a criação de cotações e a passagem a "concluída" ainda não existem no frontend (fase seguinte). Para testar agora, é preciso uma cotação concluída criada no SQL Editor.


## Fase B (migração 0800)
Ordem no SQL Editor (nada selecionado, Run): `20261026000800_fase_b_cotacoes_e_termos.sql`. Requer 0100 a 0700. Pode repetir-se.
O que traz: Termos de Uso por versão (a aceitação fica guardada uma vez por versão; o registo já a grava), funções seguras `create_quotation` e `respond_quotation`, e a regra de um só administrador (se já houver dois, avisa e não a cria).
No site: menus «Produtos disponíveis», «Meus produtos», «Campo dos agricultores e compradores» e «Minha conta» (Perfil, Actividade e operações, Notificações, Mensalidade e pagamentos, Segurança e privacidade, e Sair da conta no fim, com confirmação). Botão «Solicitar cotação» em cada produto (abre o formulário já preenchido). Agricultor: «Carregar produtos» e «Ver produtos carregados» (com editar e motivo de rejeição). Em «Actividade e operações» respondem-se pedidos, aceita-se, negoceia-se, conclui-se e avalia-se.
Para testar o fluxo completo: comprador pede cotação > agricultor responde > comprador aceita > qualquer um conclui > ambos avaliam.
Os termos mudam para versão 1.0; contas já existentes verão uma janela a pedir aceitação uma única vez.
Ainda por fazer (fases C a G): submissão de pagamentos M-Pesa/e-Mola com comprovativo e 30 dias, contas por validar, prémios, parceiros de transporte (por isso estes menus ainda não aparecem), dashboard e relatórios.


## Fase C (migração 0900): mensalidades e pagamentos M-Pesa / e-Mola
Ordem no SQL Editor (nada selecionado, Run): `supabase/20261026000900_fase_c_pagamentos.sql`. Requer 0100 a 0800. Pode repetir-se. Cria o armazenamento privado `payment-proofs` sozinha.
Depois de a correr, entre como **administrador**, abra **Pagamentos** e preencha: números oficiais M-Pesa e e-Mola (e marque «Disponível») e, se quiser, os valores (200 / 300 MT). Enquanto não houver número activo, os utilizadores não conseguem submeter pagamento.
Fluxo: utilizador paga fora da plataforma > submete referência, telefone, valor, data e comprovativo (Minha conta > Mensalidade e pagamentos) > administrador inicia verificação, confirma (com o valor recebido) ou rejeita (com motivo) > confirmado: mensalidade activa 30 dias a partir da confirmação.
Regras no servidor: uma só submissão em análise por utilizador; referência duplicada recusada (rejeitar liberta a referência); valor esperado fixado pelo servidor; ninguém confirma o próprio pagamento; comprovativos só do dono e do administrador; histórico financeiro não se apaga; tudo na auditoria.
A tabela antiga `subscriptions` fica só como histórico (as funções antigas deixaram de ser executáveis).
Não há integração automática com M-Pesa/e-Mola.


## Cotações com pagamento prévio, reembolsos e transporte (migrações 0950 e 1100)
Este fluxo substitui o da fase B (pedido directo ao agricultor, negociação) e o fluxo mediado do documento anterior.
**Ordem no SQL Editor (uma de cada vez, nada selecionado, Run):** 0100 a 0900 (já feitas) > `20261026000950_fase_c_renovacao_acumulada.sql` > `20261026001100_cotacoes_pagamento_reembolso_transporte.sql`.
**NÃO execute ainda** as migrações 1000 e 1010 (fase D, equipa e contas «por validar'): o site ainda não as suporta e passariam a recusar o login de contas novas. Ficam na pasta do pacote Supabase só para a próxima entrega.
O site passa a carregar `js/quotes.js` antes de `js/app.js` (já no `index.html`).

**Configuração (como administrador), antes de testar:**
1. Pagamentos (mensalidades) > Números oficiais M-Pesa / e-Mola, com «Disponível» marcado. Os mesmos números servem para os pagamentos de cotações. Sem número activo ninguém consegue pagar.
2. Tarifários > Configuração fiscal: confirme a taxa de IVA e defina o **IVA sobre o transporte** (aplica-se / não se aplica). Enquanto estiver «por definir», os compradores não conseguem incluir transporte. Confirme com um contabilista; o sistema não assume nenhum tratamento.
3. Tarifários: reveja os valores de referência (carrinha 35 MT/km, mínimo 500; camião pequeno 45/1000; médio 55/1500; grande 70/2500), que não são preços oficiais de transportadoras.
Os buckets privados `quotation-proofs` e `refund-proofs` são criados pela migração.

**Fluxo:** comprador escolhe o produto > Solicitar cotação (quantidade, entrega, «Logística e Transporte» opcional) > vê só o **total a pagar** > página de pagamento > submete referência e (opcional) comprovativo > administrador confirma em «Pagamentos de cotações» > agricultor passa a ver a cotação e recebe notificação > aprova ou rejeita > se rejeitar, nasce um pedido de reembolso integral em «Reembolsos», que o administrador regista depois de fazer a transferência.
**O IVA nunca aparece** a compradores nem a agricultores: só o total. O servidor guarda a taxa e a base num registo só visível ao administrador (auditoria). O preço vem sempre da base de dados; o frontend nunca envia preço nem total.
**Transporte:** custo estimado = o maior entre distância x preço por km e o preço mínimo (sem multiplicar por 2). A distância é uma **estimativa indicada pelo comprador** (não há medição automática). A simulação confirmada fica guardada na cotação e não muda se os tarifários mudarem.
Cotações antigas (do fluxo anterior) continuam visíveis ao agricultor como estavam. A função de negociação `respond_quotation` deixou de ser executável. As mensalidades e as funções `admin_register_payment` / `admin_void_payment` não foram tocadas.
Menu do administrador: «Pagamentos» passou a chamar-se «Mensalidades»; novos: «Pagamentos de cotações», «Reembolsos», «Tarifários».
