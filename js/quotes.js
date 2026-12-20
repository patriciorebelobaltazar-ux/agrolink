/* AgroLink: cotações com pagamento prévio, decisão do agricultor, reembolsos e transporte.
   Carregado ANTES de app.js; usa as variáveis globais de app.js apenas quando as funções são chamadas.
   O IVA nunca é mostrado a compradores nem a agricultores: só o total a pagar. */
"use strict";

const QPAY_LABEL = { pendente: "Aguarda pagamento", em_verificacao: "Pagamento em verificação", confirmado: "Pagamento confirmado", rejeitado: "Pagamento rejeitado", anulado: "Anulado" };
const REFUND_LABEL = { pendente: "Pendente", em_processamento: "Em processamento", reembolsado: "Reembolsado", falhado: "Falhado" };
let quoteDraft = null;
let qpayFilter = "";
let qpayCache = [];
let refundsCache = [];

const one = x => (Array.isArray(x) ? x[0] : x) || null;
const closeModals = () => document.querySelectorAll(".modal").forEach(m => m.remove());

function quoteStatusLabel(q, payment, refund) {
  if (q.status === "pendente") return q.paid_at ? "Aguarda decisão do agricultor" : (QPAY_LABEL[payment?.status] || "Aguarda pagamento");
  if (q.status === "recusada") return `Rejeitada pelo agricultor${refund ? " · reembolso: " + REFUND_LABEL[refund.status] : ""}`;
  if (q.status === "aceite") return "Aprovada pelo agricultor";
  if (q.status === "confirmado") return "Aprovada pela administração";
  return STATUS_LABEL[q.status] || q.status;
}

// ======================================================
// Criar a cotação (comprador) + Logística e Transporte
// ======================================================
function quotePreviewTotal() {
  const p = quoteDraft.product;
  const qty = Number($("#q-qty")?.value) || 0;
  const rate = Number(settings.iva_rate || 0);
  const sub = Math.round(Number(p.price_mzn) * qty * 100) / 100;
  const t = quoteDraft.transport ? quoteDraft.transport.cost : 0;
  const tvat = quoteDraft.transport && settings.transport_vat === "aplica" ? Math.round(t * rate) / 100 : 0;
  return sub + Math.round(sub * rate) / 100 + t + tvat;
}

function updateQuoteTotal() {
  const el = $("#q-total");
  if (el && quoteDraft) el.textContent = fmtMT(quotePreviewTotal());
}

async function openQuoteForm(productId) {
  const p = catalogItems.find(x => x.id === productId);
  if (!p) return;

  // Actualiza as configurações fiscais no momento de abrir o formulário.
  // Evita depender de valores antigos ou de SELECT directo a app_settings.
  try {
    await loadAppSettings();
  } catch (error) {
    console.error("Falha ao actualizar configurações para a cotação:", error);
    showError(new Error("Não foi possível confirmar as configurações fiscais. Tente novamente dentro de instantes."));
    return;
  }

  const { data, error: tariffError } = await app.from("transport_tariffs")
    .select("id, name, price_per_km, min_price")
    .eq("active", true)
    .order("price_per_km");
  if (tariffError) {
    showError(new Error("Não foi possível carregar o tarifário de transporte. Confirme as permissões de leitura da tabela transport_tariffs."));
    return;
  }
  quoteDraft = { product: p, tariffs: data || [], transport: null, pending: null };
  const fiscalTransportReady = ["aplica", "nao_aplica"].includes(settings.transport_vat);
  const canTransport = fiscalTransportReady && quoteDraft.tariffs.length > 0;
  const transportUnavailableReason = !fiscalTransportReady
    ? "O transporte está temporariamente indisponível: a administração ainda precisa de definir o tratamento fiscal do transporte."
    : "O transporte está temporariamente indisponível: não existem viaturas activas no tarifário. Contacte a administração.";
  const today = new Date().toISOString().slice(0, 10);

  openModal(`
    <h3>Solicitar cotação</h3>
    <div class="card"><b>${esc(p.name)}</b> · preço anunciado ${fmtMT(p.price_mzn)}/${esc(p.unit)} · disponível ${esc(p.quantity)} ${esc(p.unit)}
      <p class="mu">Agricultor: ${esc(p.farmer_company || p.farmer_name)} · ${esc(p.district)}, ${esc(p.province)}</p></div>
    <div id="quote-notice"></div>
    <form id="quote-form" data-id="${esc(productId)}">
      <div class="f">
        <div><label for="q-qty">Quantidade (${esc(p.unit)})</label><input id="q-qty" type="number" min="0.01" max="${esc(p.quantity)}" step="0.01" required></div>
        <div><label for="q-prov">Província de entrega</label><select id="q-prov" required>${provinceOptions(profile.province || "")}</select></div>
        <div><label for="q-dist">Distrito</label><input id="q-dist" maxlength="80" required value="${esc(profile.district || "")}"></div>
        <div><label for="q-loc">Localidade</label><input id="q-loc" maxlength="80" value="${esc(profile.locality || "")}"></div>
        <div><label for="q-date">Data pretendida</label><input id="q-date" type="date" min="${today}"></div>
      </div>
      <label for="q-notes">Observações</label>
      <textarea id="q-notes" rows="3" maxlength="2000" placeholder="Qualidade, embalagem, frequência…"></textarea>
      ${canTransport ? `
      <div class="card">
        <button type="button" class="btn transport-toggle" data-ttoggle="1" aria-expanded="false" aria-controls="transport-box">Adicionar transporte (opcional)</button>
        <p id="transport-state" class="mu">Sem transporte adicional. Pode continuar sem preencher esta secção.</p>
        <div id="transport-box" class="hidden">
          <div class="f">
            <div><label for="t-tariff">Tipo de viatura</label>
              <select id="t-tariff">${quoteDraft.tariffs.map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${fmtMT(t.price_per_km)}/km, mínimo ${fmtMT(t.min_price)})</option>`).join("")}</select></div>
            <div><label for="t-km">Distância estimada (km)</label><input id="t-km" type="number" min="1" max="5000" step="0.1"></div>
          </div>
          <p class="mu">A distância é uma estimativa indicada por si; não é medida automaticamente e a administração pode confirmá-la.</p>
          <button type="button" class="btn" data-sim="1">Calcular estimativa</button>
          <div id="t-result"></div>
        </div>
      </div>` : `<div class="card"><b>Transporte e logística indisponíveis</b><p class="mu">${esc(transportUnavailableReason)}</p></div>`}
      <p class="total-line">Total a pagar: <b id="q-total">—</b></p>
      <p class="mu">O valor inclui todos os encargos aplicáveis e é calculado de novo pelo servidor. Depois de enviar, passa ao pagamento; o agricultor só recebe a cotação quando a administração confirmar o pagamento.</p>
      <button class="btn" type="submit" id="quote-submit">Continuar para o pagamento</button>
    </form>`);
  if ($("#t-km")?.value) {
    $("#transport-box")?.classList.remove("hidden");
    const toggle = document.querySelector('[data-ttoggle="1"]');
    if (toggle) { toggle.setAttribute("aria-expanded", "true"); toggle.textContent = "Ocultar opções de transporte"; }
    const state = $("#transport-state");
    if (state) state.textContent = "Rascunho recuperado. Calcule novamente a estimativa de transporte antes de incluir o serviço.";
  }
  updateQuoteTotal();
}

function invalidateTransportSimulation() {
  if (!quoteDraft) return;
  quoteDraft.pending = null;
  quoteDraft.transport = null;
  const result = $("#t-result");
  if (result) result.innerHTML = `<p class="mu">Os dados foram alterados. Calcule novamente para obter uma estimativa actualizada.</p>`;
  const state = $("#transport-state");
  if (state) state.textContent = "Transporte não incluído.";
  updateQuoteTotal();
}

async function simulateTransportUi() {
  if (!quoteDraft) return;
  const tariffId = $("#t-tariff")?.value;
  const km = Number($("#t-km")?.value);
  const box = $("#t-result");
  const button = document.querySelector('[data-sim="1"]');
  if (!tariffId || !(km > 0) || km > 5000) {
    if (box) box.innerHTML = `<p class="demo" role="alert">Escolha a viatura e indique uma distância estimada entre 0,1 e 5000 km.</p>`;
    return;
  }

  quoteDraft.pending = null;
  quoteDraft.transport = null;
  updateQuoteTotal();
  if (button) button.disabled = true;
  if (box) box.innerHTML = `<p class="mu">A calcular estimativa…</p>`;

  try {
    const { data, error } = await app.rpc("simulate_transport", { p_tariff: tariffId, p_distance: km });
    if (error) throw error;

    // Impede aceitar uma simulação antiga se a viatura ou a distância mudarem durante o pedido.
    if (!quoteDraft || $("#t-tariff")?.value !== tariffId || Number($("#t-km")?.value) !== km) {
      if (box) box.innerHTML = `<p class="mu">Os dados foram alterados. Calcule novamente.</p>`;
      return;
    }

    quoteDraft.pending = data;
    if (box) box.innerHTML = `
      <p><b>${esc(data.vehicle)}</b>: ${fmtMT(data.estimated_cost)} (estimativa)${data.applied_min ? " · aplicou-se o preço mínimo" : ""}</p>
      <p class="mu">Estimativa de referência; não é necessariamente o preço final de uma transportadora.</p>
      <button class="btn" type="button" data-tinc="1">Incluir este transporte</button>
      <button class="btn o" type="button" data-tinc="0">Não incluir</button>`;
  } catch (error) {
    if (box) box.innerHTML = `<p class="demo" role="alert">${esc(friendly(error))}</p>`;
  } finally {
    if (button) button.disabled = false;
  }
}

function setTransport(include) {
  if (!quoteDraft) return;
  const d = quoteDraft.pending;
  const currentTariff = $("#t-tariff")?.value;
  const currentKm = Number($("#t-km")?.value);
  const validSimulation = d && d.tariff_id === currentTariff && Number(d.distance_km) === currentKm;

  if (include && !validSimulation) {
    quoteDraft.transport = null;
    const result = $("#t-result");
    if (result) result.innerHTML = `<p class="demo" role="alert">A estimativa está desactualizada. Calcule novamente antes de incluir o transporte.</p>`;
  } else {
    quoteDraft.transport = include
      ? { tariff_id: d.tariff_id, km: d.distance_km, cost: Number(d.estimated_cost), vehicle: d.vehicle }
      : null;
  }

  const state = $("#transport-state");
  if (state) state.textContent = quoteDraft.transport
    ? `Transporte incluído: ${quoteDraft.transport.vehicle}, ${fmtMT(quoteDraft.transport.cost)} (estimado).`
    : "Transporte não incluído.";
  updateQuoteTotal();
}

async function submitQuote(event) {
  event.preventDefault();
  if (!requireActiveAccount("criar cotações")) return;
  if (profile.role !== "comprador") return showError(new Error("Apenas compradores podem criar cotações."));
  if (busy) return;
  const warn = text => { const n = $("#quote-notice"); if (n) n.innerHTML = `<div class="demo" role="alert">${esc(text)}</div>`; };
  const qty = Number($("#q-qty").value);
  if (!(qty > 0)) return warn("Indique uma quantidade maior que zero.");
  if (qty > Number(quoteDraft.product.quantity)) return warn("A quantidade pedida excede a disponível.");
  busy = true;
  $("#quote-submit").disabled = true;
  try {
    const tr = quoteDraft.transport;
    const { data, error } = await app.rpc("create_quotation", {
      p_product: quoteDraft.product.id, p_quantity: qty,
      p_province: $("#q-prov").value, p_district: $("#q-dist").value.trim(),
      p_locality: $("#q-loc").value.trim() || null, p_needed_by: $("#q-date").value || null,
      p_notes: $("#q-notes").value.trim() || null,
      p_transport_tariff: tr ? tr.tariff_id : null, p_distance_km: tr ? tr.km : null
    });
    if (error) throw error;
    clearAutoSaveDraft($("#quote-form"));
    busy = false;
    closeModals();
    viewParam = data.quotation_id;
    await renderView("pay");
  } catch (error) {
    warn(friendly(error));
    if ($("#quote-submit")) $("#quote-submit").disabled = false;
  } finally {
    busy = false;
  }
}

// ======================================================
// Página de pagamento da cotação (comprador)
// ======================================================
async function payView() {
  if (profile.role !== "comprador") return accountView();
  const id = viewParam;
  const [qr, pr, accts] = await Promise.all([
    app.from("quotations")
      .select(`id, status, paid_at, needs_logistics, delivery_district, delivery_province, created_at,
        quotation_items(quantity, unit, unit_price_mzn, line_subtotal_mzn, product:products(name)),
        quotation_totals(total_mzn, transport_mzn),
        quotation_transport(vehicle_name, distance_km, price_per_km, min_price, estimated_cost, applied_min)`).eq("id", id).maybeSingle(),
    app.from("quotation_payments").select("id, status, rejection_reason, method, reference").eq("quotation_id", id).maybeSingle(),
    app.from("payment_accounts").select("method, number, holder, active").eq("active", true)
  ]);
  const q = qr.data;
  if (!q) throw new Error("Cotação não encontrada.");
  const pay = pr.data;
  const tot = one(q.quotation_totals);
  const transport = one(q.quotation_transport);
  const total = tot ? Number(tot.total_mzn) : 0;
  const methods = (accts.data || []).filter(a => a.number);
  const open = q.status === "pendente" && !q.paid_at;
  const today = new Date().toISOString().slice(0, 10);

  const summary = `
    <div class="card" style="max-width:720px">
      <h3>Resumo da cotação</h3>
      <ul>${(q.quotation_items || []).map(i => `<li>${esc(i.product?.name || "Produto")}: ${esc(i.quantity)} ${esc(i.unit)}</li>`).join("")}</ul>
      <p class="mu">Entrega: ${esc(q.delivery_district)}, ${esc(q.delivery_province)}</p>
      ${q.needs_logistics && transport ? `
        <div class="card" style="margin:12px 0;background:var(--surface-2, #f6f8f6)">
          <h4>Transporte e logística</h4>
          <p><b>Viatura:</b> ${esc(transport.vehicle_name)}</p>
          <p><b>Distância estimada:</b> ${esc(transport.distance_km)} km</p>
          <p><b>Tarifa:</b> ${fmtMT(transport.price_per_km)} por km</p>
          <p><b>Custo estimado do transporte:</b> ${fmtMT(transport.estimated_cost)}</p>
          ${transport.applied_min ? `<p class="mu">Foi aplicado o preço mínimo previsto para esta viatura.</p>` : ""}
          <p class="mu">O transporte é uma estimativa associada à entrega. O valor total a pagar já inclui este custo.</p>
        </div>` : (q.needs_logistics ? `<p class="mu">Esta cotação inclui transporte estimado. Os detalhes de logística não estão disponíveis para consulta.</p>` : `<p class="mu">Esta cotação não inclui transporte.</p>`)}
      <p class="total-line">Total a pagar: <b>${fmtMT(total)}</b></p>
    </div>`;

  let body;
  if (!open) {
    body = `<div class="card" style="max-width:720px"><p>Esta cotação já não aceita pagamento (${esc(STATUS_LABEL[q.status] || q.status)}).</p></div>`;
  } else if (pay?.status === "em_verificacao") {
    body = `<div class="card" style="max-width:720px"><p><span class="badge">Pagamento em verificação</span></p>
      <p>Referência ${esc(pay.reference)}. A administração vai verificar e, depois de confirmar, a cotação é enviada ao agricultor. Será notificado.</p></div>`;
  } else if (!methods.length) {
    body = `<div class="card"><p class="mu">A administração ainda não configurou os números oficiais de pagamento.</p></div>`;
  } else {
    body = `
    ${pay?.status === "rejeitado" ? `<p class="demo" role="alert">Pagamento rejeitado: ${esc(pay.rejection_reason)}. Corrija os dados e submeta de novo.</p>` : ""}
    <div class="card" style="max-width:720px">
      <h3>Como pagar</h3>
      <ol><li>Pague ${fmtMT(total)} para um dos números oficiais, fora desta plataforma.</li>
        <li>Guarde a referência da transacção e o comprovativo.</li><li>Submeta os dados abaixo.</li></ol>
      ${methods.map(a => `<p><b>${esc(METHOD_LABEL[a.method])}:</b> ${esc(a.number)}${a.holder ? ` · ${esc(a.holder)}` : ""}</p>`).join("")}
      <p class="mu">Nunca partilhe o PIN nem a palavra-passe da sua carteira móvel.</p>
    </div>
    <div class="card" style="max-width:720px">
      <h3>Submeter pagamento</h3>
      <form id="qpay-form" data-q="${esc(q.id)}" data-total="${esc(total)}">
        <div role="radiogroup" aria-label="Método de pagamento">
          ${methods.map((a, i) => `<label class="check"><input type="radio" name="qpay-method" value="${esc(a.method)}" ${i === 0 ? "checked" : ""}><span>${esc(METHOD_LABEL[a.method])}</span></label>`).join("")}
        </div>
        <div class="f">
          <div><label for="qp-name">Nome do titular que pagou</label><input id="qp-name" maxlength="120" required value="${esc(profile.full_name)}"></div>
          <div><label for="qp-phone">Telefone usado</label><input id="qp-phone" inputmode="tel" maxlength="20" required value="${esc(profile.phone || "")}"></div>
          <div><label for="qp-ref">Referência da transacção</label><input id="qp-ref" maxlength="60" required></div>
          <div><label for="qp-amount">Valor a pagar (MT)</label><input id="qp-amount" type="number" value="${esc(total)}" readonly aria-readonly="true" class="locked-amount"><small class="mu">Valor fixado pelo AgroLink; não pode ser alterado.</small></div>
          <div><label for="qp-date">Data do pagamento</label><input id="qp-date" type="date" max="${today}" value="${today}" required></div>
          <div><label for="qp-proof">Comprovativo (opcional)</label><input id="qp-proof" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></div>
        </div>
        <button class="btn" type="submit" id="qp-submit">Submeter pagamento</button>
      </form>
    </div>`;
  }
  return `
    <button class="link" type="button" data-tab="actividade" data-view="account">← As minhas cotações</button>
    <h2>Pagamento da cotação</h2>
    <div id="notice"></div>
    ${summary}${body}`;
}

async function submitQuotePayment(event) {
  event.preventDefault();
  if (!requireActiveAccount("pagar cotações")) return;
  if (busy) return;
  const form = event.target;
  const method = form.querySelector('input[name="qpay-method"]:checked')?.value;
  const name = $("#qp-name").value.trim(), phone = $("#qp-phone").value.trim(), ref = $("#qp-ref").value.trim();
  const amount = Number(form.dataset.total);
  const file = $("#qp-proof").files[0];
  if (!method) return showError(new Error("Escolha M-Pesa ou e-Mola."));
  if (name.length < 2) return showError(new Error("Indique o nome do titular."));
  if (!/^\+?[0-9 ]{7,20}$/.test(phone)) return showError(new Error("Telefone inválido. Exemplo: +258 84 000 0000."));
  if (ref.length < 4) return showError(new Error("Indique a referência da transacção."));
  if (!(amount > 0) || !Number.isFinite(amount)) return showError(new Error("O total da cotação não está disponível. Actualize a página ou contacte a administração."));
  let isPdf = false;
  if (file) {
    isPdf = file.type === "application/pdf";
    if (!isPdf && !file.type.startsWith("image/")) return showError(new Error("O comprovativo deve ser um PDF ou uma fotografia."));
    if (isPdf && file.size > 5 * 1024 * 1024) return showError(new Error("O PDF deve ter no máximo 5 MB."));
  }
  busy = true;
  $("#qp-submit").disabled = true;
  let path = null;
  try {
    if (file) {
      const body = isPdf ? file : await prepareImage(file, 1600);
      path = `${session.user.id}/${Date.now()}.${isPdf ? "pdf" : "jpg"}`;
      const up = await app.storage.from("quotation-proofs").upload(path, body, { contentType: isPdf ? "application/pdf" : "image/jpeg", upsert: false });
      if (up.error) throw up.error;
    }
    const { error } = await app.rpc("submit_quotation_payment", {
      p_quotation: form.dataset.q, p_method: method, p_payer_name: name, p_payer_phone: phone,
      p_reference: ref, p_amount: amount, p_paid_on: $("#qp-date").value, p_proof_path: path
    });
    if (error) { if (path) await app.storage.from("quotation-proofs").remove([path]); throw error; }
    busy = false;
    accountTab = "actividade";
    await renderView("account");
    showNotice("Pagamento submetido. A administração vai verificá-lo e será notificado da decisão.");
  } catch (error) {
    showError(error);
    if ($("#qp-submit")) $("#qp-submit").disabled = false;
  } finally {
    busy = false;
  }
}

// ======================================================
// Actividade: comprador e agricultor
// ======================================================
async function activityView() {
  return profile.role === "agricultor" ? farmerActivityView() : buyerActivityView();
}

function lineItems(q, withPrice) {
  return `<ul>${(q.quotation_items || []).map(i => { const price = i.unit_price_mzn ?? i.offered_unit_price_mzn; return `<li>${esc(i.product?.name || "Produto")}: ${esc(i.quantity)} ${esc(i.unit)}${withPrice && price != null ? ` · ${fmtMT(price)}/${esc(i.unit)}` : ""}</li>`; }).join("")}</ul>`;
}

function deliveryLine(q) {
  return `Entrega: ${esc([q.delivery_locality, q.delivery_district, q.delivery_province].filter(Boolean).join(", "))}${q.needed_by ? ` · até ${fmtDate(q.needed_by)}` : ""}`;
}

function buyerQuotationCard(q) {
  const pay = one(q.quotation_payments), refund = one(q.quotation_refunds), tot = one(q.quotation_totals);
  const name = q.farmer?.company_name || q.farmer?.full_name || "o agricultor";
  const id = esc(q.id);
  const unpaid = q.status === "pendente" && !q.paid_at;
  let actions = "";
  if (unpaid && ["pendente", "rejeitado"].includes(pay?.status)) {
    actions = `<button class="btn" type="button" data-qpay="${id}">${pay.status === "rejeitado" ? "Corrigir e submeter pagamento" : "Pagar agora"}</button>
               <button class="btn o" type="button" data-qact="${id}|cancel">Cancelar pedido</button>`;
  } else if (q.status === "aceite" || q.status === "confirmado") {
    actions = `<button class="btn" type="button" data-qact="${id}|complete">Confirmar conclusão</button>`;
  }
  return `
    <article class="card">
      <p><b>${esc(name)}</b> <span class="badge ${q.status === "aceite" || q.status === "confirmado" || q.status === "concluida" ? "ok" : ""}">${esc(quoteStatusLabel(q, pay, refund))}</span></p>
      <p class="mu">${fmtDate(q.created_at)}</p>
      ${lineItems(q, false)}
      ${tot ? `<p class="total-line">Total: <b>${fmtMT(tot.total_mzn)}</b>${q.needs_logistics ? ` <span class="mu">(inclui transporte estimado de ${fmtMT(tot.transport_mzn)})</span>` : ""}</p>` : ""}
      <p class="mu">${deliveryLine(q)}</p>
      ${q.notes ? `<p>${esc(q.notes)}</p>` : ""}
      ${pay?.status === "rejeitado" && unpaid ? `<p class="demo" role="alert">Pagamento rejeitado: ${esc(pay.rejection_reason)}</p>` : ""}
      ${q.status === "recusada" ? `<p class="mu">${q.decision_reason ? `Motivo: ${esc(q.decision_reason)}. ` : ""}${refund ? `Reembolso de ${fmtMT(refund.amount_mzn)}: ${esc(REFUND_LABEL[refund.status])}. ${refund.reason ? `Motivo: ${esc(refund.reason)}.` : ""}` : ""}</p>` : ""}
      <div class="actions">${actions}<button class="btn o" type="button" data-quote-detail="${id}">Ver detalhes da cotação</button></div>
    </article>`;
}

async function buyerActivityView() {
  const { data: quotes, error } = await app.from("quotations")
    .select(`id, status, notes, paid_at, needs_logistics, delivery_district, delivery_province, delivery_locality, needed_by, decision_reason, created_at, buyer_id, farmer_id,
      farmer:profiles!quotations_farmer_id_fkey(full_name, company_name),
      quotation_items(quantity, unit, product:products(name)),
      quotation_totals(total_mzn, transport_mzn),
      quotation_payments(status, rejection_reason),
      quotation_refunds(status, amount_mzn, reason)`)
    .order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  const cards = (quotes || []).map(q => buyerQuotationCard(q)).join("");
  return `
    <p class="mu">As suas cotações: pagamento, decisão do agricultor, reembolsos e avaliações.</p>
    <div class="grid wide">${cards || `<p class="mu">Ainda não tem cotações. Escolha um produto em «Produtos disponíveis» e carregue em «Solicitar cotação».</p>`}</div>`;
}

function farmerQuotationCard(q) {
  const buyer = q.buyer?.company_name || q.buyer?.full_name || "o comprador";
  const id = esc(q.id);
  let actions = "";
  if (q.status === "confirmado") {
    actions = `<span class="mu">Venda confirmada pela administração. Não é necessária outra aprovação do agricultor.</span>`;
  }
  return `
    <article class="card">
      <p><b>${esc(buyer)}</b> <span class="badge ${q.status === "aceite" || q.status === "confirmado" || q.status === "concluida" ? "ok" : ""}">${esc(q.status === "pendente" ? "Aguarda a sua decisão" : quoteStatusLabel(q, null, null))}</span></p>
      <p class="mu">Solicitada em ${fmtDate(q.created_at)} · paga e confirmada em ${fmtDate(q.paid_at)}</p>
      ${lineItems(q, true)}
      <p class="mu">${deliveryLine(q)}${q.needs_logistics ? " · o comprador pediu transporte" : ""}</p>
      ${q.notes ? `<p>${esc(q.notes)}</p>` : ""}
      ${q.status === "recusada" && q.decision_reason ? `<p class="mu">A sua justificação: ${esc(q.decision_reason)}</p>` : ""}
      <div class="actions">${actions}<button class="btn o" type="button" data-quote-detail="${id}">Ver detalhes da cotação</button></div>
    </article>`;
}

async function farmerActivityView() {
  const { data: quotes, error } = await app.from("quotations")
    .select(`id, status, notes, paid_at, needs_logistics, delivery_district, delivery_province, delivery_locality, needed_by, decision_reason, created_at,
      buyer:profiles!quotations_buyer_id_fkey(full_name, company_name),
      quotation_items(quantity, unit, unit_price_mzn, product:products(name))`)
    .in("status", ["confirmado", "concluida"]).order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  const cards = (quotes || []).map(q => farmerQuotationCard(q)).join("");
  return `
    <p class="mu">Aqui aparecem as vendas aprovadas pela administração e as cotações concluídas. Abra os detalhes para consultar ou enviar a avaliação.</p>
    <div class="grid wide">${cards || `<p class="mu">Ainda não recebeu cotações pagas.</p>`}</div>`;
}

async function quotationDetailView(id) {
  if (!id) return `<h2>Detalhes da cotação</h2><p class="mu">Não foi indicada uma cotação.</p><button class="btn o" type="button" data-view="quotes">Voltar às cotações</button>`;
  const detailFields = [
    "id, status, notes, paid_at, needs_logistics, delivery_district, delivery_province, delivery_locality, needed_by, decision_reason, created_at, buyer_id, farmer_id",
    "buyer:profiles!quotations_buyer_id_fkey(full_name, company_name)",
    "farmer:profiles!quotations_farmer_id_fkey(full_name, company_name)",
    "quotation_items(quantity, unit, unit_price_mzn, offered_unit_price_mzn, product:products(name))"
  ];
  // Totais, pagamentos e reembolsos são visíveis ao comprador/admin, não ao agricultor.
  if (profile.role === "comprador" || profile.role === "administrador") {
    detailFields.push("quotation_totals(total_mzn, transport_mzn)", "quotation_payments(status, rejection_reason)", "quotation_refunds(status, amount_mzn, reason)");
  }
  const { data: q, error } = await app.from("quotations").select(detailFields.join(", ")).eq("id", id).single();
  if (error) throw error;
  const { data: mine, error: reviewError } = await app.from("reviews")
    .select("rating, comment, published_at").eq("quotation_id", id)
    .eq("reviewer_id", session.user.id).maybeSingle();
  if (reviewError) throw reviewError;
  const buyer = q.buyer?.company_name || q.buyer?.full_name || "Comprador";
  const farmer = q.farmer?.company_name || q.farmer?.full_name || "Agricultor";
  const otherName = profile.role === "agricultor" ? buyer : farmer;
  const canReview = ["agricultor", "comprador"].includes(profile.role);
  const total = one(q.quotation_totals);
  const payment = one(q.quotation_payments);
  const refund = one(q.quotation_refunds);
  return `
    <h2>Detalhes da cotação</h2>
    <div class="card quote-detail-card">
      <div class="quote-detail-heading">
        <div><h3>${esc((q.quotation_items || []).map(i => i.product?.name || "Produto").join(", ") || "Cotação")}</h3>
          <p class="mu">Criada em ${fmtDate(q.created_at)}</p></div>
        <span class="badge ${q.status === "concluida" ? "ok" : ""}">${esc(quoteStatusLabel(q, payment, refund))}</span>
      </div>
      <h4>Produtos e quantidades</h4>
      ${lineItems(q, true)}
      <div class="f quote-detail-parties">
        <div><span class="mu">Agricultor</span><b>${esc(farmer)}</b></div>
        <div><span class="mu">Comprador</span><b>${esc(buyer)}</b></div>
      </div>
      ${total ? `<p class="total-line">Total da cotação: <b>${fmtMT(total.total_mzn)}</b></p>` : ""}
      <p class="mu">${deliveryLine(q)}</p>
      ${q.notes ? `<p><b>Observações:</b> ${esc(q.notes)}</p>` : ""}
      ${q.status === "recusada" ? `<p class="demo">${q.decision_reason ? `Motivo: ${esc(q.decision_reason)}. ` : ""}${refund ? `Reembolso: ${esc(REFUND_LABEL[refund.status])} · ${fmtMT(refund.amount_mzn)}.` : ""}</p>` : ""}
    </div>
    ${canReview ? `<section class="card review-detail-card">
      <h3>Avaliação da experiência</h3>
      ${q.status === "concluida"
        ? reviewBlock(q, mine, otherName)
        : `<p class="mu">A avaliação ficará disponível quando a cotação estiver marcada como concluída.</p>`}
    </section>` : ""}
    <button class="btn o" type="button" data-view="quotes">Voltar às cotações</button>`;
}

async function runQuoteAction(id, action, reason) {
  if (!requireActiveAccount("aprovar, rejeitar, cancelar ou concluir cotações")) return;
  const calls = {
    cancel: ["buyer_cancel_quotation", { p_quotation: id }, "Pedido cancelado."],
    complete: ["complete_quotation", { p_quotation: id }, "Cotação concluída. Já podem avaliar-se."],
    approve: ["farmer_decide_quotation", { p_quotation: id, p_decision: "aprovar", p_reason: null }, "Cotação aprovada. O comprador foi notificado."],
    reject: ["farmer_decide_quotation", { p_quotation: id, p_decision: "rejeitar", p_reason: reason || null }, "Cotação rejeitada. O comprador será reembolsado pela administração."]
  };
  const [fn, args, message] = calls[action];
  if (busy) return;
  busy = true;
  try {
    const { error } = await app.rpc(fn, args);
    if (error) throw error;
    busy = false;
    closeModals();
    accountTab = "actividade";
    await renderView("account");
    showNotice(message);
  } catch (error) {
    busy = false;
    showError(error);
  }
}

async function handleQuoteAction(id, action) {
  if (!requireActiveAccount("aprovar, rejeitar, cancelar ou concluir cotações")) return;
  if (action === "reject") {
    return openModal(`
      <h3>Rejeitar cotação</h3>
      <p class="mu">O comprador recebe o reembolso integral do valor pago, feito pela administração.</p>
      <form id="qfarmer-reject-form" data-id="${esc(id)}">
        <label for="fr-reason">Motivo obrigatório (3 a 500 caracteres)</label>
        <textarea id="fr-reason" rows="3" maxlength="500" minlength="3" required></textarea>
        <button class="btn" type="submit">Rejeitar cotação</button>
      </form>`);
  }
  const questions = {
    cancel: "Cancelar este pedido?", complete: "Marcar como concluída? Depois poderão avaliar-se.",
    approve: "Aprovar esta cotação?"
  };
  if (await confirmDialog(questions[action] || "Confirmar?", "Confirmar")) return runQuoteAction(id, action);
}

async function submitFarmerReject(event) {
  event.preventDefault();
  if (!requireActiveAccount("rejeitar cotações")) return;
  const reason = $("#fr-reason").value.trim();
  if (reason.length < 3 || reason.length > 500) return showError(new Error("O motivo deve ter entre 3 e 500 caracteres."));
  return runQuoteAction(event.target.dataset.id, "reject", reason);
}

// ======================================================
// Administração: pagamentos das cotações
// ======================================================
async function adminRun(view, task, message) {
  if (busy) return;
  busy = true;
  try {
    await task();
    busy = false;
    closeModals();
    await renderView(view);
    showAdminMessage(message);
  } catch (error) {
    busy = false;
    showAdminMessage("Não foi possível concluir: " + friendly(error), true);
  }
}

async function viewBucketFile(bucket, path) {
  const { data, error } = await app.storage.from(bucket).createSignedUrl(path, 60);
  if (error) return showAdminMessage(friendly(error), true);
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

async function qpayView() {
  if (profile.role !== "administrador") return accountView();
  const { data, error } = await app.from("quotation_payments")
    .select(`id, quotation_id, total_mzn, confirmed_amount, method, payer_name, payer_phone, reference, paid_amount, paid_on, proof_path, status, rejection_reason, created_at,
      buyer:profiles!quotation_payments_buyer_id_fkey(full_name, company_name),
      quotation:quotations!quotation_payments_quotation_id_fkey(status,
        farmer:profiles!quotations_farmer_id_fkey(full_name, company_name),
        quotation_items(quantity, unit, product:products(name)),
        quotation_refunds(id))`)
    .order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  qpayCache = data || [];
  const rows = qpayCache.filter(p => !qpayFilter || p.status === qpayFilter);
  const body = rows.map(p => {
    const item = one(p.quotation?.quotation_items);
    return `
    <tr>
      <td>${fmtDate(p.created_at)}</td>
      <td>${esc(p.buyer?.company_name || p.buyer?.full_name || "—")}</td>
      <td>${item ? `${esc(item.product?.name || "")} · ${esc(item.quantity)} ${esc(item.unit)}` : "—"}</td>
      <td>${esc(p.quotation?.farmer?.company_name || p.quotation?.farmer?.full_name || "—")}</td>
      <td>${fmtMT(p.total_mzn)}</td>
      <td>${p.method ? esc(METHOD_LABEL[p.method]) : "—"}<br><span class="mu">${esc(p.reference || "")}</span></td>
      <td>${esc(p.payer_name || "—")}<br><span class="mu">${esc(p.payer_phone || "")}</span></td>
      <td>${p.paid_amount != null ? fmtMT(p.paid_amount) : "—"}<br><span class="mu">${fmtDate(p.paid_on)}</span></td>
      <td><span class="badge ${p.status === "confirmado" ? "ok" : ""}">${esc(QPAY_LABEL[p.status])}</span>${p.rejection_reason ? `<br><span class="mu">${esc(p.rejection_reason)}</span>` : ""}<br><span class="mu">Cotação: ${esc(quoteStatusLabel(p.quotation || {}, null, null))}</span></td>
      <td style="white-space:normal;min-width:200px">
        ${p.proof_path ? `<button class="btn o" type="button" data-qadm="${esc(p.proof_path)}|proof">Comprovativo</button>` : ""}
        ${p.status === "em_verificacao" ? `<button class="btn" type="button" data-qadm="${esc(p.id)}|confirm">Confirmar</button><button class="btn o" type="button" data-qadm="${esc(p.id)}|reject">Rejeitar</button>` : ""}
        ${p.status === "confirmado" && p.quotation?.status === "pendente" ? `<button class="btn" type="button" data-qadm="${esc(p.id)}|approve">Aprovar cotação (admin principal)</button>` : ""}
        ${p.status === "confirmado" && p.quotation?.status !== "concluida" && !(p.quotation?.quotation_refunds || []).length ? `<button class="btn o" type="button" data-qadm="${esc(p.id)}|manual-refund">Criar reembolso manual</button>` : ""}
        <button class="btn o" type="button" data-qadm="${esc(p.id)}|events">Histórico</button>
      </td>
    </tr>`;
  }).join("");
  return `
    <h2>Pagamentos de cotações</h2>
    <div id="admin-notice"></div>
    <p class="mu">Verifique o valor na conta oficial antes de confirmar. Só depois da confirmação o agricultor recebe a cotação.</p>
    <div class="toolbar"><select id="qp-filter" aria-label="Estado">
      <option value="">Todos os estados</option>
      ${Object.entries(QPAY_LABEL).map(([k, l]) => `<option value="${k}" ${qpayFilter === k ? "selected" : ""}>${l}</option>`).join("")}
    </select></div>
    <div class="tw card"><table>
      <tr><th>Data</th><th>Comprador</th><th>Produto</th><th>Agricultor</th><th>Total</th><th>Método / referência</th><th>Titular</th><th>Valor pago</th><th>Estado</th><th>Acções</th></tr>
      ${body || `<tr><td colspan="10" class="mu">Sem pagamentos para mostrar.</td></tr>`}
    </table></div>`;
}

async function handleAdminQuoteAction(arg, action) {
  if (action === "proof") return viewBucketFile("quotation-proofs", arg);
  const p = qpayCache.find(x => x.id === arg);
  if (action === "events") {
    const { data } = await app.from("quotation_payment_events").select("event, note, created_at").eq("payment_id", arg).order("created_at");
    return openModal(`<h3>Histórico de verificações</h3><ul>${(data || []).map(e => `<li>${new Date(e.created_at).toLocaleString("pt-MZ")}: <b>${esc(e.event)}</b>${e.note ? ` · ${esc(e.note)}` : ""}</li>`).join("") || "<li class='mu'>Sem registos.</li>"}</ul>`);
  }
  if (!p) return;
  if (action === "approve") {
    if (p.status !== "confirmado" || p.quotation?.status !== "pendente") return showAdminMessage("Só é possível aprovar uma cotação pendente com pagamento confirmado.", true);
    const item = one(p.quotation?.quotation_items);
    return openModal(`
      <h3>Aprovar cotação</h3>
      <p><b>${esc(item?.product?.name || "Produto")}</b> · ${esc(p.quotation?.farmer?.company_name || p.quotation?.farmer?.full_name || "Agricultor")}</p>
      <p>O pagamento já está confirmado. Ao aprovar, a cotação passa para <b>Confirmado</b>, o comprador recebe a confirmação e o agricultor recebe uma notificação de venda confirmada. O agricultor não precisa de aprovar novamente.</p>
      <p class="mu">Esta acção está reservada ao administrador principal e não pode ser repetida depois da primeira aprovação.</p>
      <button class="btn" type="button" data-qadm="${esc(p.id)}|approve-confirm">Confirmar aprovação</button>`);
  }
  if (action === "approve-confirm") {
    return adminRun("qpay", async () => {
      const { error } = await app.rpc("admin_approve_quotation", { p_quotation: p.quotation_id });
      if (error) throw error;
    }, "Cotação aprovada pela administração. O comprador e o agricultor foram notificados.");
  }
  if (action === "confirm") {
    return openModal(`
      <h3>Confirmar pagamento</h3>
      <p>${esc(p.buyer?.full_name || "")} · ${esc(METHOD_LABEL[p.method])} · referência <b>${esc(p.reference)}</b></p>
      <p class="mu">Total da cotação: ${fmtMT(p.total_mzn)}. Depois de confirmar, a cotação segue para o agricultor.</p>
      <form id="qconfirm-form" data-id="${esc(p.id)}">
        <label for="qc-amount">Valor recebido (MT) — mínimo ${esc(fmtMT(p.total_mzn))}</label>
        <input id="qc-amount" type="number" min="1" step="0.01" required value="${esc(p.paid_amount)}">
        <button class="btn" type="submit">Confirmar pagamento</button>
      </form>`);
  }
  if (action === "manual-refund") {
    const item = one(p.quotation?.quotation_items);
    return openModal(`
      <h3>Criar reembolso manual</h3>
      <p><b>${esc(item?.product?.name || "Produto")}</b> · ${esc(p.quotation?.farmer?.company_name || p.quotation?.farmer?.full_name || "Agricultor")}</p>
      <p>Valor confirmado: <b>${fmtMT(p.confirmed_amount)}</b></p>
      <p class="mu">Use apenas em situações excepcionais. O reembolso será integral e a transferência será processada manualmente.</p>
      <form id="refund-create-form" data-id="${esc(p.id)}">
        <label for="rc-reason">Motivo (3 a 500 caracteres)</label>
        <textarea id="rc-reason" maxlength="500" minlength="3" required></textarea>
        <button class="btn" type="submit">Criar pedido de reembolso</button>
      </form>`);
  }
  if (action === "reject") {
    return openModal(`
      <h3>Rejeitar pagamento</h3>
      <p>Referência <b>${esc(p.reference)}</b>. O comprador poderá corrigir e submeter de novo.</p>
      <form id="qreject-form" data-id="${esc(p.id)}">
        <label for="qr-reason">Motivo (o comprador vai vê-lo)</label>
        <textarea id="qr-reason" rows="3" maxlength="500" required></textarea>
        <button class="btn" type="submit">Rejeitar pagamento</button>
      </form>`);
  }
}

const submitQConfirm = event => {
  event.preventDefault();
  const amount = Number($("#qc-amount").value), id = event.target.dataset.id;
  if (!(amount > 0)) return;
  return adminRun("qpay", async () => {
    const { error } = await app.rpc("admin_confirm_quotation_payment", { p_payment: id, p_amount_received: amount });
    if (error) throw error;
  }, "Pagamento confirmado. A cotação foi enviada ao agricultor e as partes foram notificadas.");
};

const submitQReject = event => {
  event.preventDefault();
  const reason = $("#qr-reason").value.trim(), id = event.target.dataset.id;
  if (reason.length < 3) return;
  return adminRun("qpay", async () => {
    const { error } = await app.rpc("admin_reject_quotation_payment", { p_payment: id, p_reason: reason });
    if (error) throw error;
  }, "Pagamento rejeitado. O comprador foi notificado.");
};

async function submitManualRefund(event) {
  event.preventDefault();
  const id = event.target.dataset.id;
  const reason = $("#rc-reason").value.trim();
  if (reason.length < 3 || reason.length > 500) return showError(new Error("O motivo deve ter entre 3 e 500 caracteres."));
  return adminRun("qpay", async () => {
    const { error } = await app.rpc("admin_create_refund", { p_payment: id, p_reason: reason });
    if (error) throw error;
  }, "Pedido de reembolso integral criado. O comprador e o agricultor foram notificados.");
}

// ======================================================
// Administração: reembolsos
// ======================================================
async function refundsView() {
  if (profile.role !== "administrador") return accountView();
  const { data, error } = await app.from("quotation_refunds")
    .select(`id, quotation_id, buyer_id, amount_mzn, reason, status, method, destination_number, transfer_reference, proof_path, processed_at, notes, created_at,
      buyer:profiles!quotation_refunds_buyer_id_fkey(full_name, phone),
      quotation:quotations!quotation_refunds_quotation_id_fkey(farmer:profiles!quotations_farmer_id_fkey(full_name, company_name), quotation_items(quantity, unit, product:products(name)))`)
    .order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  refundsCache = data || [];
  const rows = refundsCache.map(r => `
    <tr>
      <td>${fmtDate(r.created_at)}</td>
      <td>${esc(r.buyer?.full_name || "—")}<br><span class="mu">${esc(r.buyer?.phone || "")}</span></td>
      <td>${esc(one(r.quotation?.quotation_items)?.product?.name || "—")}<br><span class="mu">${esc(r.quotation?.farmer?.company_name || r.quotation?.farmer?.full_name || "—")}</span></td>
      <td>${fmtMT(r.amount_mzn)}</td>
      <td><span class="badge ${r.status === "reembolsado" ? "ok" : ""}">${esc(REFUND_LABEL[r.status])}</span>${r.reason ? `<br><span class="mu">Motivo: ${esc(r.reason)}</span>` : ""}${r.notes ? `<br><span class="mu">Observação: ${esc(r.notes)}</span>` : ""}</td>
      <td>${r.method ? esc(METHOD_LABEL[r.method]) : "—"}<br><span class="mu">${esc(r.destination_number || "")} ${esc(r.transfer_reference || "")}</span></td>
      <td>${r.processed_at ? fmtDate(r.processed_at) : "—"}</td>
      <td style="white-space:normal;min-width:200px">
        ${r.proof_path ? `<button class="btn o" type="button" data-rf="${esc(r.proof_path)}|proof">Comprovativo</button>` : ""}
        ${["pendente", "falhado"].includes(r.status) ? `<button class="btn o" type="button" data-rf="${esc(r.id)}|start">Iniciar processamento</button>` : ""}
        ${["pendente", "em_processamento"].includes(r.status) ? `<button class="btn" type="button" data-rf="${esc(r.id)}|complete">Registar reembolso</button><button class="btn o" type="button" data-rf="${esc(r.id)}|fail">Marcar como falhado</button>` : ""}
      </td>
    </tr>`).join("");
  return `
    <h2>Reembolsos</h2>
    <div id="admin-notice"></div>
    <p class="mu">O reembolso é feito manualmente por M-Pesa ou e-Mola. Só fica «Reembolsado» depois de registar a referência da transferência.</p>
    <div class="tw card"><table>
      <tr><th>Data</th><th>Comprador</th><th>Produto / Agricultor</th><th>Valor integral</th><th>Estado / motivo</th><th>Transferência</th><th>Executado</th><th>Acções</th></tr>
      ${rows || `<tr><td colspan="8" class="mu">Sem pedidos de reembolso.</td></tr>`}
    </table></div>`;
}

async function handleRefundAction(arg, action) {
  if (action === "proof") return viewBucketFile("refund-proofs", arg);
  const r = refundsCache.find(x => x.id === arg);
  if (!r) return;
  if (action === "start") {
    return adminRun("refunds", async () => {
      const { error } = await app.rpc("admin_start_refund", { p_refund: arg });
      if (error) throw error;
    }, "Reembolso em processamento. O comprador foi notificado.");
  }
  if (action === "complete") {
    return openModal(`
      <h3>Registar reembolso</h3>
      <p>${esc(r.buyer?.full_name || "")} · valor integral <b>${fmtMT(r.amount_mzn)}</b></p>
      <p class="mu">Registe só depois de a transferência estar feita.</p>
      <div id="refund-notice"></div>
      <form id="refund-complete-form" data-id="${esc(r.id)}" data-buyer="${esc(r.buyer_id)}">
        <div class="f">
          <div><label for="rf-method">Método</label><select id="rf-method"><option value="mpesa">M-Pesa</option><option value="emola">e-Mola</option></select></div>
          <div><label for="rf-dest">Número de destino</label><input id="rf-dest" inputmode="tel" maxlength="20" required value="${esc(r.buyer?.phone || "")}"></div>
          <div><label for="rf-ref">Referência da transferência</label><input id="rf-ref" maxlength="60" required></div>
          <div><label for="rf-proof">Comprovativo (opcional)</label><input id="rf-proof" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></div>
        </div>
        <label for="rf-notes">Observações</label><textarea id="rf-notes" rows="2" maxlength="500"></textarea>
        <button class="btn" type="submit" id="rf-submit">Marcar como reembolsado</button>
      </form>`);
  }
  if (action === "fail") {
    return openModal(`
      <h3>Reembolso falhado</h3>
      <form id="refund-fail-form" data-id="${esc(r.id)}">
        <label for="rff-notes">O que aconteceu</label><textarea id="rff-notes" rows="3" maxlength="500" required></textarea>
        <button class="btn" type="submit">Guardar</button>
      </form>`);
  }
}

async function submitRefundComplete(event) {
  event.preventDefault();
  const f = event.target;
  const dest = $("#rf-dest").value.trim(), ref = $("#rf-ref").value.trim();
  const warn = text => { const n = $("#refund-notice"); if (n) n.innerHTML = `<div class="demo" role="alert">${esc(text)}</div>`; };
  if (!/^\+?[0-9 ]{7,20}$/.test(dest)) return warn("Número de destino inválido.");
  if (ref.length < 4) return warn("Indique a referência da transferência.");
  const file = $("#rf-proof").files[0];
  let path = null;
  return adminRun("refunds", async () => {
    if (file) {
      const isPdf = file.type === "application/pdf";
      if (!isPdf && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("O comprovativo deve ser PDF, JPG, PNG ou WEBP.");
      if (file.size > 5 * 1024 * 1024) throw new Error("O comprovativo deve ter no máximo 5 MB.");
      const body = isPdf ? file : await prepareImage(file, 1600);
      path = `${f.dataset.buyer}/${f.dataset.id}-${Date.now()}.${isPdf ? "pdf" : "jpg"}`;
      const up = await app.storage.from("refund-proofs").upload(path, body, { contentType: isPdf ? "application/pdf" : "image/jpeg", upsert: false });
      if (up.error) throw up.error;
    }
    const { error } = await app.rpc("admin_complete_refund", {
      p_refund: f.dataset.id, p_method: $("#rf-method").value, p_destination: dest, p_reference: ref,
      p_proof_path: path, p_notes: $("#rf-notes").value.trim() || null
    });
    if (error) { if (path) await app.storage.from("refund-proofs").remove([path]); throw error; }
  }, "Reembolso registado. O comprador foi notificado.");
}

const submitRefundFail = event => {
  event.preventDefault();
  const notes = $("#rff-notes").value.trim(), id = event.target.dataset.id;
  if (notes.length < 3) return;
  return adminRun("refunds", async () => {
    const { error } = await app.rpc("admin_fail_refund", { p_refund: id, p_notes: notes });
    if (error) throw error;
  }, "Reembolso marcado como falhado.");
};

// ======================================================
// Administração: tarifários de transporte e configuração fiscal
// ======================================================
async function tariffsView() {
  if (profile.role !== "administrador") return accountView();
  const [tariffs, hist] = await Promise.all([
    app.from("transport_tariffs").select("id, name, price_per_km, min_price, active, is_reference, updated_at").order("price_per_km"),
    app.from("transport_tariff_history").select("action, name, price_per_km, min_price, active, changed_at").order("changed_at", { ascending: false }).limit(25)
  ]);
  if (tariffs.error) throw tariffs.error;
  const form = t => `
    <form class="tariff-form card" data-id="${esc(t?.id || "")}">
      <h4>${t ? esc(t.name) : "Nova viatura"}${t?.is_reference ? ` <span class="badge">valor de referência</span>` : ""}</h4>
      <div class="f">
        <div><label>Nome</label><input class="tf-name" maxlength="80" required value="${esc(t?.name || "")}"></div>
        <div><label>Preço por km (MT)</label><input class="tf-km" type="number" min="0.01" step="0.01" required value="${esc(t?.price_per_km ?? "")}"></div>
        <div><label>Preço mínimo (MT)</label><input class="tf-min" type="number" min="0" step="0.01" required value="${esc(t?.min_price ?? "")}"></div>
      </div>
      <label class="check"><input type="checkbox" class="tf-active" ${!t || t.active ? "checked" : ""}><span>Activa (disponível nas simulações)</span></label>
      <button class="btn" type="submit">${t ? "Guardar alterações" : "Adicionar viatura"}</button>
    </form>`;
  const history = (hist.data || []).map(h => `<li class="mu">${new Date(h.changed_at).toLocaleString("pt-MZ")}: ${esc(h.action)} · ${esc(h.name)} · ${fmtMT(h.price_per_km)}/km, mínimo ${fmtMT(h.min_price)} (${h.active ? "activa" : "inactiva"})</li>`).join("");
  return `
    <h2>Transporte e tarifários</h2>
    <div id="admin-notice"></div>
    <p class="mu">Valores de referência configuráveis, não preços oficiais de transportadoras. O custo estimado é o maior entre distância × preço por km e o preço mínimo (o preço por km já inclui ida e regresso). As cotações antigas mantêm os valores que o comprador viu.</p>
    <form id="fiscal-form" class="card" style="max-width:620px">
      <h3>Configuração fiscal</h3>
      <div class="f">
        <div><label for="fx-iva">Taxa de IVA (%)</label><input id="fx-iva" type="number" min="0" step="0.01" required value="${esc(settings.iva_rate || "")}"></div>
        <div><label for="fx-tvat">IVA sobre o transporte</label>
          <select id="fx-tvat"><option value="">Por definir (transporte indisponível)</option>
            <option value="aplica" ${settings.transport_vat === "aplica" ? "selected" : ""}>Aplica-se</option>
            <option value="nao_aplica" ${settings.transport_vat === "nao_aplica" ? "selected" : ""}>Não se aplica</option></select></div>
      </div>
      <p class="mu">Enquanto o tratamento fiscal do transporte não estiver definido, os compradores não podem incluir transporte. Confirme-o com um contabilista.</p>
      <button class="btn" type="submit">Guardar configuração</button>
    </form>
    <div class="grid wide">${(tariffs.data || []).map(form).join("")}${form(null)}</div>
    <h3>Histórico de alterações</h3>
    <ul>${history || `<li class="mu">Sem alterações registadas.</li>`}</ul>`;
}

function saveTariff(event) {
  event.preventDefault();
  const f = event.target;
  const price = Number(f.querySelector(".tf-km").value), min = Number(f.querySelector(".tf-min").value);
  if (!(price > 0) || min < 0) return showAdminMessage("Indique valores válidos.", true);
  return adminRun("tariffs", async () => {
    const { error } = await app.rpc("admin_save_tariff", {
      p_id: f.dataset.id || null, p_name: f.querySelector(".tf-name").value.trim(),
      p_price_per_km: price, p_min_price: min, p_active: f.querySelector(".tf-active").checked
    });
    if (error) throw error;
    clearAutoSaveDraft(f);
  }, "Tarifário guardado (a alteração fica no histórico). Só afecta novas simulações.");
}

function saveFiscal(event) {
  event.preventDefault();
  const form = event.target;
  const values = { iva_rate: String(Number($("#fx-iva").value)), transport_vat: $("#fx-tvat").value };
  return adminRun("tariffs", async () => {
    for (const [key, value] of Object.entries(values)) {
      if (!value || String(settings[key]) === value) continue;
      const { error } = await app.rpc("admin_set_setting", { p_key: key, p_value: value });
      if (error) throw error;
      settings[key] = value;
    }
    clearAutoSaveDraft(form);
  }, "Configuração fiscal guardada.");
}

// ======================================================
// Ligação dos eventos deste módulo
// ======================================================
const QUOTE_VIEWS = { pay: payView, qpay: qpayView, refunds: refundsView, tariffs: tariffsView };
const QUOTE_SUBMIT = {
  "quote-form": submitQuote, "qpay-form": submitQuotePayment, "qconfirm-form": submitQConfirm,
  "qreject-form": submitQReject, "qfarmer-reject-form": submitFarmerReject,
  "refund-complete-form": submitRefundComplete, "refund-fail-form": submitRefundFail, "refund-create-form": submitManualRefund, "fiscal-form": saveFiscal
};

document.addEventListener("submit", event => {
  const handler = QUOTE_SUBMIT[event.target.id];
  if (handler) return handler(event);
  if (event.target.classList?.contains("tariff-form")) return saveTariff(event);
});

document.addEventListener("click", event => {
  const el = event.target.closest?.("[data-qpay],[data-qact],[data-qadm],[data-rf],[data-sim],[data-tinc],[data-ttoggle]");
  if (!el) return;
  event.preventDefault();
  const d = el.dataset;
  if (d.qpay) { if (!requireActiveAccount("pagar cotações")) return; viewParam = d.qpay; return renderView("pay"); }
  if (d.qact) { const [id, action] = d.qact.split("|"); return handleQuoteAction(id, action); }
  if (d.qadm) { const i = d.qadm.lastIndexOf("|"); return handleAdminQuoteAction(d.qadm.slice(0, i), d.qadm.slice(i + 1)); }
  if (d.rf) { const i = d.rf.lastIndexOf("|"); return handleRefundAction(d.rf.slice(0, i), d.rf.slice(i + 1)); }
  if (d.sim) return simulateTransportUi();
  if (d.tinc !== undefined) return setTransport(d.tinc === "1");
  if (d.ttoggle) {
    const box = $("#transport-box");
    if (!box) return;
    const opening = box.classList.contains("hidden");
    box.classList.toggle("hidden", !opening);
    el.setAttribute("aria-expanded", String(opening));
    el.textContent = opening ? "Ocultar opções de transporte" : "Adicionar transporte (opcional)";
    return;
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "q-qty" && quoteDraft) updateQuoteTotal();
  if (event.target.id === "t-km" && quoteDraft) invalidateTransportSimulation();
});
document.addEventListener("change", event => {
  if (event.target.id === "t-tariff" && quoteDraft) invalidateTransportSimulation();
  if (event.target.id === "qp-filter") { qpayFilter = event.target.value; renderView("qpay"); }
});
