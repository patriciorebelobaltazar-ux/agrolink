/* AgroLink: componentes visuais (splash, estrelas, galeria, lightbox, imagens, mensagens de erro). */
"use strict";

const AVATAR_FALLBACK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23247A45'/%3E%3Ccircle cx='20' cy='15' r='7' fill='%23fff'/%3E%3Cpath d='M6 40a14 14 0 0 1 28 0z' fill='%23fff'/%3E%3C/svg%3E";

function showSplash() {
  if (document.getElementById("splash")) return;
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = document.createElement("div");
  el.id = "splash";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "AgroLink Moçambique");
  el.innerHTML = `<img src="img/logo.webp" alt="" width="640" height="427"><p class="splash-tag">Ligamos produtores agrícolas a compradores</p>`;
  document.body.appendChild(el);
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 500); };
  el.addEventListener("click", close);
  setTimeout(close, reduced ? 700 : 2400);
}

function friendly(error) {
  const m = String((error && error.message) || error || "");
  const code = String((error && error.code) || "");
  const map = [
    [/invalid login credentials/i, "E-mail ou palavra-passe incorrectos."],
    [/email not confirmed/i, "Confirme o seu e-mail antes de entrar (verifique a caixa de entrada e o spam)."],
    [/already registered|already been registered/i, "Já existe uma conta com este e-mail. Use «Esqueci a palavra-passe» se necessário."],
    [/rate limit|too many|over_.*_rate_limit/i, "Demasiados pedidos. Aguarde alguns minutos e tente de novo."],
    [/password should be at least|weak.?password|password is known to be weak/i, "A palavra-passe é demasiado fraca. Use pelo menos 10 caracteres e evite palavras-passe comuns."],
    [/same password|different from the old/i, "A nova palavra-passe tem de ser diferente da anterior."],
    [/row-level security|permission denied/i, "Não tem permissão para esta operação."],
    [/jwt expired|invalid jwt|refresh token/i, "A sessão expirou. Entre novamente."],
    [/failed to fetch|networkerror|load failed/i, "Sem ligação à internet. Verifique a rede e tente de novo."]
  ];
  for (const [re, text] of map) if (re.test(m)) return text;
  // Erros de base de dados por código (nunca mostrar nomes de tabelas, colunas ou restrições).
  const byCode = {
    "23505": "Já existe um registo igual.",
    "23503": "Esta operação refere um registo que já não existe.",
    "23514": "Um dos valores indicados não é válido.",
    "22003": "Um dos valores indicados é demasiado grande.",
    "22P02": "Um dos valores indicados não tem o formato correcto.",
    "42501": "Não tem permissão para esta operação.",
    "PGRST116": "Registo não encontrado ou sem permissão para o consultar.",
    "PGRST301": "A sessão expirou. Entre novamente."
  };
  if (byCode[code]) return byCode[code];
  // Mensagens escritas de propósito pelas funções do servidor (raise exception) são para o utilizador.
  if (code === "P0001" && m) return m;
  // Restantes erros técnicos (PostgREST, Auth, Storage, Functions): registar na consola e esconder o detalhe.
  const technical = !!code || (error && (error.status || /^(Auth|Postgrest|Storage|Functions)/.test(error.name || "")));
  if (technical) {
    console.error("[AgroLink]", error);
    return "Não foi possível concluir a operação. Tente de novo; se persistir, contacte a assistência.";
  }
  return m || "Ocorreu um erro inesperado.";
}

function stars(avg, count) {
  const n = Number(count) || 0;
  if (!n) return `<span class="mu">Sem avaliações</span>`;
  const a = Math.max(0, Math.min(5, Number(avg) || 0));
  return `<span class="stars" role="img" aria-label="${a.toFixed(1)} de 5 estrelas" style="--p:${(a / 5 * 100).toFixed(0)}%"></span> <span class="mu">${a.toFixed(1)} (${n})</span>`;
}

function badge(verified) {
  return verified
    ? `<span class="badge ok" title="Identidade conferida pela administração">✔ Verificado</span>`
    : `<span class="badge" title="Ainda não verificado">Por verificar</span>`;
}

function publicUrl(bucket, path) {
  return path ? app.storage.from(bucket).getPublicUrl(path).data.publicUrl : "";
}
const avatarUrl = path => (path ? publicUrl("avatars", path) : AVATAR_FALLBACK);

function galleryHtml(images, label) {
  const paths = [...(images || [])]
    .sort((a, b) => ((a && a.sort_order) || 0) - ((b && b.sort_order) || 0))
    .map(i => (typeof i === "string" ? i : i.storage_path));
  if (!paths.length) return `<div class="gallery empty" aria-hidden="true">Sem fotografia</div>`;
  return `<div class="gallery" data-count="${paths.length}">${paths.map((p, i) =>
    `<img class="gimg" src="${esc(publicUrl("product-images", p))}" alt="${esc(label ? label + ": " : "")}fotografia ${i + 1} de ${paths.length}. Prima Enter para ampliar" tabindex="0" role="button" loading="lazy" decoding="async" data-i="${i}">`
  ).join("")}</div>`;
}


/* Teclado: prende o foco dentro de uma janela e devolve-o a quem a abriu quando fecha. */
function trapFocus(box, focusEl) {
  const opener = document.activeElement;
  const sel = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const onKey = e => {
    if (e.key !== "Tab" || !box.isConnected) return;
    const items = [...box.querySelectorAll(sel)].filter(x => x.offsetParent !== null);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener("keydown", onKey);
  const obs = new MutationObserver(() => {
    if (!box.isConnected) { obs.disconnect(); document.removeEventListener("keydown", onKey); if (opener && opener.isConnected) opener.focus(); }
  });
  obs.observe(document.body, { childList: true });
  const target = focusEl || box.querySelector(sel);
  if (target) target.focus();
}

/* Conteúdo gerado por IA tem de ser sempre identificado (usar em qualquer resposta/texto de IA). */
function aiBadge() {
  return `<span class="badge ai" title="Este conteúdo foi gerado por inteligência artificial e pode conter erros">Gerado por IA</span>`;
}

function openLightbox(urls, index) {
  let i = index || 0;
  const box = document.createElement("div");
  box.className = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Fotografia ampliada");
  const draw = () => {
    box.innerHTML = `<button class="lb-close" aria-label="Fechar">✕</button>` +
      (urls.length > 1 ? `<button class="lb-prev" aria-label="Anterior">‹</button><button class="lb-next" aria-label="Seguinte">›</button>` : "") +
      `<img src="${esc(urls[i])}" alt="Fotografia ${i + 1} de ${urls.length}, ampliada"><p class="lb-count">${i + 1} / ${urls.length}</p>`;
  };
  const step = d => { i = (i + d + urls.length) % urls.length; draw(); box.querySelector(d > 0 ? ".lb-next" : ".lb-prev")?.focus(); };
  const key = e => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
  const close = () => { box.remove(); document.removeEventListener("keydown", key); };
  box.addEventListener("click", e => {
    if (e.target === box || e.target.closest(".lb-close")) return close();
    if (e.target.closest(".lb-next")) step(1);
    if (e.target.closest(".lb-prev")) step(-1);
  });
  document.addEventListener("keydown", key);
  draw();
  document.body.appendChild(box);
  trapFocus(box, box.querySelector(".lb-close"));
}

/* Reduz e corrige a orientação da fotografia antes do envio (carrega mais depressa e vê-se bem). */
async function prepareImage(file, max = 1280) {
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (e) {
    source = await new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => no(new Error("Não foi possível ler a fotografia."));
      im.src = URL.createObjectURL(file);
    });
  }
  const k = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * k);
  canvas.height = Math.round(source.height * k);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.82));
  if (!blob) throw new Error("Não foi possível preparar a fotografia.");
  return blob;
}

function openLegal(kind) {
  const html = { terms: termsHtml, privacy: privacyHtml, copyright: copyrightHtml, refund: refundHtml, cookies: cookiesHtml, subprocessors: subprocessorsHtml }[kind];
  if (!html) return;
  document.querySelectorAll(".modal[data-legal-modal]").forEach(m => m.remove());
  const box = document.createElement("div");
  box.className = "modal";
  box.setAttribute("data-legal-modal", kind);
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Informação legal");
  box.innerHTML = `<div class="modal-card"><button class="lb-close" type="button" aria-label="Fechar">✕</button>${html()}</div>`;
  box.addEventListener("click", e => { if (e.target === box || e.target.closest(".lb-close")) box.remove(); });
  document.body.appendChild(box);
  trapFocus(box, box.querySelector(".lb-close"));
}

document.addEventListener("click", e => {
  const img = e.target.closest && e.target.closest(".gimg");
  if (img) openLightbox([...img.parentElement.querySelectorAll(".gimg")].map(x => x.src), Number(img.dataset.i) || 0);
});

/* Estrelas sem o texto da média (para uma avaliação individual). */
function starsOnly(rating) {
  const a = Math.max(0, Math.min(5, Number(rating) || 0));
  return `<span class="stars" role="img" aria-label="${a} de 5 estrelas" style="--p:${(a / 5 * 100).toFixed(0)}%"></span>`;
}

/* Janela de confirmação (devolve true/false). */
function confirmDialog(message, confirmLabel = "Confirmar", cancelLabel = "Cancelar") {
  return new Promise(resolve => {
    const box = document.createElement("div");
    box.className = "modal";
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    box.innerHTML = `<div class="modal-card confirm"><p>${esc(message)}</p>
      <div class="actions"><button type="button" class="btn o" data-r="0">${esc(cancelLabel)}</button>
      <button type="button" class="btn" data-r="1">${esc(confirmLabel)}</button></div></div>`;
    const key = e => { if (e.key === "Escape") done(false); };
    const done = value => { box.remove(); document.removeEventListener("keydown", key); resolve(value); };
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-r]");
      if (b) done(b.dataset.r === "1"); else if (e.target === box) done(false);
    });
    document.addEventListener("keydown", key);
    document.body.appendChild(box);
    trapFocus(box, box.querySelector('[data-r="0"]'));
  });
}

/* Escape fecha a janela do topo (excepto as bloqueadas, p. ex. aceitação obrigatória de Termos). */
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const open = [...document.querySelectorAll(".modal")];
  const top = open[open.length - 1];
  if (top && !top.hasAttribute("data-locked") && top.getAttribute("role") !== "alertdialog") top.remove();
});
