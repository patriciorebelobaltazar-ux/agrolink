/* AgroLink: relatórios em PDF (actividade, mensalidade e dados do utilizador).
   Ficam SEMPRE disponíveis, mesmo com a mensalidade vencida. Gerados no navegador (jsPDF, licença MIT; sem enviar dados a terceiros). */
"use strict";

const PDF = { W: 210, H: 297, M: 15 };
const pdfClean = s => String(s ?? "")
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2022/g, "-")
  .replace(/[^\x09\x0A\x20-\x7E\u00A0-\u00FF]/g, "");
const pdfDate = d => (d ? new Date(d).toLocaleDateString("pt-MZ") : "-");
const pdfMoney = n => `${Number(n || 0).toLocaleString("pt-MZ", { maximumFractionDigits: 2 })} MT`;
const pdfOne = x => (Array.isArray(x) ? x[0] : x) || null;

function pdfStart(title) {
  if (!(window.jspdf && window.jspdf.jsPDF)) throw new Error("Não foi possível preparar o PDF neste navegador. Actualize a página e tente de novo.");
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const st = { doc, y: PDF.M, title };
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(22, 69, 45);
  doc.text(pdfClean(SITE.name), PDF.M, st.y + 5);
  st.y += 11;
  doc.setFontSize(13); doc.setTextColor(0);
  doc.text(pdfClean(title), PDF.M, st.y);
  st.y += 6;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(90);
  doc.text(pdfClean(`Gerado em ${new Date().toLocaleString("pt-MZ")}`), PDF.M, st.y);
  doc.setTextColor(0);
  st.y += 7;
  return st;
}
function pdfRoom(st, h) {
  if (st.y + h > PDF.H - 18) { st.doc.addPage(); st.y = PDF.M; return true; }
  return false;
}
function pdfSection(st, text) {
  pdfRoom(st, 14);
  st.y += 3;
  st.doc.setFont("helvetica", "bold"); st.doc.setFontSize(11); st.doc.setTextColor(22, 69, 45);
  st.doc.text(pdfClean(text), PDF.M, st.y);
  st.doc.setTextColor(0);
  st.y += 2;
  st.doc.setDrawColor(22, 69, 45); st.doc.line(PDF.M, st.y, PDF.W - PDF.M, st.y);
  st.y += 5;
}
function pdfPairs(st, pairs) {
  const { doc } = st;
  doc.setFontSize(9.5);
  pairs.forEach(([k, v]) => {
    const lines = doc.splitTextToSize(pdfClean(v || "-"), 120);
    pdfRoom(st, lines.length * 4.6 + 1);
    doc.setFont("helvetica", "bold"); doc.text(pdfClean(k), PDF.M, st.y);
    doc.setFont("helvetica", "normal"); doc.text(lines, PDF.M + 50, st.y);
    st.y += lines.length * 4.6 + 1;
  });
}
function pdfTable(st, cols, rows, emptyText) {
  const { doc } = st;
  const total = cols.reduce((s, c) => s + c.w, 0);
  const k = (PDF.W - 2 * PDF.M) / total;
  const widths = cols.map(c => c.w * k);
  const head = () => {
    pdfRoom(st, 16);
    doc.setFont("helvetica", "bold"); doc.setFontSize(8.5);
    doc.setFillColor(232, 240, 234); doc.rect(PDF.M, st.y - 4, PDF.W - 2 * PDF.M, 6, "F");
    let x = PDF.M + 1;
    cols.forEach((c, i) => { doc.text(pdfClean(c.h), x, st.y); x += widths[i]; });
    st.y += 5;
    doc.setFont("helvetica", "normal");
  };
  if (!rows.length) {
    doc.setFontSize(9.5); doc.setTextColor(90); pdfRoom(st, 8);
    doc.text(pdfClean(emptyText || "Sem registos."), PDF.M, st.y); doc.setTextColor(0); st.y += 7; return;
  }
  head();
  doc.setFontSize(8.5);
  rows.forEach(r => {
    const cells = cols.map((c, i) => doc.splitTextToSize(pdfClean(r[i]), widths[i] - 2));
    const h = Math.max(...cells.map(c => c.length)) * 4 + 2;
    if (pdfRoom(st, h + 6)) head();
    let x = PDF.M + 1;
    cells.forEach((c, i) => { doc.text(c, x, st.y); x += widths[i]; });
    st.y += h;
    doc.setDrawColor(220); doc.line(PDF.M, st.y - 2.5, PDF.W - PDF.M, st.y - 2.5);
  });
  st.y += 2;
}
function pdfSave(st, filename) {
  const { doc } = st;
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(110);
    doc.text(pdfClean(`${SITE.name} - ${st.title} - Página ${i} de ${n}`), PDF.M, PDF.H - 8);
  }
  doc.save(filename);
}
const pdfFileName = kind => `agrolink-${kind}-${new Date().toISOString().slice(0, 10)}.pdf`;

async function pdfIdentity(st) {
  const state = membershipState ? ({ activa: "Activa", vencida: "Vencida", por_pagar: "Por pagar" }[membershipState] || membershipState) : "-";
  pdfPairs(st, [
    ["Nome", profile.full_name], ["Empresa / organização", profile.company_name],
    ["Tipo de conta", ROLE_LABEL[profile.role] || profile.role], ["E-mail", session.user.email],
    ["Mensalidade", profile.role === "administrador" ? "-" : state]
  ]);
}

async function reportActivity() {
  const uid = session.user.id;
  const st = pdfStart("Relatório de actividade");
  await pdfIdentity(st);
  const label = s => STATUS_LABEL[s] || s || "-";
  if (profile.role === "agricultor") {
    const { data: prods, error: e1 } = await app.from("products")
      .select("name, price_mzn, quantity, unit, moderation_status, active, created_at").eq("farmer_id", uid).order("created_at", { ascending: false }).limit(300);
    if (e1) throw e1;
    pdfSection(st, `Produtos (${(prods || []).length})`);
    pdfTable(st, [{ h: "Data", w: 16 }, { h: "Produto", w: 40 }, { h: "Preço", w: 22 }, { h: "Quantidade", w: 24 }, { h: "Moderação", w: 22 }, { h: "Visível", w: 14 }],
      (prods || []).map(p => [pdfDate(p.created_at), p.name, `${pdfMoney(p.price_mzn)} / ${p.unit}`, `${p.quantity ?? "-"} ${p.unit}`, p.moderation_status, p.active ? "Sim" : "Não"]), "Ainda não registou produtos.");
  }
  const sel = profile.role === "agricultor"
    ? `id, status, created_at, paid_at, buyer:profiles!quotations_buyer_id_fkey(full_name, company_name), quotation_items(quantity, unit, product:products(name)), quotation_totals(total_mzn)`
    : `id, status, created_at, paid_at, farmer:profiles!quotations_farmer_id_fkey(full_name, company_name), quotation_items(quantity, unit, product:products(name)), quotation_totals(total_mzn), quotation_refunds(status, amount_mzn)`;
  const { data: qs, error: e2 } = await app.from("quotations").select(sel).order("created_at", { ascending: false }).limit(300);
  if (e2) throw e2;
  const who = q => { const p = profile.role === "agricultor" ? q.buyer : q.farmer; return p ? (p.company_name || p.full_name) : "-"; };
  const items = q => (q.quotation_items || []).map(i => `${i.product?.name || "Produto"} (${i.quantity} ${i.unit})`).join("; ");
  pdfSection(st, `Cotações (${(qs || []).length})`);
  pdfTable(st, [{ h: "Data", w: 15 }, { h: profile.role === "agricultor" ? "Comprador" : "Agricultor", w: 28 }, { h: "Produtos", w: 44 }, { h: "Total", w: 22 }, { h: "Estado", w: 18 }, { h: "Pago em", w: 15 }],
    (qs || []).map(q => [pdfDate(q.created_at), who(q), items(q), pdfMoney(pdfOne(q.quotation_totals)?.total_mzn), label(q.status), pdfDate(q.paid_at)]), "Ainda não tem cotações.");
  if (profile.role === "comprador") {
    const refunds = (qs || []).flatMap(q => (q.quotation_refunds || []).map(r => [pdfDate(q.created_at), who(q), pdfMoney(r.amount_mzn), r.status]));
    pdfSection(st, `Reembolsos (${refunds.length})`);
    pdfTable(st, [{ h: "Cotação de", w: 20 }, { h: "Agricultor", w: 40 }, { h: "Valor", w: 25 }, { h: "Estado", w: 25 }], refunds, "Sem reembolsos.");
  }
  pdfSave(st, pdfFileName("relatorio-actividade"));
}

async function reportPayments() {
  const st = pdfStart("Relatório de mensalidade e pagamentos");
  await pdfIdentity(st);
  const { data, error } = await app.from("payments")
    .select("method, reference, submitted_amount, confirmed_amount, status, starts_at, ends_at, created_at").eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  pdfSection(st, `Pagamentos de mensalidade (${(data || []).length})`);
  pdfTable(st, [{ h: "Data", w: 15 }, { h: "Método", w: 16 }, { h: "Referência", w: 28 }, { h: "Valor", w: 20 }, { h: "Estado", w: 18 }, { h: "Período", w: 32 }],
    (data || []).map(p => [pdfDate(p.created_at), METHOD_LABEL[p.method] || p.method, p.reference, pdfMoney(p.confirmed_amount ?? p.submitted_amount), p.status,
      p.starts_at ? `${pdfDate(p.starts_at)} a ${pdfDate(p.ends_at)}` : "-"]), "Ainda não há pagamentos.");
  pdfSave(st, pdfFileName("relatorio-mensalidade"));
}

async function reportMyData() {
  const uid = session.user.id;
  const st = pdfStart("Relatório dos meus dados");
  await pdfIdentity(st);
  pdfSection(st, "Perfil");
  pdfPairs(st, [["Telefone", profile.phone], ["Província", profile.province], ["Distrito", profile.district], ["Localidade", profile.locality],
    ["Estado da conta", profile.status], ["Verificado", profile.verified ? "Sim" : "Não"]]);
  const [terms, consents, reqs] = await Promise.all([
    app.from("terms_acceptances").select("*").eq("user_id", uid).limit(20),
    app.from("consents").select("kind, granted, created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(20),
    app.from("data_requests").select("kind, status, created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(20)
  ]);
  pdfSection(st, "Termos aceites");
  pdfTable(st, [{ h: "Versão", w: 20 }, { h: "Data", w: 30 }], (terms.data || []).map(t => [t.terms_version || t.version || "-", pdfDate(t.accepted_at || t.created_at)]), "Sem registos.");
  pdfSection(st, "Consentimentos");
  pdfTable(st, [{ h: "Tipo", w: 30 }, { h: "Decisão", w: 20 }, { h: "Data", w: 25 }], (consents.data || []).map(c => [c.kind === "marketing" ? "Marketing" : c.kind, c.granted ? "Autorizou" : "Retirou", pdfDate(c.created_at)]), "Sem consentimentos registados.");
  pdfSection(st, "Pedidos de dados");
  pdfTable(st, [{ h: "Pedido", w: 40 }, { h: "Estado", w: 25 }, { h: "Data", w: 25 }], (reqs.data || []).map(r => [DR_LABEL[r.kind] || r.kind, DR_STATUS[r.status] || r.status, pdfDate(r.created_at)]), "Sem pedidos.");
  pdfSave(st, pdfFileName("meus-dados"));
}

function reportsViewHtml() {
  return `
    <p class="mu">Descarregue em PDF o resumo da sua actividade. <b>Os relatórios estão sempre disponíveis, mesmo com a mensalidade vencida.</b></p>
    <div class="grid wide">
      <article class="card"><h3>Actividade</h3><p class="mu">${profile.role === "agricultor" ? "Produtos e cotações." : "Cotações, pagamentos e reembolsos."}</p>
        <button class="btn" type="button" data-report="activity">Descarregar PDF</button></article>
      <article class="card"><h3>Mensalidade e pagamentos</h3><p class="mu">Histórico dos pagamentos e períodos.</p>
        <button class="btn" type="button" data-report="payments">Descarregar PDF</button></article>
      <article class="card"><h3>Os meus dados</h3><p class="mu">Perfil, termos aceites, consentimentos e pedidos.</p>
        <button class="btn" type="button" data-report="data">Descarregar PDF</button></article>
    </div>`;
}

document.addEventListener("click", async e => {
  const b = e.target.closest && e.target.closest("[data-report]");
  if (!b || b.disabled) return;
  e.preventDefault();
  const run = { activity: reportActivity, payments: reportPayments, data: reportMyData }[b.dataset.report];
  if (!run) return;
  const label = b.textContent;
  b.disabled = true; b.textContent = "A preparar…";
  try { await run(); } catch (err) { showError(err); }
  b.disabled = false; b.textContent = label;
});
