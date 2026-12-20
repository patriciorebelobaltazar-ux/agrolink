/* AgroLink: consentimento de cookies e de conteúdos de terceiros.
   - Essencial (sessão, segurança, rascunhos guardados no próprio aparelho): sempre activo, não precisa de consentimento.
   - Opcional: mapa do Google Maps (terceiro). Fica BLOQUEADO até o utilizador aceitar.
   - Não há publicidade, análise de audiência (analytics) nem pixels de rastreamento. Se algum dia forem adicionados,
     têm de entrar em CONSENT_CATEGORIES e só carregar depois de consentGranted("<categoria>") devolver true.
   - A chave de armazenamento NÃO começa por "agrolink:" para não ser apagada ao terminar sessão (é a prova da escolha). */
"use strict";

const CONSENT_KEY = "cmp-agrolink-v1";
const CONSENT_CATEGORIES = {
  maps: {
    label: "Mapa (Google Maps)",
    text: "Mostra o mapa na página «Contactos e localização». Ao carregar, o Google recebe o seu endereço IP e dados do navegador e pode definir cookies. Fica desligado até aceitar."
  }
};

function consentRead() {
  try {
    const s = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    return s && s.v === 1 ? s : null;
  } catch (_) { return null; }
}

function consentWrite(choices) {
  const state = { v: 1, at: new Date().toISOString(), policy: SITE.privacyVersion };
  Object.keys(CONSENT_CATEGORIES).forEach(k => { state[k] = !!choices[k]; });
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify(state)); } catch (_) { /* sem armazenamento: a escolha vale só nesta página */ consentMemory = state; }
  document.dispatchEvent(new CustomEvent("consentchange", { detail: state }));
}
let consentMemory = null;

function consentGranted(category) {
  const s = consentRead() || consentMemory;
  return !!(s && s[category] === true);
}

function closeConsentUi() {
  document.getElementById("consent-banner")?.remove();
  document.getElementById("consent-dialog")?.remove();
}

function showConsentBanner() {
  if (document.getElementById("consent-banner") || consentRead()) return;
  const el = document.createElement("section");
  el.id = "consent-banner";
  el.className = "consent-banner";
  el.setAttribute("aria-label", "Cookies e privacidade");
  el.innerHTML = `
    <div class="consent-text">
      <strong>A sua privacidade</strong>
      <p>Usamos só o armazenamento essencial para a sessão e para guardar rascunhos no seu aparelho. Não usamos publicidade nem análise de audiência.
      O mapa de contactos (Google Maps) só carrega se o permitir. Pode mudar de ideias a qualquer momento em «Preferências de cookies», no fim da página.
      <a href="#" data-legal="cookies">Saber mais</a></p>
    </div>
    <div class="consent-actions">
      <button type="button" class="btn" data-consent="accept-all">Aceitar tudo</button>
      <button type="button" class="btn" data-consent="reject-all">Rejeitar opcionais</button>
      <button type="button" class="btn o" data-consent="customize">Personalizar</button>
    </div>`;
  const skip = document.querySelector(".skip-link");
  if (skip) skip.after(el); else document.body.prepend(el);
}

function openConsentSettings() {
  document.getElementById("consent-dialog")?.remove();
  const s = consentRead() || consentMemory || {};
  const box = document.createElement("div");
  box.className = "modal";
  box.id = "consent-dialog";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "consent-title");
  box.innerHTML = `<div class="modal-card"><button class="lb-close" type="button" aria-label="Fechar" data-consent="close">✕</button>
    <div class="legal"><h2 id="consent-title">Preferências de cookies</h2>
    <p>Escolha o que permite. A sua escolha fica guardada neste aparelho e pode ser alterada aqui a qualquer momento.</p>
    <div class="card"><label class="check"><input type="checkbox" checked disabled><span><b>Essencial</b> (sempre activo)<br>
      <span class="mu">Mantém a sua sessão iniciada, protege a conta e guarda rascunhos de formulários no seu aparelho. Sem isto o site não funciona.</span></span></label></div>
    ${Object.entries(CONSENT_CATEGORIES).map(([k, c]) => `
    <div class="card"><label class="check"><input type="checkbox" id="consent-${k}" ${s[k] ? "checked" : ""}><span><b>${c.label}</b><br><span class="mu">${c.text}</span></span></label></div>`).join("")}
    <div class="actions"><button type="button" class="btn" data-consent="save">Guardar escolhas</button>
    <button type="button" class="btn o" data-consent="reject-all">Rejeitar opcionais</button></div></div></div>`;
  document.body.appendChild(box);
  box.querySelector("#consent-maps")?.focus();
}

document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-consent]");
  if (!b) return;
  e.preventDefault();
  const all = v => Object.fromEntries(Object.keys(CONSENT_CATEGORIES).map(k => [k, v]));
  switch (b.dataset.consent) {
    case "accept-all": consentWrite(all(true)); closeConsentUi(); break;
    case "reject-all": consentWrite(all(false)); closeConsentUi(); break;
    case "customize": case "open": openConsentSettings(); break;
    case "accept-maps": consentWrite({ ...(consentRead() || {}), maps: true }); closeConsentUi(); break;
    case "save": {
      const choices = {};
      Object.keys(CONSENT_CATEGORIES).forEach(k => { choices[k] = !!document.getElementById("consent-" + k)?.checked; });
      consentWrite(choices); closeConsentUi(); break;
    }
    case "close": document.getElementById("consent-dialog")?.remove(); break;
  }
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") document.getElementById("consent-dialog")?.remove();
});

document.addEventListener("DOMContentLoaded", showConsentBanner);
