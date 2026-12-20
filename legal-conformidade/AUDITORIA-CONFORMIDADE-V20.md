# AgroLink Moçambique — Auditoria de conformidade V20 (18/12/2026)

Base: projecto V19.1.5. Legenda: ✅ feito no código · ⚠️ feito, mas falta uma decisão/dado seu · ➖ não existia / não se aplica.

> **Importante:** os textos legais são texto-base escrito a partir do funcionamento real da plataforma. Têm de ser revistos por um advogado moçambicano antes de uso comercial. Em Moçambique ainda não está em vigor uma lei geral de protecção de dados (a proposta de lei foi depositada na Assembleia da República, segundo a Primeira-Ministra a 2/12/2026, AIM); estão em vigor as Leis 13/2026 (Segurança Cibernética) e 14/2026 (Crimes Cibernéticos). Os textos seguem princípios internacionais (finalidade, minimização, transparência, direitos dos titulares).

## Antes de publicar (por esta ordem)
1. Fazer backup do Supabase e aplicar, por esta ordem, `supabase/20261218_v20_conformidade_privacidade.sql` e `supabase/20261219_v20_mensalidade_vencida_bloqueio.sql` **no projecto de desenvolvimento**. Testar com agricultor, comprador e administrador.
2. Preencher em `js/config.js`: `legalEntity` (nome legal e NUIT), `email`/`privacyEmail`, e os campos «A confirmar» dos subcontratantes.
3. Resolver todos os `[A CONFIRMAR]` (aparecem a amarelo no site): foro, prazo de reembolso, reembolso após aprovação, prazo para pedidos de direitos de autor, prazo legal de guarda de registos financeiros.
4. Só depois publicar o frontend. (O frontend V20 pede aceitação dos Termos 2.0; a migração define `terms_version = 2.0`. Se publicar o frontend antes da migração, o botão «Aceitar» dá erro.)
5. Agendar `purge_expired_data()` (instrução no fim do SQL) e definir quem responde aos pedidos de dados (prazo 30 dias; aparece em «Pedidos de dados» no menu do administrador).

## Pedido a pedido

| # | Pedido | Estado | O que foi feito / o que encontrei |
|---|---|---|---|
| 1 | Política de privacidade | ✅⚠️ | `pages.js › privacyHtml()`: dados, finalidades, base, quem vê o quê, subcontratantes, IA, prazos, direitos, segurança. Falta preencher entidade legal/NUIT. |
| 2 | Termos de uso | ✅⚠️ | Versão 2.0 (`pages.js › termsHtml()`): mensalidade, sem renovação automática, cancelamento, conteúdo, IA, direitos de autor. Falta foro. |
| 3 | Banner de cookies | ✅ | `js/consent.js`: «Aceitar tudo», «Rejeitar opcionais» e «Personalizar» com o mesmo destaque; ligação «Preferências de cookies» no rodapé para mudar a qualquer momento; escolha guardada com data. |
| 4 | Cadastros nos e-mails de marketing | ✅ | **Só entram quem marcou a caixa opcional** (ver #22). Decisão deliberada: pôr todos os registos na lista sem consentimento contradiria o seu próprio pedido #22. O administrador descarrega a lista em «Pedidos de dados › Descarregar lista de marketing». ⚠️ Falta escolher a ferramenta de envio (ex.: Brevo, Mailchimp) e importar o CSV; cada e-mail deve ter ligação para cancelar. |
| 5 | Prazo para guardar dados | ⚠️ | Tabela na Política (`SITE.retention`) + função SQL `purge_expired_data()` (notificações 12 meses, histórico de pedidos 3 anos). Os prazos são **proposta**; os 10 anos para registos financeiros têm de ser confirmados com o contabilista. Eliminação de contas, ficheiros e comprovativos fica manual (ver Retenção abaixo). |
| 6 | Contraste de cores | ✅ | Medi os pares (WCAG AA, mínimo 4,5:1 texto / 3:1 gráficos). 4 falhas corrigidas: texto verde no tema escuro 2,9→6,9; distintivos 4,3→7+; estrelas vazias 1,6→3,1; separador activo. O resto já cumpria (botões 5,3; cabeçalho 10,9; rodapé ≥7,4). |
| 7 | Contagens regressivas falsas | ➖ | Procurei em todo o código (JS/HTML/CSS): não existe nenhuma. Os avisos «termina em N dias» vêm do servidor e são verdadeiros. |
| 8 | Texto alternativo | ✅ | Fotografias de produto: «Tomate: fotografia 2 de 4». Avatares junto do nome: decorativos (`alt=""`, correcto). Lightbox, logótipo e ligações externas («abre noutra janela») descritos. |
| 9 | Navegação por teclado | ✅ | «Saltar para o conteúdo»; foco visível (3 px); foco vai para o título ao mudar de página; janelas prendem o foco e devolvem-no ao fechar; fotografias abrem com Enter; separadores com setas/Home/End; Esc fecha. |
| 10 | Política de reembolso | ⚠️ | `refundHtml()` descreve as regras que já existem (rejeição = reembolso integral). Decida os `[A CONFIRMAR]` (prazo, mensalidade já iniciada, disputa após aprovação). |
| 11 | Não usar logótipos de clientes sem permissão | ✅ | Só existem logótipos próprios (`img/`). «Moz Control Bussins» aparece só como texto. Regra escrita nos Termos (cláusulas 4 e 7). Peça autorização escrita antes de mostrar qualquer cliente/parceiro. |
| 12 | Licenças de imagem, fonte e código | ⚠️ | Ver `LICENCAS-E-TERCEIROS.md`. Fontes: só do sistema (nada a licenciar). Código: Supabase SDK (MIT) agora com avisos incluídos. Imagens: só o seu logótipo — confirme que é seu (ou do designer, com cessão). |
| 13 | Pedir acesso e exclusão | ✅ | «Minha conta › Segurança e privacidade»: descarregar relatório em PDF, pedir acesso completo, correcção, eliminação, encerrar conta; lista dos pedidos com prazo. Admin trata-os num ecrã novo. |
| 14 | Remover padrões enganosos | ✅ | Revi: nenhuma caixa pré-marcada, sem urgência falsa, sem «confirmshaming», recusar tem o mesmo destaque que aceitar. Corrigido: promessa «grandes mercados» (#17); rascunhos já não restauram caixas de consentimento. |
| 15 | Caixa para aceitar privacidade e termos | ✅ | Já existia e é obrigatória no registo; agora liga também à Política; marketing é caixa à parte. Aceitação fica registada com versão e data (já existia). |
| 16 | Avisar sobre a renovação de dados | ⚠️ | Interpretei como **revisão periódica/prazo de conservação dos dados**: aviso anual na conta + tabela de prazos. Se queria dizer outra coisa (renovação da mensalidade), isso está nos pontos 18–19. Diga-me. |
| 17 | Remover promessas sem prova | ✅ | Removido «Ligamos… aos grandes mercados» (agora «a compradores»). O selo «Verificado» já estava descrito honestamente nos Termos. Revise vós o texto comercial novo que escreverem. |
| 18 | Avisar sobre renovação automática | ✅ | **Não há renovação automática** (cada período só começa com pagamento confirmado). Dito claramente na conta, nos Termos e no reembolso. Se um dia houver débito automático, será preciso consentimento explícito e aviso prévio. |
| 19 | Cancelamento fácil | ✅ | Deixar de renovar = não pagar; «Encerrar a minha conta» num clique, sem penalização, resposta em 30 dias. |
| 20 | Identificar conteúdo gerado por IA | ✅ | Nesta versão **não há nenhum conteúdo de IA**. Criei `aiBadge()` («Gerado por IA») e a cláusula 9 dos Termos. O «botão Assistência com IA» que pediu antes (REQ-023) não existe aqui: quando o criarem, usem `aiBadge()` e chave só no servidor. |
| 21 | Obrigações das licenças open source | ✅ | MIT/0BSD exigem manter o aviso de copyright e a licença: feito em `js/vendor/LICENSES-THIRD-PARTY.txt` e citado em «Direitos de autor». |
| 22 | Consentimento separado de marketing | ✅ | Caixa opcional, desmarcada, separada. Guardada em `consents` (histórico imutável, com data/origem). Retirar: um clique na conta. |
| 23 | Remover selo falso SOC 2 | ➖ | Pesquisei todo o projecto (código, docs, SQL): **não existe nenhum selo SOC 2** (nem ISO). Nada a remover. Não o acrescente: SOC 2 é uma auditoria independente; só a Supabase (fornecedor) a tem, e isso não é certificação sua. |
| 24 | Registo DMCA | ➖ | Não é preciso. O DMCA é lei dos EUA; o registo de «agente designado» no US Copyright Office só serve para ter protecção como prestador de serviços nos EUA. A AgroLink é moçambicana e B2B local. Em vez disso criei o procedimento de pedido de remoção em «Direitos de autor». Se tiver utilizadores/hospedagem nos EUA, consulte um advogado. |
| 25 | Impedir treino de IA com dados dos utilizadores | ✅ | Cláusulas nos Termos/Política; `robots.txt` bloqueia 18 rastreadores de IA; meta `noai`; SQL `has_consent(user,'ai_training')` para exigir consentimento em qualquer funcionalidade futura. ⚠️ `robots.txt` é pedido, não barreira técnica: no contrato com cada fornecedor inclua a proibição (modelo em `SUBOPERADORES-E-CONTRATOS.md`). |
| 26 | Auditar SDKs, analytics e rastreamento | ✅ | Resultado: **sem analytics, sem pixels, sem publicidade**. Terceiros encontrados: (a) Supabase SDK via CDN jsDelivr com versão flutuante «@2» → agora **alojado no site, versão fixa 2.119.0**, CSP sem CDN; (b) Google Maps incorporado → bloqueado até consentimento; (c) ligações Facebook/YouTube só saem se clicar. A chave `sb_publishable` no código é pública por desenho; nunca ponha `service_role`. |
| 27 | Bloquear rastreadores até aceitar | ✅ | O único conteúdo de terceiros com cookies (mapa) fica bloqueado e substituído por botão «Mostrar o mapa». Regra no topo de `consent.js` para qualquer novo rastreador. |
| 28 | Contratos de renovação de dados | ⚠️ | Interpretei como **contratos de tratamento de dados (DPA) com prazo e renovação** com cada subcontratante. Modelo pronto em `SUBOPERADORES-E-CONTRATOS.md`. Tem de ser assinado/aceite por si; não consigo fazê-lo por si. |
| 29 | Publicar lista de subcontratantes | ⚠️ | Página «Subcontratantes» no rodapé + `SITE.subprocessors`. Faltam: região do projecto Supabase e fornecedor de alojamento (marcados a amarelo). |

## Retenção: o que é automático e o que é manual
- **Automático (SQL):** notificações > 12 meses; pedidos de dados resolvidos > 3 anos.
- **Manual (decisão humana):** contas encerradas há > 12 meses; contas inactivas > 24 meses (avisar por e-mail antes); documentos de identificação > 6 meses após verificação (apagar também no Storage, `identity-docs` ou o bucket que usam); comprovativos/pagamentos só após o prazo legal. Posso criar esse processo numa fase seguinte, mas toca em Storage e contas, por isso pedi que decidam primeiro os prazos.

## Limitações honestas
- Não testei contra a sua base de dados real nem em navegador: validei sintaxe (`node --check`), medi contrastes por cálculo e revi o código. Teste o fluxo: registo (com/sem marketing), recusar/aceitar cookies, mapa, pedido de dados, ecrã de administrador, teclado (Tab/Shift+Tab/Esc), leitor de ecrã.
- O ecrã de «Pedidos de dados» usa a função de administrador genérica (`assert_admin`): qualquer administrador vê-os. Limite por permissão se necessário.
- A recusa/conclusão de pedidos não inclui nota de texto na interface (campo existe na base de dados).

## Alteração de 19/12/2026: mensalidade vencida e relatórios em PDF
- **Mensalidade vencida = modo de consulta.** Aviso permanente no topo; bloqueados: publicar/editar produtos, criar e pagar cotações, aprovar/rejeitar/cancelar cotações, avaliar. Permitidos: ver informações, relatórios PDF, renovar mensalidade, Assistência, pedidos de privacidade. O bloqueio também é feito no servidor (triggers em `products`, `product_images`, `quotations`, `quotation_payments`, `reviews`; ficheiro `20261219_...sql`), por isso não se contorna pela consola do navegador. Administradores não são afectados. «Por pagar» (nunca pagou) mantém o comportamento anterior.
- **JSON removido.** Em vez dele, separador «Relatórios (PDF)» na conta: actividade, mensalidade e pagamentos, e os meus dados. Gerados no navegador com jsPDF 4.2.1 (MIT, alojado no site; avisos em `js/vendor/LICENSES-THIRD-PARTY.txt`). Nenhum dado sai para terceiros.
