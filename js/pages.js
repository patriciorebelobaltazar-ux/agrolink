/* AgroLink: páginas informativas e legais.
   TEXTO-BASE preparado a partir do funcionamento real da plataforma: deve ser revisto por um advogado moçambicano antes de uso comercial.
   Pontos que dependem de decisão do proprietário estão marcados «[A CONFIRMAR]» (e aparecem a amarelo no site para não passarem despercebidos). */
"use strict";

const TBC = text => `<mark class="tbc">[A CONFIRMAR: ${text}]</mark>`;
const privacyContact = () => {
  const mail = SITE.privacyEmail || SITE.email;
  return mail ? `<a href="mailto:${esc(mail)}">${esc(mail)}</a>` : `os contactos indicados na página «Contactos e localização»`;
};
const monthsLabel = n => `${n} meses`;

function legalHead(title, version) {
  return `<h2>${title}</h2><p class="mu">${version ? `Versão ${version} · ` : ""}Última actualização: ${SITE.updated}</p>`;
}

function termsHtml() {
  const f = SITE.fees;
  return `<div class="legal">${legalHead("Termos de Uso", SITE.termsVersion)}
<h3>1. Quem somos e objecto</h3><p>A ${SITE.name}${SITE.legalEntity ? ` (${esc(SITE.legalEntity)})` : ""} é uma plataforma digital de intermediação comercial B2B que facilita o contacto entre produtores agrícolas (agricultores, cooperativas e fornecedores) e compradores (supermercados, distribuidores, restaurantes, hotéis e empresas). A plataforma não compra, vende, armazena nem transporta produtos e não garante a entrega, a qualidade ou o pagamento de qualquer negócio entre utilizadores.</p>
<h3>2. Contas</h3><p>Pode registar-se como agricultor ou como comprador, com informação verdadeira e actual. É responsável pela confidencialidade da sua palavra-passe e por toda a actividade da sua conta. A administração pode suspender contas que violem estes termos, indicando o motivo.</p>
<h3>3. Anúncios e preços</h3><p>Os preços, em meticais (MT), são indicativos e não constituem proposta vinculativa. Os anúncios estão sujeitos a moderação e podem ser recusados ou removidos.</p>
<h3>4. Cotações e acordos</h3><p>Os acordos são celebrados entre comprador e agricultor. Aceitar uma proposta na plataforma não é garantia automática de entrega ou de pagamento. A ${SITE.name} não declara parcerias, certificações ou aprovações de terceiros sem acordo confirmado e não usa nomes ou logótipos de clientes sem a sua autorização.</p>
<h3>5. IVA e transporte</h3><p>O valor total de uma cotação inclui o IVA à taxa em vigor. O transporte é opcional: o comprador pode indicar que dispõe de transporte próprio. O custo do transporte é calculado segundo o tarifário publicado na plataforma, antes de o comprador confirmar o pedido.</p>
<h3>6. Mensalidade, renovação e cancelamento</h3>
<p><b>Preço:</b> ${f.agricultor} MT por 30 dias para agricultores e ${f.comprador} MT por 30 dias para compradores. Qualquer alteração de valores é comunicada na plataforma com pelo menos 30 dias de antecedência e só se aplica ao período seguinte.</p>
<p><b>Sem renovação automática:</b> a mensalidade <b>não é renovada automaticamente</b> e nunca debitamos a sua conta ou carteira móvel sem o seu pedido. Cada período de 30 dias só se inicia depois de pagar por M-Pesa ou e-Mola (fora da plataforma), submeter a referência e o comprovativo e a administração confirmar o pagamento. Se renovar antes do vencimento, os 30 dias somam-se ao período ainda activo.</p>
<p><b>Avisos:</b> mostramos na sua conta um aviso quando faltarem 7 dias ou menos para o vencimento e quando a mensalidade estiver vencida.</p>
<p><b>Cancelar:</b> pode deixar de renovar quando quiser: basta não pagar o período seguinte. Se preferir encerrar a conta, use «Minha conta › Segurança e privacidade › Encerrar conta» (um clique, sem telefonar nem enviar cartas): o pedido fica registado de imediato e é tratado no prazo máximo de 30 dias. O encerramento não gera nenhuma penalização.</p>
<p><b>Mensalidade vencida:</b> se a mensalidade vencer, a conta passa a <b>modo de consulta</b>: pode rever as suas informações, descarregar relatórios de actividade em PDF, renovar a mensalidade e pedir assistência, mas não pode publicar ou editar produtos, criar ou pagar cotações nem enviar avaliações até renovar. Os dados e os acordos já feitos mantêm-se.</p>
<p><b>Reembolsos:</b> ver a <a href="#" data-legal="refund">Política de Reembolso</a>.</p>
<h3>7. Fotografias e conteúdos dos utilizadores</h3><p>O conteúdo que publica continua a ser seu. Ao carregar fotografias e textos, declara que tem direito a utilizá-los e concede à ${SITE.name} uma licença não exclusiva, gratuita e limitada para os apresentar na plataforma, enquanto a conta e o anúncio estiverem activos. Não é permitido carregar conteúdo ilegal, enganoso ou que viole direitos de terceiros (incluindo logótipos e fotografias de outras pessoas ou empresas sem autorização). <b>Não usamos o seu conteúdo nem os seus dados para treinar modelos de inteligência artificial e não permitimos que terceiros o façam</b> sem o seu consentimento expresso e separado.</p>
<h3>8. Avaliações e selo de verificação</h3><p>As avaliações (de 1 a 5 estrelas, com comentário opcional) só podem ser feitas pelo comprador e pelo agricultor de uma cotação concluída, uma por participante. Ficam privadas e só são publicadas, em simultâneo, quando ambos tiverem avaliado; se um deles não avaliar, a avaliação do outro não é publicada. Os comentários não podem conter ligações, contactos, ofensas ou conteúdo ilegal, e a administração pode ocultá-los. O selo «Verificado» indica apenas que a administração conferiu os documentos de identificação enviados pelo utilizador; não constitui certificação de qualidade, auditoria de segurança nem garantia comercial.</p>
<h3>9. Inteligência artificial</h3><p>Qualquer resposta, texto ou conteúdo gerado por inteligência artificial na plataforma será identificado claramente como «Gerado por IA» e pode conter erros; não substitui aconselhamento profissional. Os seus dados e conteúdos não são usados para treinar modelos (ver cláusula 7).</p>
<h3>10. Condutas proibidas</h3><p>É proibido fornecer dados falsos, publicar anúncios enganosos, assediar outros utilizadores, tentar aceder a dados de terceiros ou prejudicar o funcionamento da plataforma.</p>
<h3>11. Direitos de autor e remoção de conteúdos</h3><p>Se considera que um conteúdo viola os seus direitos, siga o procedimento da página «Direitos de autor».</p>
<h3>12. Responsabilidade</h3><p>A ${SITE.name} actua como intermediária e não é parte nos negócios entre utilizadores. Na medida permitida pela lei, não responde por perdas resultantes de negócios, atrasos, qualidade dos produtos ou incumprimento entre utilizadores. Nada nestes termos exclui responsabilidades que a lei não permita excluir.</p>
<h3>13. Privacidade</h3><p>O tratamento de dados pessoais é descrito na <a href="#" data-legal="privacy">Política de Privacidade</a>.</p>
<h3>14. Alterações e lei aplicável</h3><p>Se alterarmos estes termos de forma relevante, publicamos a nova versão e pedimos-lhe que a aceite de novo antes de continuar. Aplica-se a legislação da República de Moçambique. ${TBC("foro competente / resolução de litígios")}</p></div>`;
}

function privacyHtml() {
  const r = SITE.retention;
  return `<div class="legal">${legalHead("Política de Privacidade", SITE.privacyVersion)}
<p class="mu">Em Moçambique ainda não está em vigor uma lei geral de protecção de dados pessoais. Aplicamos por isso princípios reconhecidos internacionalmente (finalidade, minimização, transparência, segurança e direitos dos titulares) e actualizaremos esta política quando a lei for aprovada.</p>
<h3>1. Responsável pelo tratamento</h3><p>${SITE.legalEntity ? esc(SITE.legalEntity) : TBC("nome legal e NUIT da empresa")} (${SITE.name}). Contacto para privacidade: ${privacyContact()}.</p>
<h3>2. Dados que recolhemos e porquê</h3>
<ul><li><b>Conta e perfil:</b> nome, e-mail, telefone, província, distrito, localidade, tipo de conta, fotografia de perfil. <i>Para criar e gerir a conta e mostrar o seu perfil.</i></li>
<li><b>Anúncios:</b> produtos, preços, descrições e até 4 fotografias. <i>Para os apresentar aos compradores.</i></li>
<li><b>Cotações, mensagens e avaliações.</b> <i>Para executar o serviço que pediu.</i></li>
<li><b>Pagamentos:</b> método, referência, valor, data e comprovativo (não guardamos números de cartão nem códigos PIN; os pagamentos são feitos fora da plataforma). <i>Para confirmar mensalidades e cotações e processar reembolsos.</i></li>
<li><b>Verificação de identidade (opcional):</b> imagem do documento de identificação. <i>Para atribuir o selo «Verificado».</i> Fica em armazenamento privado.</li>
<li><b>Assistência:</b> pedidos e mensagens de suporte. <i>Para o ajudar.</i></li>
<li><b>Dados técnicos de segurança:</b> registos de acesso e de acções administrativas. <i>Para prevenir fraude e abusos.</i></li>
<li><b>Marketing (só se autorizar):</b> o seu e-mail e nome numa lista de comunicações sobre novidades da AgroLink.</li></ul>
<p>Não recolhemos dados de menores de forma intencional, não vendemos dados pessoais e não fazemos decisões automáticas que o afectem sem intervenção humana.</p>
<h3>3. Base de tratamento</h3><p>Execução do serviço que pediu (conta, anúncios, cotações, pagamentos); o seu consentimento (marketing, mapa de terceiros, selo de verificação); cumprimento de obrigações legais (registos contabilísticos); e interesse legítimo na segurança da plataforma e prevenção de fraude.</p>
<h3>4. Consentimento separado para marketing</h3><p>O marketing é <b>sempre opcional e separado</b> dos Termos de Uso e desta Política. A caixa de marketing no registo vem desmarcada. Só entra na lista de e-mails de marketing se a marcar, e pode retirar o consentimento em «Minha conta › Segurança e privacidade» ou em qualquer mensagem. Guardamos a data e a versão do seu consentimento. Mensagens de serviço (confirmação de pagamento, cotações, avisos de vencimento) não são marketing.</p>
<h3>5. Quem vê o quê</h3><p>Visitantes sem conta vêem apenas produtos aprovados, o nome do fornecedor, a localização do produto, as estrelas e o selo. O telefone só é visível a utilizadores com sessão iniciada e <b>apenas se mantiver activa a opção «Mostrar o meu contacto»</b>. As mensagens só são visíveis aos dois participantes. O documento de identificação só pode ser visto por si e pela administração.</p>
<h3>6. Subcontratantes e transferências</h3><p>Usamos prestadores que tratam dados em nosso nome, listados na página <a href="#" data-legal="subprocessors">Subcontratantes</a>. Alguns podem estar fora de Moçambique; exigimos-lhes contratualmente confidencialidade, segurança e que não usem os dados para outros fins, incluindo o treino de modelos de IA.</p>
<h3>7. Cookies e armazenamento</h3><p>Ver a <a href="#" data-legal="cookies">Política de Cookies</a>. Não usamos publicidade nem análise de audiência. Os rastreadores/conteúdos de terceiros opcionais ficam bloqueados até aceitar.</p>
<h3>8. Inteligência artificial</h3><p>Não usamos os seus dados, fotografias, mensagens ou documentos para treinar modelos de IA, nem autorizamos terceiros a fazê-lo. Qualquer funcionalidade de IA futura será identificada como «Gerado por IA» e só tratará os seus dados com informação prévia e, quando necessário, o seu consentimento separado. O ficheiro robots.txt do site bloqueia os rastreadores de treino de IA conhecidos.</p>
<h3>9. Quanto tempo guardamos os dados</h3>
<table class="legal-table"><thead><tr><th>Dados</th><th>Prazo</th></tr></thead><tbody>
<tr><td>Conta activa</td><td>Enquanto a conta existir</td></tr>
<tr><td>Conta encerrada</td><td>${monthsLabel(r.accountAfterClosureMonths)} após o encerramento, depois eliminada ou anonimizada (excepto o que a lei obriga a guardar)</td></tr>
<tr><td>Conta sem actividade</td><td>${monthsLabel(r.inactiveAccountMonths)}; avisamos por e-mail antes de eliminar</td></tr>
<tr><td>Comprovativos e registos de pagamentos e cotações</td><td>${r.financialRecordsYears} anos ${TBC("confirmar prazo legal com o contabilista")}</td></tr>
<tr><td>Documento de identificação</td><td>${monthsLabel(r.identityDocsMonthsAfterVerify)} depois de concluída a verificação (ou antes, se pedir a eliminação)</td></tr>
<tr><td>Pedidos de assistência</td><td>${monthsLabel(r.supportTicketsMonths)}</td></tr>
<tr><td>Notificações</td><td>${monthsLabel(r.notificationsMonths)}</td></tr>
<tr><td>Histórico de pedidos de acesso/eliminação</td><td>${r.dataRequestsYears} anos</td></tr>
<tr><td>Consentimento de marketing</td><td>Até retirar; guardamos o registo da retirada para provar que respeitámos o pedido</td></tr></tbody></table>
<p><b>Renovação e revisão dos dados:</b> uma vez por ano pedimos-lhe que confirme que os seus dados de perfil e contacto continuam correctos (aviso na sua conta) e revemos os prazos acima; os dados que ultrapassam o prazo são eliminados ou anonimizados.</p>
<h3>10. Os seus direitos</h3><p>Pode, a qualquer momento: <b>pedir acesso</b> e descarregar um relatório dos seus dados em PDF; <b>corrigir</b> dados; <b>pedir a eliminação</b> (sujeita às obrigações legais de conservação acima); <b>retirar consentimentos</b>; <b>opor-se</b> a tratamentos e pedir <b>portabilidade</b>. Faça-o em «Minha conta › Segurança e privacidade › Os meus dados» ou por ${privacyContact()}. Respondemos no prazo máximo de 30 dias e informamos se algum dado tiver de ser mantido por obrigação legal. Se não ficar satisfeito, pode recorrer às autoridades moçambicanas competentes e aos tribunais.</p>
<h3>11. Segurança</h3><p>As palavras-passe não são guardadas em texto simples; o acesso aos dados é controlado por permissões na base de dados; os ficheiros sensíveis ficam em armazenamento privado; as acções administrativas ficam registadas. Em caso de violação de dados que o possa prejudicar, informá-lo-emos sem demora injustificada.</p>
<h3>12. Alterações</h3><p>Se mudarmos esta política de forma relevante, avisamos na plataforma antes de a mudança produzir efeitos.</p></div>`;
}

function refundHtml() {
  return `<div class="legal">${legalHead("Política de Reembolso", "1.0")}
<h3>1. Pagamentos de cotações (comprador)</h3>
<p>O comprador paga a cotação antes de o agricultor decidir. A administração confirma o pagamento e só então o agricultor aprova ou rejeita.</p>
<ul><li><b>Se o agricultor rejeitar</b> a cotação, o comprador recebe o <b>reembolso integral</b> (incluindo IVA e transporte já pagos).</li>
<li><b>Se a cotação for cancelada antes de aprovada</b> pelo agricultor: reembolso integral.</li>
<li><b>Se a cotação já foi aprovada:</b> aplicam-se as condições acordadas entre comprador e agricultor; a plataforma ajuda a mediar mas não garante a entrega. ${TBC("regras de reembolso/disputa após aprovação")}</li></ul>
<p>O reembolso é feito pelo mesmo método (M-Pesa ou e-Mola) usado no pagamento e o comprador pode consultar o estado em «Reembolsos». Prazo para efectuar o reembolso: ${TBC("prazo em dias úteis, p. ex. 5 dias úteis")}.</p>
<h3>2. Mensalidade (agricultores e compradores)</h3>
<ul><li>A mensalidade <b>não renova automaticamente</b>; só paga quando decide.</li>
<li>Se pagou por engano um valor superior ao devido, ou pagou duas vezes o mesmo período, devolvemos o excesso.</li>
<li>Se a administração rejeitar o comprovativo, nenhum período é activado e o valor é devolvido ou pode corrigir o comprovativo.</li>
<li>Mensalidade de um período já iniciado: ${TBC("decidir se há reembolso proporcional ao encerrar a conta; sugestão: sem reembolso do período já iniciado, salvo falha da plataforma")}.</li></ul>
<h3>3. Como pedir</h3><p>Abra um pedido em «Assistência» com a referência do pagamento. Respondemos no prazo máximo de 5 dias úteis. Estas regras não afectam direitos que a lei lhe reconheça.</p></div>`;
}

function cookiesHtml() {
  return `<div class="legal">${legalHead("Política de Cookies e armazenamento", SITE.privacyVersion)}
<p>Esta página explica o que fica guardado no seu aparelho e o que carrega de terceiros.</p>
<table class="legal-table"><thead><tr><th>O quê</th><th>Para quê</th><th>Precisa de consentimento?</th></tr></thead><tbody>
<tr><td>Sessão de autenticação (armazenamento local do navegador)</td><td>Manter a sessão iniciada e segura</td><td>Não (essencial)</td></tr>
<tr><td>Rascunhos de formulários e produtos (prefixo «agrolink:»)</td><td>Não perder o que escreveu; são apagados quando envia o formulário ou termina sessão</td><td>Não (pedido por si)</td></tr>
<tr><td>A sua escolha de cookies</td><td>Lembrar esta decisão</td><td>Não (essencial)</td></tr>
<tr><td>Mapa Google Maps</td><td>Mostrar o mapa na página de contactos</td><td><b>Sim</b>: bloqueado até aceitar</td></tr>
<tr><td>Publicidade, análise de audiência, pixels</td><td>Não usamos</td><td>—</td></tr></tbody></table>
<p>As ligações para Facebook e YouTube são ligações normais: só saem do nosso site se clicar nelas. Pode mudar a sua escolha a qualquer momento em «Preferências de cookies» no fim da página.</p></div>`;
}

function subprocessorsHtml() {
  const rows = SITE.subprocessors.map(s => `<tr><td><b>${esc(s.name)}</b>${s.optional ? "<br><span class=\"mu\">(opcional)</span>" : ""}</td><td>${esc(s.purpose)}</td><td>${esc(s.data)}</td><td>${/confirmar/i.test(s.location) ? `<mark class="tbc">${esc(s.location)}</mark>` : esc(s.location)}</td></tr>`).join("");
  return `<div class="legal">${legalHead("Subcontratantes (suboperadores)")}
<p>Estas são as entidades que tratam dados pessoais em nome da ${SITE.name}. Avisamos na plataforma antes de acrescentar ou substituir um subcontratante. Todos estão obrigados a confidencialidade, segurança e a não usar os dados para outros fins (incluindo treino de IA).</p>
<div class="table-scroll"><table class="legal-table"><thead><tr><th>Entidade</th><th>Para quê</th><th>Dados</th><th>Localização</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="mu">Os pagamentos por M-Pesa e e-Mola são feitos fora da plataforma, directamente entre o utilizador e o seu operador móvel; a ${SITE.name} só recebe a referência e o comprovativo que o utilizador submete.</p></div>`;
}

function copyrightHtml() {
  return `<div class="legal">${legalHead("Direitos de autor e licenças")}
<p>© ${SITE.year} ${SITE.name}. Todos os direitos reservados.</p>
<p>O nome, o logótipo, o design e o código próprio desta plataforma pertencem à ${SITE.name} e não podem ser copiados, modificados ou distribuídos sem autorização escrita.</p>
<p>A plataforma usa software de código aberto (Supabase JavaScript SDK e dependências, licença MIT/0BSD), incluído com os respectivos avisos de licença em <code>js/vendor/LICENSES-THIRD-PARTY.txt</code>. Não usa tipos de letra externos nem imagens de terceiros.</p>
<p>As fotografias e textos dos anúncios e perfis pertencem a quem os publica. Não usamos nomes ou logótipos de clientes ou parceiros sem a sua autorização.</p>
<h3>Pedido de remoção de conteúdo (direitos de autor)</h3>
<p>Se considera que um conteúdo publicado viola os seus direitos de autor ou de imagem, envie para ${privacyContact()}: (1) a sua identificação e contacto; (2) a ligação ou descrição do conteúdo; (3) a prova de que é o titular ou o representante; (4) a declaração de que o uso não foi autorizado e de que a informação é verdadeira. Analisamos o pedido, podemos ocultar o conteúdo enquanto o avaliamos, informamos o utilizador que o publicou (que pode responder) e decidimos no prazo de ${TBC("p. ex. 10 dias úteis")}. Utilizadores que violem repetidamente direitos de terceiros podem ser suspensos.</p></div>`;
}

function waLink(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  return d ? `https://wa.me/${d}` : "";
}

function contactsHtml() {
  const rows = [
    SITE.email && `<p>✉️ <span class="sr-only">E-mail:</span> <a href="mailto:${esc(SITE.email)}">${esc(SITE.email)}</a></p>`,
    SITE.phone && `<p>📞 <span class="sr-only">Telefone:</span> <a href="tel:${esc(SITE.phone)}">${esc(SITE.phone)}</a></p>`,
    SITE.whatsapp && `<p>💬 <a href="${esc(waLink(SITE.whatsapp))}" target="_blank" rel="noopener noreferrer">WhatsApp (abre noutra janela)</a></p>`,
    SITE.address && `<p>📍 <span class="sr-only">Morada:</span> ${esc(SITE.address)}</p>`,
    SITE.hours && `<p>🕒 <span class="sr-only">Horário:</span> ${esc(SITE.hours)}</p>`
  ].filter(Boolean).join("");
  const place = SITE.address || SITE.mapQuery;
  const mapUrl = `https://www.google.com/maps?q=${encodeURIComponent(place)}&output=embed`;
  /* O mapa do Google é um conteúdo de terceiros: só carrega depois de o utilizador aceitar. */
  const map = consentGranted("maps")
    ? `<iframe title="Mapa de ${esc(place)}" src="${esc(mapUrl)}" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:320px;border:0;border-radius:8px"></iframe>
       <p class="mu">Mapa de ${esc(place)}. <button class="link" type="button" data-consent="open">Gerir preferências</button></p>`
    : `<div class="map-blocked" role="group" aria-label="Mapa bloqueado">
         <p><b>O mapa está bloqueado.</b> Para o mostrar, o Google Maps (terceiro) recebe o seu endereço IP e pode definir cookies.</p>
         <button class="btn" type="button" data-consent="accept-maps">Mostrar o mapa</button>
         <p class="mu">Localização: ${esc(place)}. <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}" target="_blank" rel="noopener noreferrer">Abrir no Google Maps (noutra janela)</a></p>
       </div>`;
  return `<h2>Contactos e localização</h2>
<div class="card narrow">${rows || `<p class="mu">Os contactos oficiais da ${esc(SITE.name)} serão publicados em breve.</p>`}</div>
<div class="card">${map}</div>`;
}
