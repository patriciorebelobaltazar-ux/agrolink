/* AgroLink: direitos de privacidade do utilizador (acesso, correcção, eliminação, portabilidade, encerramento de conta),
   consentimento de marketing e área de administração dos pedidos.
   Depende da migração supabase/20261218_v20_conformidade_privacidade.sql. */
"use strict";

const DR_LABEL = {
  acesso: "Acesso aos meus dados", correccao: "Correcção de dados", eliminacao: "Eliminação dos meus dados",
  portabilidade: "Cópia portátil dos dados", retirar_consentimento: "Retirar consentimento", cancelamento: "Encerrar a conta"
};
const DR_STATUS = { recebido: "Recebido", em_analise: "Em análise", concluido: "Concluído", recusado: "Recusado" };
const privDate = d => (d ? new Date(d).toLocaleDateString("pt-MZ") : "—");

async function myConsentState() {
  const { data, error } = await app.from("consents").select("kind, granted, created_at")
    .eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(20);
  if (error) return { marketing: false, error };
  const last = {};
  (data || []).forEach(c => { if (!(c.kind in last)) last[c.kind] = c; });
  return { marketing: !!last.marketing?.granted, at: last.marketing?.created_at };
}

/* Chamado depois do início de sessão: se o utilizador marcou «marketing» no registo, regista o consentimento (uma só vez). */
async function syncSignupConsent() {
  try {
    const meta = session?.user?.user_metadata || {};
    if (meta.marketing_optin !== true) return;
    const st = await myConsentState();
    if (st.error || st.at) return; // já existe decisão registada: não sobrepor
    await app.rpc("set_consent", { p_kind: "marketing", p_granted: true, p_source: "registo" });
  } catch (e) { console.error("[AgroLink] consentimento de registo", e); }
}

async function privacyCardHtml() {
  const [consent, reqs] = await Promise.all([
    myConsentState(),
    app.from("data_requests").select("id, kind, status, created_at, due_at, resolution_note").eq("user_id", session.user.id)
      .order("created_at", { ascending: false }).limit(20)
  ]);
  const r = SITE.retention;
  const list = (reqs.data || []).map(x => `<li><b>${esc(DR_LABEL[x.kind] || x.kind)}</b> · ${esc(DR_STATUS[x.status] || x.status)} · pedido em ${privDate(x.created_at)}${["recebido", "em_analise"].includes(x.status) ? ` · resposta até ${privDate(x.due_at)}` : ""}${x.resolution_note ? `<br><span class="mu">${esc(x.resolution_note)}</span>` : ""}</li>`).join("");
  const btn = (k, label) => `<button class="btn o" type="button" data-priv="request" data-kind="${k}">${label}</button>`;
  return `
    <div class="card" style="max-width:720px">
      <h3>Comunicações de marketing</h3>
      <label class="check"><input type="checkbox" id="priv-marketing" data-priv="marketing" ${consent.marketing ? "checked" : ""}>
        <span>Quero receber novidades da AgroLink por e-mail. <span class="mu">É opcional e independente dos Termos de Uso. Pode retirar a qualquer momento. As mensagens de serviço (pagamentos, cotações, avisos) continuam a ser enviadas.</span></span></label>
      <p class="mu" id="priv-marketing-status" role="status" aria-live="polite"></p>
    </div>
    <div class="card" style="max-width:720px">
      <h3>Os meus dados</h3>
      <p>Tem direito a aceder, corrigir, descarregar e pedir a eliminação dos seus dados. Respondemos no prazo máximo de 30 dias.</p>
      <div class="actions">
        <button class="btn" type="button" data-report="data">Descarregar os meus dados (PDF)</button>
        ${btn("acesso", "Pedir acesso completo")}
        ${btn("correccao", "Pedir correcção")}
        ${btn("eliminacao", "Pedir eliminação")}
      </div>
      <h4>Os meus pedidos</h4>
      ${list ? `<ul>${list}</ul>` : `<p class="mu">Ainda não fez pedidos.</p>`}
      <h4>Quanto tempo guardamos os dados</h4>
      <p class="mu">Conta encerrada: ${monthsLabel(r.accountAfterClosureMonths)}. Conta sem actividade: ${monthsLabel(r.inactiveAccountMonths)} (avisamos antes). Registos de pagamentos: ${r.financialRecordsYears} anos. Documento de identificação: ${monthsLabel(r.identityDocsMonthsAfterVerify)} após a verificação.
        <a href="#" data-legal="privacy">Ver tabela completa</a>.</p>
      <p><b>Revisão anual:</b> uma vez por ano peça-nos para confirmar que os seus dados continuam correctos. <button class="link" type="button" data-tab="perfil" data-view="account">Rever o meu perfil</button></p>
    </div>
    <div class="card" style="max-width:720px">
      <h3>Encerrar conta</h3>
      <p>Pode encerrar a conta quando quiser, sem penalização. A mensalidade não renova automaticamente.</p>
      <button class="btn btn-logout" type="button" data-priv="request" data-kind="cancelamento">Encerrar a minha conta</button>
    </div>
    <p style="max-width:720px"><a href="#" data-legal="subprocessors">Subcontratantes</a> · <a href="#" data-legal="cookies">Política de Cookies</a> · <a href="#" data-legal="refund">Política de Reembolso</a> · <button class="link" type="button" data-consent="open">Preferências de cookies</button></p>`;
}

async function createDataRequest(kind) {
  const label = DR_LABEL[kind] || kind;
  const msg = kind === "cancelamento"
    ? "Quer encerrar a sua conta? Registamos o pedido já e tratamo-lo no prazo máximo de 30 dias. Os dados que a lei obriga a guardar mantêm-se pelo prazo legal."
    : kind === "eliminacao"
      ? "Quer pedir a eliminação dos seus dados? Os dados que a lei obriga a guardar (por exemplo registos de pagamentos) mantêm-se pelo prazo legal."
      : `Registar o pedido «${label}»?`;
  if (!(await confirmDialog(msg, "Registar pedido"))) return;
  const { error } = await app.rpc("request_data_action", { p_kind: kind, p_details: null });
  if (error) return showError(error);
  await renderView("account");
  showNotice(`Pedido registado: ${label}. Responderemos no prazo máximo de 30 dias.`);
}

async function setMarketingConsent(checkbox) {
  const status = document.getElementById("priv-marketing-status");
  const want = checkbox.checked;
  checkbox.disabled = true;
  const { error } = await app.rpc("set_consent", { p_kind: "marketing", p_granted: want, p_source: "conta" });
  checkbox.disabled = false;
  if (error) { checkbox.checked = !want; return showError(error); }
  if (status) status.textContent = want ? "Consentimento de marketing guardado." : "Consentimento retirado. Não receberá mais comunicações de marketing.";
}

document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-priv]");
  if (!b) return;
  e.preventDefault();
  const k = b.dataset.priv;
  if (k === "request") createDataRequest(b.dataset.kind).catch(showError);
  else if (k === "resolve") resolveDataRequest(b.dataset.id, b.dataset.status).catch(showError);
  else if (k === "marketing-csv") exportMarketingList().catch(showError);
});
document.addEventListener("change", e => {
  if (e.target?.dataset?.priv === "marketing") setMarketingConsent(e.target);
});

/* ---- Administração: pedidos de dados e lista de marketing (só quem deu consentimento) ---- */
async function dataRequestsAdminView() {
  const { data, error } = await app.rpc("admin_list_data_requests");
  if (error) throw error;
  const rows = (data || []).map(x => {
    const late = ["recebido", "em_analise"].includes(x.status) && new Date(x.due_at) < new Date();
    return `<article class="card"><p><b>${esc(DR_LABEL[x.kind] || x.kind)}</b> · ${esc(DR_STATUS[x.status] || x.status)} ${late ? '<span class="badge late">Prazo ultrapassado</span>' : ""}</p>
      <p>${esc(x.full_name || "")} · ${esc(x.email || "")}</p>
      <p class="mu">Pedido em ${privDate(x.created_at)} · prazo ${privDate(x.due_at)}${x.details ? " · " + esc(x.details) : ""}</p>
      ${["recebido", "em_analise"].includes(x.status) ? `<div class="actions">
        <button class="btn o" type="button" data-priv="resolve" data-id="${esc(x.id)}" data-status="em_analise">Marcar em análise</button>
        <button class="btn" type="button" data-priv="resolve" data-id="${esc(x.id)}" data-status="concluido">Concluir</button>
        <button class="btn o" type="button" data-priv="resolve" data-id="${esc(x.id)}" data-status="recusado">Recusar</button></div>` : ""}</article>`;
  }).join("");
  return `<h2>Pedidos de dados e marketing</h2>
    <p class="mu">Pedidos de acesso, correcção, eliminação e encerramento. Prazo de resposta: 30 dias.</p>
    <p><button class="btn o" type="button" data-priv="marketing-csv">Descarregar lista de marketing (só quem consentiu)</button></p>
    <div id="notice"></div><div class="grid wide">${rows || '<p class="mu">Não há pedidos.</p>'}</div>`;
}

async function resolveDataRequest(id, status) {
  let note = null;
  if (status === "concluido" || status === "recusado") {
    note = null; // a nota é opcional (pode ser acrescentada na base de dados)
  }
  const { error } = await app.rpc("admin_resolve_data_request", { p_id: id, p_status: status, p_note: note });
  if (error) return showError(error);
  await renderView("datareq");
}

async function exportMarketingList() {
  const { data, error } = await app.rpc("admin_marketing_list");
  if (error) throw error;
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "email,nome,tipo_de_conta,consentimento_em\n" + (data || []).map(r => [r.email, r.full_name, r.role, r.consented_at].map(q).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "agrolink-lista-marketing.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---- Teclado: separadores (setas, Home, End) ---- */
document.addEventListener("keydown", e => {
  const t = e.target;
  if (!t || t.getAttribute?.("role") !== "tab") return;
  const tabs = [...t.parentElement.querySelectorAll('[role="tab"]')];
  const i = tabs.indexOf(t);
  let n = -1;
  if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
  else if (e.key === "ArrowLeft") n = (i - 1 + tabs.length) % tabs.length;
  else if (e.key === "Home") n = 0;
  else if (e.key === "End") n = tabs.length - 1;
  if (n < 0) return;
  e.preventDefault();
  tabs[n].focus();
});
