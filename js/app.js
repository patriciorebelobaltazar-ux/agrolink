
/* AgroLink Moçambique — V19.1.5
   Aplicação principal — Supabase, autenticação, perfis,
   catálogo, produtos, fotografias e moderação administrativa.

   Segurança:
   - Utilizar apenas URL e chave publishable no frontend.
   - Nunca colocar sb_secret ou service_role no frontend.
   - A autorização administrativa é verificada no servidor.
*/

"use strict";

// ======================================================
// 1. CONFIGURAÇÃO SUPABASE
// ======================================================

const SUPABASE_URL =
  "https://neukdxoiundrekaorheh.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_r2-W8HMfdFZ-AyLcMTGRSA_FvaK9hKs";

const app = window.supabase?.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

// ======================================================
// 2. VARIÁVEIS E FUNÇÕES GLOBAIS
// ======================================================

const $ = selector => document.querySelector(selector);

const esc = value =>
  String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));

let session = null;
let profile = null;
let currentView = "account";
let busy = false;
let adminOwnerState = null;
let adminPermissions = null;      // null = desconhecido (mostra tudo; o servidor é quem decide)
let adminPermsChecked = false;

/* Que permissões administrativas abrem cada área. O servidor aplica as mesmas regras (migração V19.1.5);
   aqui serve só para não mostrar menus que dariam erro. */
const ADMIN_VIEW_PERMS = {
  admin: ["moderate_products"],
  users: ["view_users", "manage_farmers", "manage_buyers", "manage_verification"],
  reviews: ["moderate_reviews"],
  payments: ["manage_payments", "manage_subscriptions"],
  qpay: ["manage_quotation_payments"],
  refunds: ["manage_refunds"],
  tariffs: ["manage_quotation_payments"],
  "support-admin": ["view_support_tickets"]
};
function adminCan(view) {
  const needed = ADMIN_VIEW_PERMS[view];
  if (!needed || adminOwnerState === true || !Array.isArray(adminPermissions)) return true;
  return needed.some(p => adminPermissions.includes(p));
}
let adminInviteCompleting = false;
let profileLoading = null;        // evita carregar o perfil (e abrir os Termos) duas vezes em simultâneo
let lastUserId = null;

// Política mínima de palavra-passe (o servidor Supabase deve exigir o mesmo ou mais: ver relatório).
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 72;
const COMMON_PASSWORDS = new Set(["1234567890", "0123456789", "password12", "password123", "qwertyuiop", "agrolink123", "agrolink2026", "mocambique1", "moçambique1", "aaaaaaaaaa", "1111111111"]);
function passwordProblem(password, email = "") {
  if (password.length < PASSWORD_MIN) return `A palavra-passe deve ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `A palavra-passe não pode ter mais de ${PASSWORD_MAX} caracteres.`;
  if (COMMON_PASSWORDS.has(password.toLowerCase()) || /^(.)\1+$/.test(password)) return "Essa palavra-passe é demasiado comum. Escolha outra.";
  const local = String(email).split("@")[0].toLowerCase();
  if (local.length >= 4 && password.toLowerCase().includes(local)) return "A palavra-passe não deve conter o seu e-mail.";
  return "";
}

// Limita tentativas de login repetidas neste dispositivo (a protecção real é a do servidor).
const loginGuard = { fails: 0, until: 0 };

// Contas por validar podem concluir o onboarding, mas não realizar operações comerciais.
function isPendingAccount() { return profile?.status === "por_validar"; }
/* Estado da mensalidade (calculado no servidor): "activa" | "por_pagar" | "vencida". Administradores: null. */
let membershipState = null;
async function refreshMembership() {
  if (!profile || profile.role === "administrador") { membershipState = null; return; }
  const { data, error } = await app.rpc("my_membership");
  membershipState = error ? membershipState : (data?.state || null);
}
const membershipExpired = () => membershipState === "vencida";

function requireActiveAccount(action = "esta operação") {
  if (profile?.status === "ativo" && membershipExpired()) {
    showError(new Error(`A sua mensalidade está vencida: só pode rever as suas informações e descarregar relatórios em PDF. Renove a mensalidade para poder ${action}.`));
    return false;
  }
  if (profile?.status === "ativo") return true;
  showError(new Error(isPendingAccount()
    ? `A sua conta aguarda validação. Poderá realizar ${action} depois da aprovação.`
    : "A sua conta não está autorizada a realizar esta operação."));
  return false;
}

const ROLE_LABEL = {
  agricultor: "Agricultor",
  comprador: "Comprador",
  administrador: "Administrador"
};

const PROVINCES = [
  "Cabo Delgado",
  "Niassa",
  "Nampula",
  "Zambézia",
  "Tete",
  "Manica",
  "Sofala",
  "Inhambane",
  "Gaza",
  "Maputo",
  "Maputo Cidade"
];


let recoveryMode = false;
let viewParam = null;
let settings = {};
let accountTab = "perfil";
let productsTab = "upload";
let payFilter = { status: "", method: "" };
let paymentsCache = [];
let productsCache = [];
let categoriesCache = [];
let catalogItems = [];
let directoryItems = [];
let contactMap = {};
const PROFILE_FIELDS = "id, role, status, full_name, company_name, phone, province, district, locality, avatar_path, verified";
const PUBLIC_VIEWS = ["catalog", "login", "signup", "forgot", "recovery", "contacts"];
// ======================================================
// 3. MENSAGENS
// ======================================================

function showError(error) {
  const message = friendly(error);

  const target = $("#notice");

  if (target) {
    target.innerHTML = `
      <div class="demo" role="alert">
        ${esc(message)}
      </div>
    `;
  } else {
    $("#app")?.insertAdjacentHTML(
      "afterbegin",
      `<div class="demo" role="alert">${esc(message)}</div>`
    );
  }
}

function showNotice(message) {
  const target = $("#notice");

  if (target) {
    target.innerHTML = `
      <div class="demo">${esc(message)}</div>
    `;
  }
}

function showProductMessage(message, isError = false) {
  const target = $("#product-notice");

  if (target) {
    target.innerHTML = `
      <div class="demo" ${isError ? 'role="alert"' : ""}>
        ${esc(message)}
      </div>
    `;
  }
}

function showAdminMessage(message, isError = false) {
  const target = $("#admin-notice");

  if (target) {
    target.innerHTML = `
      <div class="demo" ${isError ? 'role="alert"' : ""}>
        ${esc(message)}
      </div>
    `;
  } else {
    $("#app")?.insertAdjacentHTML(
      "afterbegin",
      `<div class="demo" ${isError ? 'role="alert"' : ""}>
        ${esc(message)}
      </div>`
    );
  }
}

// ======================================================
// 4. NAVEGAÇÃO
// ======================================================

function nav() {
  const element = $("#nav");
  if (!element) return;

  const DIR = ["directory", "Campo dos agricultores e compradores"];
  let links;
  if (!profile) {
    links = [["catalog", "Produtos disponíveis"], ["login", "Entrar"], ["signup", "Criar conta"]];
  } else if (profile.role === "agricultor") {
    links = [["catalog", "Produtos disponíveis"], ["products", "Meus produtos"], DIR, ["support", "Assistência"], ["account", "Minha conta"]];
  } else if (profile.status === "por_validar") {
    links = [["catalog", "Produtos disponíveis"], ["support", "Assistência"], ["account", "Minha conta"]];
  } else if (profile.role === "comprador") {
    links = [["catalog", "Produtos disponíveis"], ["bought", "Meus produtos"], DIR, ["support", "Assistência"], ["account", "Minha conta"]];
  } else if (profile.role === "gestor_agricultores" || profile.role === "gestor_compradores") {
    // O painel próprio dos gestores será ligado na etapa de interface da equipa.
    links = [["catalog", "Produtos disponíveis"], DIR, ["account", "Minha conta"]];
  } else if (profile.role === "administrador") {
    links = [["admin", "Produtos pendentes"], ["users", "Utilizadores"], ["reviews", "Avaliações"], ["payments", "Mensalidades"], ["qpay", "Pagamentos de cotações"], ["refunds", "Reembolsos"], ["tariffs", "Tarifários"],
             ...(adminOwnerState === true ? [["admin-managers", "Gestão de administradores"]] : []),
             ["catalog", "Produtos disponíveis"], DIR, ["support-admin", "Assistência"], ["datareq", "Pedidos de dados"], ["account", "Minha conta"]]
      .filter(([key]) => adminCan(key));
  } else {
    links = [["account", "Minha conta"]];
  }

  element.innerHTML = links.map(([key, label]) => `
    <button type="button" class="${currentView === key ? "on" : ""}" data-view="${key}"${currentView === key ? ' aria-current="page"' : ""}>${label}</button>
  `).join("");
}
// ======================================================
// 5. LOGIN
// ======================================================

function loginView() {
  return renderView("login");
}

function provinceOptions(selected = "") {
  return `<option value="">Seleccione</option>` +
    PROVINCES.map(p => `<option value="${esc(p)}" ${p === selected ? "selected" : ""}>${esc(p)}</option>`).join("");
}

function passwordField(id, attributes = "") {
  return `<div class="password-field"><input id="${id}" type="password" ${attributes}>
    <button class="password-toggle" type="button" data-toggle-password="${id}" aria-label="Mostrar palavra-passe" aria-pressed="false" title="Mostrar palavra-passe">◉</button></div>`;
}

function authView(mode) {
  if (mode === "forgot") {
    return `
      <h2>Recuperar palavra-passe</h2>
      <div class="card narrow">
        <div id="notice"></div>
        <form id="forgot-form">
          <div class="f"><div>
            <label for="email">E-mail da conta</label>
            <input id="email" type="email" autocomplete="username" required>
          </div></div>
          <button class="btn" id="auth-button" type="submit">Enviar ligação de recuperação</button>
          <button class="btn o" type="button" data-view="login">Voltar</button>
        </form>
        <p class="mu">Receberá no e-mail uma ligação para criar uma nova palavra-passe.</p>
      </div>`;
  }

  if (mode === "recovery") {
    return `
      <h2>Nova palavra-passe</h2>
      <div class="card narrow">
        <div id="notice"></div>
        <form id="recovery-form">
          <div class="f">
            <div><label for="new-pass">Nova palavra-passe (mín. 10)</label>
              ${passwordField("new-pass", 'minlength="10" maxlength="72" autocomplete="new-password" required')}</div>
            <div><label for="new-pass2">Repetir palavra-passe</label>
              ${passwordField("new-pass2", 'minlength="10" maxlength="72" autocomplete="new-password" required')}</div>
          </div>
          <button class="btn" id="auth-button" type="submit">Guardar nova palavra-passe</button>
        </form>
      </div>`;
  }

  if (mode === "signup") {
    return `
      <h2>Criar conta</h2>
      <div class="card narrow">
        <div id="notice"></div>
        <form id="signup-form">
          <div class="f">
            <div><label for="s-role">Quero registar-me como</label>
              <select id="s-role" required>
                <option value="">Seleccione</option>
                <option value="agricultor">Agricultor / fornecedor</option>
                <option value="comprador">Comprador (empresa, supermercado, restaurante…)</option>
              </select></div>
            <div><label for="s-name">Nome completo ou da empresa</label>
              <input id="s-name" maxlength="120" required></div>
            <div><label for="s-email">E-mail</label>
              <input id="s-email" type="email" autocomplete="username" required></div>
            <div><label for="s-phone">Telefone / WhatsApp</label>
              <input id="s-phone" maxlength="20" inputmode="tel" placeholder="+258…"></div>
            <div><label for="s-province">Província</label>
              <select id="s-province">${provinceOptions()}</select></div>
            <div><label for="s-district">Distrito</label>
              <input id="s-district" maxlength="80"></div>
            <div><label for="s-pass">Palavra-passe (mín. 10)</label>
              ${passwordField("s-pass", 'minlength="10" maxlength="72" autocomplete="new-password" required')}</div>
            <div><label for="s-pass2">Repetir palavra-passe</label>
              ${passwordField("s-pass2", 'minlength="10" maxlength="72" autocomplete="new-password" required')}</div>
          </div>
          <label class="check">
            <input type="checkbox" id="s-terms" required>
            <span>Li e aceito os <a href="#" data-legal="terms">Termos de Uso</a> e a
            <a href="#" data-legal="privacy">Política de Privacidade</a>. <span class="mu">(obrigatório)</span></span>
          </label>
          <label class="check">
            <input type="checkbox" id="s-marketing">
            <span>Quero receber novidades da AgroLink por e-mail. <span class="mu">(opcional; pode retirar quando quiser; não afecta o seu acesso)</span></span>
          </label>
          <p class="mu">Mensalidade prevista: agricultores ${SITE.fees.agricultor} MT/mês; compradores ${SITE.fees.comprador} MT/mês (confirmada pela administração).</p>
          <button class="btn" id="auth-button" type="submit">Criar conta</button>
          <button class="btn o" type="button" data-view="login">Já tenho conta</button>
        </form>
      </div>`;
  }

  return `
    <h2>Entrar na AgroLink</h2>
    <div class="card narrow">
      <div id="notice"></div>
      <form id="login-form">
        <div class="f">
          <div><label for="email">E-mail</label>
            <input id="email" type="email" autocomplete="username" required></div>
          <div><label for="password">Palavra-passe</label>
            ${passwordField("password", 'autocomplete="current-password" required')}</div>
        </div>
        <button class="btn" id="auth-button" type="submit">Entrar</button>
        <button class="btn o" type="button" data-view="signup">Criar conta</button>
      </form>
      <p><button class="link" type="button" data-view="forgot">Esqueci a palavra-passe</button></p>
    </div>`;
}

async function runAuth(event, label, action) {
  event.preventDefault();
  if (busy) return;
  busy = true;
  const button = $("#auth-button");
  const old = button?.textContent;
  if (button) { button.disabled = true; button.textContent = label; }
  try {
    await action();
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    const b = $("#auth-button");
    if (b) { b.disabled = false; if (old) b.textContent = old; }
  }
}

const doLogin = event => runAuth(event, "A autenticar…", async () => {
  const wait = Math.ceil((loginGuard.until - Date.now()) / 1000);
  if (wait > 0) throw new Error(`Demasiadas tentativas falhadas. Aguarde ${wait} segundos e tente de novo.`);
  const { error } = await app.auth.signInWithPassword({
    email: $("#email").value.trim(),
    password: $("#password").value
  });
  if (error) {
    loginGuard.fails += 1;
    if (loginGuard.fails >= 5) { loginGuard.until = Date.now() + 30000 * Math.min(loginGuard.fails - 4, 10); }
    throw error;
  }
  loginGuard.fails = 0; loginGuard.until = 0;
  const { data } = await app.auth.getSession();
  session = data.session;
  await loadProfile();
});

const doSignup = event => runAuth(event, "A criar conta…", async () => {
  const role = $("#s-role").value;
  const name = $("#s-name").value.trim();
  const phone = $("#s-phone").value.trim();
  const pass = $("#s-pass").value;
  if (!["agricultor", "comprador"].includes(role)) throw new Error("Escolha se é agricultor ou comprador.");
  if (name.length < 2) throw new Error("Indique o seu nome.");
  if (phone && !/^\+?[0-9 ]{7,20}$/.test(phone)) throw new Error("Telefone inválido. Exemplo: +258 84 000 0000.");
  const passIssue = passwordProblem(pass, $("#s-email").value);
  if (passIssue) throw new Error(passIssue);
  if (pass !== $("#s-pass2").value) throw new Error("As palavras-passe não coincidem.");
  if (!$("#s-terms").checked) throw new Error("Tem de aceitar os Termos de Uso e a Política de Privacidade.");

  const { data, error } = await app.auth.signUp({
    email: $("#s-email").value.trim(),
    password: pass,
    options: {
      emailRedirectTo: location.origin + location.pathname,
      data: {
        full_name: name,
        role,
        phone: phone || null,
        province: $("#s-province").value || null,
        district: $("#s-district").value.trim() || null,
        terms_version: SITE.termsVersion,
        privacy_version: SITE.privacyVersion,
        marketing_optin: !!$("#s-marketing")?.checked
      }
    }
  });
  if (error) throw error;
  clearAutoSaveDraft($("#signup-form"));

  if (data.session) {
    session = data.session;
    await loadProfile();
  } else {
    showNotice("Conta criada! Enviámos uma mensagem para o seu e-mail: abra-a e confirme o registo; depois já pode entrar.");
  }
});

const doForgot = event => runAuth(event, "A enviar…", async () => {
  const { error } = await app.auth.resetPasswordForEmail($("#email").value.trim(), {
    redirectTo: location.origin + location.pathname
  });
  if (error) throw error;
  showNotice("Se este e-mail tiver conta, receberá uma ligação para criar uma nova palavra-passe. Verifique também a pasta de spam.");
});

const doRecovery = event => runAuth(event, "A guardar…", async () => {
  const pass = $("#new-pass").value;
  const passIssue = passwordProblem(pass);
  if (passIssue) throw new Error(passIssue);
  if (pass !== $("#new-pass2").value) throw new Error("As palavras-passe não coincidem.");
  const { error } = await app.auth.updateUser({ password: pass });
  if (error) throw error;
  recoveryMode = false;
  history.replaceState(null, "", location.pathname);
  const { data } = await app.auth.getSession();
  session = data.session;
  await loadProfile();
});
// ======================================================
// CONFIGURAÇÕES SEGURAS DA APLICAÇÃO
// A leitura é feita por RPC; utilizadores não recebem SELECT directo
// sobre app_settings. O servidor devolve apenas as chaves permitidas.
// ======================================================

async function loadAppSettings() {
  if (!app) throw new Error("A ligação ao servidor não está disponível.");
  const { data, error } = await app.rpc("get_client_app_settings");
  if (error) throw error;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("O servidor devolveu configurações inválidas.");
  }
  settings = { ...settings, ...data };
  return settings;
}

// ======================================================
// 6. CARREGAR PERFIL
// ======================================================

function loadProfile() {
  // Login manual e evento de autenticação chegam quase em simultâneo: partilham a mesma operação.
  if (profileLoading) return profileLoading;
  profileLoading = loadProfileInner().finally(() => { profileLoading = null; });
  return profileLoading;
}

async function loadProfileInner() {
  if (recoveryMode) return;

  if (!session?.user) {
    profile = null;
    lastUserId = null;
    await renderView("catalog");
    return;
  }

  const { data, error } = await app
    .from("profiles")
    .select(PROFILE_FIELDS)
    .eq("id", session.user.id)
    .single();

  if (error) throw error;
  if (!data) throw new Error("O perfil desta conta não foi encontrado.");

  // Conta administrativa convidada: o destinatário define primeiro a sua palavra-passe.
  if (data.role === "administrador" && data.status === "por_validar") {
    profile = data;
    await renderView("admin-password-setup");
    return;
  }

  if (!["ativo", "por_validar"].includes(data.status)) {
    await app.auth.signOut();
    profile = null;
    session = null;
    loginView();
    showError(new Error(data.status === "suspenso"
      ? "Esta conta está suspensa. Contacte a administração."
      : "O estado desta conta não permite iniciar sessão. Contacte a administração."));
    return;
  }

  profile = data;
  lastUserId = session.user.id;
  adminOwnerState = null;
  adminPermissions = null;
  adminPermsChecked = false;

  try {
    await loadAppSettings();
  } catch (e) {
    console.error("Não foi possível carregar as configurações da aplicação:", e);
    settings = {};
  }

  if (!(await termsAccepted())) {
    const accepted = await termsGate();
    if (!accepted) return;
  }

  syncSignupConsent();

  currentView = profile.status === "por_validar" ? "account"
    : profile.role === "administrador" ? "admin" : "catalog";
  if (profile.status === "por_validar") accountTab = "perfil";
  nav();
  await renderView(currentView);
}
// ======================================================
// 7. TERMINAR SESSÃO
// ======================================================

/* Em dispositivos partilhados não deve ficar nada de uma conta para a seguinte. */
function clearSessionState() {
  profile = null;
  adminOwnerState = null;
  adminPermissions = null;
  adminPermsChecked = false;
  settings = {};
  paymentsCache = []; productsCache = []; catalogItems = []; directoryItems = []; contactMap = {};
  if (typeof qpayCache !== "undefined") { qpayCache = []; refundsCache = []; }
  accountTab = "perfil"; productsTab = "upload"; viewParam = null;
  try {
    Object.keys(localStorage).filter(k => k.startsWith("agrolink:")).forEach(k => localStorage.removeItem(k));
  } catch (_) { /* armazenamento indisponível: nada a limpar */ }
}

async function signOut() {
  const { error } = await app.auth.signOut();

  if (error) {
    showError(error);
    return;
  }
  clearSessionState();
}

// ======================================================
// 8. ÁREA DA CONTA
// ======================================================

async function listDocuments() {
  const { data } = await app.storage
    .from("private-documents")
    .list(session.user.id, { limit: 20, sortBy: { column: "created_at", order: "desc" } });
  return data || [];
}

function documentCard(docs) {
  const front = docs.some(d => /^bi-frente-/i.test(d.name || ""));
  const back = docs.some(d => /^bi-verso-/i.test(d.name || ""));
  const legacy = docs.some(d => /^bi-(?!frente-|verso-)/i.test(d.name || ""));
  return `
    <div class="card" style="max-width:720px">
      <h3>Documento de identificação (B.I.)</h3>
      <p class="mu">Envie obrigatoriamente as duas faces do B.I. Os ficheiros ficam num armazenamento privado para validação administrativa. Formatos: PDF, JPG, PNG ou WEBP; máximo 5 MB por ficheiro.</p>
      <div class="f">
        <div><label for="doc-front">Parte frontal do B.I. ${front ? "— enviada" : "— em falta"}</label>
          <input id="doc-front" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" ${front ? "" : "required"}></div>
        <div><label for="doc-back">Parte traseira do B.I. ${back ? "— enviada" : "— em falta"}</label>
          <input id="doc-back" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" ${back ? "" : "required"}></div>
      </div>
      ${legacy ? `<p class="mu">Existe um documento antigo. Para concluir a validação, envie também as duas faces separadamente.</p>` : ""}
      <p class="mu">Estado do envio: frente ${front ? "✓" : "por enviar"} · verso ${back ? "✓" : "por enviar"}.</p>
      <button class="btn" type="button" id="doc-upload">Enviar as duas faces</button>
    </div>`;
}

async function profileTabView() {
  const isAdmin = profile.role === "administrador";

  const [rating, docs] = await Promise.all([
    isAdmin ? { data: null } : app.from("public_directory_safe")
      .select("rating_avg, rating_count").eq("id", session.user.id).maybeSingle(),
    isAdmin ? [] : listDocuments()
  ]);

  return `
    <div class="card" style="max-width:720px">
      <div id="notice"></div>

      <div class="profile-head">
        <img class="avatar-lg" src="${esc(avatarUrl(profile.avatar_path))}" alt="A sua fotografia de perfil actual">
        <div>
          <p><b>${esc(profile.full_name)}</b></p>
          <p class="mu">${esc(ROLE_LABEL[profile.role] || profile.role)} · Estado: ${esc(profile.status)}</p>
          ${isAdmin ? "" : `<p>${badge(profile.verified)} ${stars(rating.data?.rating_avg, rating.data?.rating_count)}</p>`}
          <label for="avatar-file">Mudar foto de perfil</label>
          <input id="avatar-file" type="file" accept="image/jpeg,image/png,image/webp">
        </div>
      </div>

      <form id="profile-form">
        <div class="f">
          <div><label for="full_name">Nome completo</label>
            <input id="full_name" maxlength="120" required value="${esc(profile.full_name)}"></div>
          <div><label for="company_name">Empresa / Cooperativa</label>
            <input id="company_name" maxlength="160" value="${esc(profile.company_name || "")}"></div>
          <div><label for="phone">Telefone / WhatsApp</label>
            <input id="phone" maxlength="20" inputmode="tel" placeholder="+258…" value="${esc(profile.phone || "")}"></div>
          <div><label for="province">Província</label>
            <select id="province">${provinceOptions(profile.province || "")}</select></div>
          <div><label for="district">Distrito</label>
            <input id="district" maxlength="80" value="${esc(profile.district || "")}"></div>
          <div><label for="locality">Localidade</label>
            <input id="locality" maxlength="80" value="${esc(profile.locality || "")}"></div>
        </div>
        <label class="check">
          <span class="mu">O seu telefone é utilizado apenas para comunicações da conta e operações da plataforma. Não é apresentado publicamente.</span>
        </label>
        <button class="btn" type="submit" id="save-profile">Guardar perfil</button>
      </form>
    </div>

    ${isAdmin ? "" : documentCard(docs)}
  `;
}

async function uploadAvatar(file) {
  if (!file || busy) return;
  busy = true;
  try {
    if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem (JPG, PNG ou WEBP).");
    const blob = await prepareImage(file, 512);
    const path = `${session.user.id}/avatar-${Date.now()}.jpg`;
    const { error } = await app.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw error;
    const previous = profile.avatar_path;
    const { data, error: updateError } = await app.from("profiles")
      .update({ avatar_path: path }).eq("id", session.user.id).select(PROFILE_FIELDS).single();
    if (updateError) throw updateError;
    profile = data;
    if (previous) app.storage.from("avatars").remove([previous]);
    busy = false;
    await renderView("account");
    showNotice("Foto de perfil actualizada.");
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
  }
}

async function uploadDocuments(frontFile, backFile) {
  if (busy) return;
  if (!frontFile || !backFile) return showError(new Error("Seleccione a parte frontal e a parte traseira do B.I."));
  const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
  for (const [label, file] of [["frente", frontFile], ["verso", backFile]]) {
    if (!allowed.includes(file.type)) return showError(new Error(`O ficheiro da parte ${label} deve ser PDF, JPG, PNG ou WEBP.`));
    if (file.size > 5 * 1024 * 1024) return showError(new Error(`O ficheiro da parte ${label} excede 5 MB.`));
  }
  busy = true;
  const uploaded = [];
  try {
    for (const [side, file] of [["frente", frontFile], ["verso", backFile]]) {
      const isPdf = file.type === "application/pdf";
      const body = isPdf ? file : await prepareImage(file, 1600);
      const ext = isPdf ? "pdf" : "jpg";
      const path = `${session.user.id}/bi-${side}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await app.storage.from("private-documents").upload(path, body, {
        contentType: isPdf ? "application/pdf" : "image/jpeg", upsert: false
      });
      if (error) throw error;
      uploaded.push(path);
    }
    await renderView("account");
    showNotice("As duas faces do B.I. foram enviadas para validação.");
  } catch (error) {
    if (uploaded.length) await app.storage.from("private-documents").remove(uploaded);
    showError(error);
  } finally {
    busy = false;
  }
}
// ======================================================
// 9. ACTUALIZAR PERFIL
// ======================================================

async function saveProfile(event) {
  event.preventDefault();
  const button = $("#save-profile");
  if (!button || busy) return;

  busy = true;
  button.disabled = true;

  try {
    const phone = $("#phone").value.trim();
    if (phone && !/^\+?[0-9 ]{7,20}$/.test(phone)) throw new Error("Telefone inválido. Exemplo: +258 84 000 0000.");

    const changes = {
      full_name: $("#full_name").value.trim(),
      company_name: $("#company_name").value.trim() || null,
      phone: phone || null,
      province: $("#province").value || null,
      district: $("#district").value.trim() || null,
      locality: $("#locality").value.trim() || null
    };

    const { data, error } = await app
      .from("profiles")
      .update(changes)
      .eq("id", session.user.id)
      .select(PROFILE_FIELDS)
      .single();

    if (error) throw error;
    profile = data;
    clearAutoSaveDraft(event.target);
    showNotice("Perfil actualizado com sucesso.");
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    if ($("#save-profile")) $("#save-profile").disabled = false;
  }
}
// ======================================================
// 10. CATÁLOGO AGRÍCOLA
// ======================================================

function productCard(p) {
  return `
    <article class="card product catalog-product">
      ${galleryHtml(p.images, p.name)}
      <div class="product-info">
        <h3>${esc(p.name)}</h3>
        <p class="mu">${esc(p.category_name)}</p>
        <p><b>${Number(p.price_mzn).toLocaleString("pt-MZ")} MT</b>
          <span class="mu">por ${esc(p.unit)} (indicativo)</span></p>
        <p>${esc(p.quantity)} ${esc(p.unit)} disponíveis</p>
        <p class="mu">${esc(p.district)}, ${esc(p.province)}${p.locality ? " · " + esc(p.locality) : ""}</p>
        ${p.harvest_period ? `<p class="mu">Colheita: ${esc(p.harvest_period)}</p>` : ""}
        <div class="seller">
          <img class="av sm" src="${esc(avatarUrl(p.farmer_avatar))}" alt="" loading="lazy">
          <span>${esc(p.farmer_company || p.farmer_name)}</span>
          ${badge(p.farmer_verified)}
        </div>
        <div>${stars(p.rating_avg, p.rating_count)} <button class="link" type="button" data-profile="${esc(p.farmer_id)}">Ver perfil</button></div>
        <p class="mu">Contactos pessoais não são apresentados no catálogo. Use o sistema de cotações do AgroLink.</p>
        ${quoteButton(p)}
      </div>
    </article>`;
}

function catalogCards() {
  const q = ($("#q")?.value || "").trim().toLowerCase();
  const prov = $("#prov")?.value || "";
  const list = catalogItems.filter(p =>
    (!q || `${p.name} ${p.farmer_name} ${p.farmer_company || ""}`.toLowerCase().includes(q)) &&
    (!prov || p.province === prov));
  return list.map(productCard).join("") ||
    `<p class="mu">Sem produtos para apresentar com estes filtros.</p>`;
}

async function catalogView() {
  const { data, error } = await app
    .from("public_catalog")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw error;

  catalogItems = data || [];
  contactMap = {};

  const cta = profile ? "" : `
    <div class="card">
      <b>Quer comprar ou vender?</b>
      <p class="mu">Crie a sua conta de agricultor ou de comprador para pedir cotações e acompanhar operações.</p>
      <button class="btn" type="button" data-view="signup">Criar conta</button>
      <button class="btn o" type="button" data-view="login">Entrar</button>
    </div>`;

  return `
    <h2>Catálogo agrícola</h2>
    <p class="mu">Produtos activos e aprovados. Os preços são indicativos.</p>
    ${cta}
    <div class="toolbar">
      <input id="q" type="search" placeholder="Pesquisar produto ou fornecedor…" aria-label="Pesquisar">
      <select id="prov" aria-label="Província">
        <option value="">Todas as províncias</option>
        ${PROVINCES.map(p => `<option>${esc(p)}</option>`).join("")}
      </select>
    </div>
    <div class="grid" id="grid">${catalogCards()}</div>`;
}

function contactLinks(phone) {
  if (!phone) return `<p class="mu">Contacto não divulgado</p>`;
  const wa = waLink(phone);
  return `<p>📞 <a href="tel:${esc(phone)}">${esc(phone)}</a>${wa ? ` · <a href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}</p>`;
}

function directoryCards() {
  const q = ($("#q")?.value || "").trim().toLowerCase();
  const role = $("#role-filter")?.value || "";
  const prov = $("#prov")?.value || "";
  const list = directoryItems.filter(p =>
    (!q || `${p.full_name} ${p.company_name || ""}`.toLowerCase().includes(q)) &&
    (!role || p.role === role) && (!prov || p.province === prov));
  return list.map(p => `
    <article class="card">
      <div class="seller">
        <img class="av" src="${esc(avatarUrl(p.avatar_path))}" alt="" loading="lazy">
        <b>${esc(p.company_name || p.full_name)}</b>
      </div>
      <p class="mu">${esc(ROLE_LABEL[p.role] || p.role)} · ${esc([p.district, p.province].filter(Boolean).join(", "))}</p>
      <p>${badge(p.verified)}</p>
      <p>${stars(p.rating_avg, p.rating_count)} <button class="link" type="button" data-profile="${esc(p.id)}">Ver perfil</button></p>
      <p class="mu">Contactos pessoais protegidos. Utilize as funcionalidades de cotação da plataforma.</p>
    </article>`).join("") || `<p class="mu">Sem resultados.</p>`;
}

async function directoryView() {
  const { data, error } = await app.from("public_directory_safe").select("*").order("full_name");
  if (error) throw error;
  directoryItems = data || [];

  return `
    <h2>Diretório de agricultores e compradores</h2>
    <p class="mu">Os contactos pessoais não são apresentados. Utilize as cotações e notificações para comunicar dentro do processo comercial.</p>
    <div class="toolbar">
      <input id="q" type="search" placeholder="Pesquisar por nome…" aria-label="Pesquisar">
      <select id="role-filter" aria-label="Perfil">
        <option value="">Todos</option>
        <option value="agricultor">Agricultores</option>
        <option value="comprador">Compradores</option>
      </select>
      <select id="prov" aria-label="Província">
        <option value="">Todas as províncias</option>
        ${PROVINCES.map(p => `<option>${esc(p)}</option>`).join("")}
      </select>
    </div>
    <div class="grid" id="grid">${directoryCards()}</div>`;
}

function repaintGrid() {
  const grid = $("#grid");
  if (!grid) return;
  grid.innerHTML = currentView === "directory" ? directoryCards() : catalogCards();
}
// ======================================================
// 11. RASCUNHO AUTOMÁTICO DO FORMULÁRIO DE PRODUTO
// ======================================================

const PRODUCT_DRAFT_FIELDS = [
  "product-name",
  "product-category",
  "product-description",
  "product-price",
  "product-quantity",
  "product-unit",
  "product-province",
  "product-district",
  "product-locality",
  "product-harvest"
];

function productDraftKey() {
  return session?.user?.id
    ? `agrolink:product-draft:${session.user.id}`
    : null;
}

function productDraftStatus(message) {
  const status = $("#product-draft-status");
  if (status) status.textContent = message;
}

function saveProductDraft() {
  const key = productDraftKey();
  if (!key || !$("#product-form")) return;

  const draft = {};
  for (const id of PRODUCT_DRAFT_FIELDS) {
    const field = document.getElementById(id);
    if (field) draft[id] = field.value;
  }

  const hasContent = Object.values(draft).some(value => String(value || "").trim() !== "");
  try {
    if (!hasContent) {
      localStorage.removeItem(key);
      productDraftStatus("Sem rascunho por guardar.");
      return;
    }
    localStorage.setItem(key, JSON.stringify({ version: 1, savedAt: Date.now(), fields: draft }));
    productDraftStatus("Rascunho guardado automaticamente neste dispositivo.");
  } catch (error) {
    // A indisponibilidade do armazenamento local não deve bloquear o formulário.
    productDraftStatus("Não foi possível guardar o rascunho neste navegador.");
  }
}

function restoreProductDraft() {
  const key = productDraftKey();
  if (!key || !$("#product-form")) return;

  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      productDraftStatus("Os campos preenchidos serão guardados automaticamente.");
      return;
    }

    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !parsed.fields || typeof parsed.fields !== "object") {
      localStorage.removeItem(key);
      productDraftStatus("Os campos preenchidos serão guardados automaticamente.");
      return;
    }

    for (const id of PRODUCT_DRAFT_FIELDS) {
      const field = document.getElementById(id);
      const value = parsed.fields[id];
      if (field && typeof value === "string") field.value = value;
    }
    productDraftStatus("Rascunho recuperado. Continue a preencher o formulário.");
  } catch (error) {
    productDraftStatus("Não foi possível recuperar o rascunho guardado.");
  }
}

function clearProductDraft() {
  const key = productDraftKey();
  if (!key) return;
  try { localStorage.removeItem(key); } catch (_) {}
}

// ======================================================
// 11A. AUTOSAVE GLOBAL PARA FORMULÁRIOS NÃO SENSÍVEIS
// ======================================================
const AUTO_DRAFT_EXCLUDED_FORM_IDS = new Set([
  "login-form", "forgot-form", "recovery-form", "password-form",
  "admin-invite-password-form", "payment-form", "qpay-form", "confirm-form",
  "reject-form", "qconfirm-form", "qreject-form", "refund-complete-form",
  "refund-fail-form", "refund-create-form", "account-form"
]);

function autoDraftFormId(form) {
  if (form.id) return form.id;
  if (form.classList.contains("review-form")) return "review-form";
  if (form.classList.contains("tariff-form")) return "tariff-form";
  return "";
}

function autoDraftEligible(form) {
  if (!form) return false;
  const id = autoDraftFormId(form);
  if (!session?.user?.id && id !== "signup-form") return false;
  if (!id || id === "product-form") return false;
  return !AUTO_DRAFT_EXCLUDED_FORM_IDS.has(id);
}

function autoDraftKey(form) {
  if (!autoDraftEligible(form)) return null;
  const id = autoDraftFormId(form);
  const item = form.dataset.q || form.dataset.id || form.dataset.method || form.querySelector("input[type=hidden]")?.value || "main";
  const owner = session?.user?.id || "guest";
  return `agrolink:form-draft:v1:${owner}:${id}:${item}`;
}

function autoDraftFieldKey(field) {
  const id = field.id || field.name || (field.classList.length ? field.classList[0] : "");
  if (!id) return null;
  const sensitive = /(^|[-_])(pass(word)?|email|phone|tel|ref(erence)?|proof|document|bi|payer|amount|account|token|secret|file|pin|terms|accept|marketing|consent)([-_]|$)/i;
  if (sensitive.test(id) || sensitive.test(field.name || "")) return null;
  if (["password", "file", "hidden", "submit", "button", "reset"].includes((field.type || "").toLowerCase())) return null;
  if (field.disabled || field.readOnly) return null;
  return id;
}

function autoDraftStatus(form, message) {
  let status = form.querySelector(":scope > .autosave-status");
  if (!status) {
    status = document.createElement("small");
    status.className = "autosave-status mu";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.insertBefore(status, form.firstChild);
  }
  status.textContent = message;
}

function saveAutoSaveDraft(form) {
  const key = autoDraftKey(form);
  if (!key) return;
  const fields = {};
  const radios = new Set();
  const checkboxGroups = new Set();
  for (const field of form.querySelectorAll("input, select, textarea")) {
    const fieldKey = autoDraftFieldKey(field);
    if (!fieldKey) continue;
    if (field.type === "radio") {
      if (!field.name || radios.has(field.name)) continue;
      radios.add(field.name);
      const selected = form.querySelector(`input[type="radio"][name="${CSS.escape(field.name)}"]:checked`);
      if (selected) fields[`radio:${field.name}`] = selected.value;
    } else if (field.type === "checkbox") {
      if (field.name && form.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(field.name)}"]`).length > 1) {
        if (checkboxGroups.has(field.name)) continue;
        checkboxGroups.add(field.name);
        fields[`checkbox-group:${field.name}`] = [...form.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(field.name)}"]:checked`)].map(x => x.value);
      } else {
        fields[fieldKey] = { type: "checkbox", checked: field.checked };
      }
    } else {
      fields[fieldKey] = { type: "value", value: field.value };
    }
  }
  const hasContent = Object.values(fields).some(v => Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : !!v && (v.checked === true || String(v.value ?? "").trim() !== ""));
  try {
    if (!hasContent) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ version: 1, savedAt: Date.now(), fields }));
    autoDraftStatus(form, hasContent ? "Rascunho guardado automaticamente neste dispositivo." : "Sem rascunho por guardar.");
  } catch (_) {
    autoDraftStatus(form, "Não foi possível guardar o rascunho neste navegador.");
  }
}

function restoreAutoSaveDraft(form) {
  const key = autoDraftKey(form);
  if (!key) return;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (draft?.version !== 1 || !draft.fields || typeof draft.fields !== "object") {
      localStorage.removeItem(key);
      return;
    }
    for (const field of form.querySelectorAll("input, select, textarea")) {
      const fieldKey = autoDraftFieldKey(field);
      if (!fieldKey) continue;
      if (field.type === "radio") {
        const value = draft.fields[`radio:${field.name}`];
        if (value !== undefined) field.checked = field.value === value;
      } else if (field.type === "checkbox" && field.name && Array.isArray(draft.fields[`checkbox-group:${field.name}`])) {
        field.checked = draft.fields[`checkbox-group:${field.name}`].includes(field.value);
      } else {
        const saved = draft.fields[fieldKey];
        if (!saved) continue;
        if (saved.type === "checkbox") field.checked = !!saved.checked;
        else if (saved.type === "value" && typeof saved.value === "string") field.value = saved.value;
      }
    }
    autoDraftStatus(form, "Rascunho recuperado. Continue a preencher o formulário.");
  } catch (_) {
    autoDraftStatus(form, "Não foi possível recuperar o rascunho guardado.");
  }
}

function restoreAutoSaveDrafts(container = document) {
  container.querySelectorAll("form").forEach(restoreAutoSaveDraft);
}

function clearAutoSaveDraft(form) {
  const key = autoDraftKey(form);
  if (key) { try { localStorage.removeItem(key); } catch (_) {} }
}

function saveAutoDraftFromElement(field) {
  const form = field?.closest?.("form");
  if (form) saveAutoSaveDraft(form);
}

// ======================================================
// 11. PRODUTOS DO AGRICULTOR
// ======================================================

async function productsView() {
  const { data: categories, error: categoriesError } = await app
    .from("categories")
    .select("id, name")
    .eq("active", true)
    .order("name");

  if (categoriesError) throw categoriesError;

  const { data: products, error: productsError } = await app
    .from("products")
    .select(`
      id,
      name,
      description,
      price_mzn,
      quantity,
      unit,
      province,
      district,
      locality,
      harvest_period,
      moderation_status,
      moderation_note,
      active,
      category_id,
      created_at,
      product_images(storage_path, sort_order)
    `)
    .eq("farmer_id", session.user.id)
    .order("created_at", { ascending: false });

  if (productsError) throw productsError;
  productsCache = products || [];
  categoriesCache = categories || [];

  return `
    <h2>Meus produtos</h2>
    ${productsTabsHtml()}
    <div class="ptab-${productsTab}">
    <div class="card p-upload">

      <h3>Registar novo produto</h3>

      <div id="product-notice"></div>
      <small class="mu" id="product-draft-status" role="status" aria-live="polite">Os campos preenchidos serão guardados automaticamente.</small>

      <form id="product-form">

        <div class="f">

          <div>
            <label for="product-name">Nome do produto</label>
            <input
              id="product-name"
              maxlength="150"
              required>
          </div>

          <div>
            <label for="product-category">Categoria</label>

            <select id="product-category" required>
              <option value="">Seleccione a categoria</option>

              ${(categories || []).map(category => `
                <option value="${category.id}">
                  ${esc(category.name)}
                </option>
              `).join("")}

            </select>
          </div>

          <div>
            <label for="product-description">Descrição</label>
            <textarea
              id="product-description"
              rows="3"></textarea>
          </div>

          <div>
            <label for="product-price">Preço em MT</label>
            <input
              id="product-price"
              type="number"
              min="0.01"
              step="0.01"
              required>
          </div>

          <div>
            <label for="product-quantity">Quantidade disponível</label>
            <input
              id="product-quantity"
              type="number"
              min="0.01"
              step="0.01"
              required>
          </div>

          <div>
            <label for="product-unit">Unidade</label>

            <select id="product-unit" required>
              <option value="">Seleccione</option>
              <option value="kg">Quilograma (kg)</option>
              <option value="tonelada">Tonelada</option>
              <option value="saco">Saco</option>
              <option value="unidade">Unidade</option>
              <option value="caixa">Caixa</option>
            </select>
          </div>

          <div>
            <label for="product-province">Província</label>

            <select id="product-province" required>
              <option value="">Seleccione</option>

              ${PROVINCES.map(province => `
                <option value="${esc(province)}">
                  ${esc(province)}
                </option>
              `).join("")}

            </select>
          </div>

          <div>
            <label for="product-district">Distrito</label>
            <input
              id="product-district"
              maxlength="100"
              required>
          </div>

          <div>
            <label for="product-locality">Localidade</label>
            <input
              id="product-locality"
              maxlength="100">
          </div>

          <div>
            <label for="product-harvest">Período de colheita</label>
            <input
              id="product-harvest"
              maxlength="100"
              placeholder="Ex.: Novembro a Janeiro">
          </div>

          <div>
            <label for="product-photos">
              Fotografias (máximo 4)
            </label>

            <input
              id="product-photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple>

            <small>
              JPG, PNG ou WEBP. As fotografias são reduzidas automaticamente para carregarem mais depressa.
            </small>
          </div>

        </div>

        <button
          class="btn"
          type="submit"
          id="product-submit">
          Registar produto
        </button>

      </form>

    </div>

    <div class="p-list"><h3>Produtos carregados</h3>
    <div class="grid">

      ${(products || []).map(product => `
        <article class="card product">${galleryHtml(product.product_images, product.name)}

          <h3>${esc(product.name)}</h3>

          <p>${esc(product.description || "")}</p>

          <p>
            <b>
              ${Number(product.price_mzn).toLocaleString("pt-MZ")} MT
            </b>
          </p>

          <p>
            ${esc(product.quantity)}
            ${esc(product.unit)}
          </p>

          <p>
            ${esc(product.district)},
            ${esc(product.province)}
          </p>

          <p>
            <b>Estado:</b>
            ${esc(MOD_LABEL[product.moderation_status] || product.moderation_status)}${product.active ? "" : " · desactivado"}
          </p>

          ${product.moderation_note
            ? `<p class="mu">${product.moderation_status === "rejeitado" ? "Motivo da rejeição" : "Observação"}: ${esc(product.moderation_note)}</p>`
            : ""}

          <div class="actions"><button class="btn o" type="button" data-edit="${esc(product.id)}">Editar</button></div>

        </article>
      `).join("") || `
        <p class="mu">
          Ainda não registou produtos.
        </p>
      `}

    </div></div></div>
  `;
}

// ======================================================
// 12. REGISTAR PRODUTO E FOTOGRAFIAS
// ======================================================

async function createProduct(event) {
  event.preventDefault();
  if (!requireActiveAccount("publicar produtos")) return;

  const button = $("#product-submit");

  if (!button || busy) return;

  busy = true;

  button.disabled = true;
  button.textContent = "A registar produto…";

  try {
    const files = Array.from(
      $("#product-photos").files || []
    );

    if (files.length > 4) {
      throw new Error(
        "Pode adicionar no máximo 4 fotografias."
      );
    }

    for (const file of files) {
      if (![
        "image/jpeg",
        "image/png",
        "image/webp"
      ].includes(file.type)) {
        throw new Error(
          "Formato inválido. Utilize JPG, PNG ou WEBP."
        );
      }

      if (file.size > 15 * 1024 * 1024) {
        throw new Error(
          "Cada fotografia deve ter no máximo 15 MB."
        );
      }
    }

    const prepared = await Promise.all(files.map(f => prepareImage(f)));

    const product = {
      farmer_id: session.user.id,
      category_id: Number($("#product-category").value),
      name: $("#product-name").value.trim(),
      description:
        $("#product-description").value.trim() || null,
      price_mzn: Number($("#product-price").value),
      quantity: Number($("#product-quantity").value),
      unit: $("#product-unit").value,
      province: $("#product-province").value,
      district: $("#product-district").value.trim(),
      locality:
        $("#product-locality").value.trim() || null,
      harvest_period:
        $("#product-harvest").value.trim() || null
    };

    if (
      !product.name ||
      !Number.isFinite(product.price_mzn) ||
      product.price_mzn <= 0 ||
      !Number.isFinite(product.quantity) ||
      product.quantity <= 0 ||
      !product.category_id ||
      !product.province ||
      !product.district ||
      !product.unit
    ) {
      throw new Error(
        "Verifique os campos obrigatórios e os valores introduzidos."
      );
    }

    const { data: savedProduct, error: productError } =
      await app
        .from("products")
        .insert(product)
        .select("id")
        .single();

    if (productError) throw productError;

    for (let i = 0; i < files.length; i++) {
      const file = prepared[i];

      const extension =
        file.type === "image/jpeg" ? "jpg" :
        file.type === "image/png" ? "png" :
        "webp";

      const storagePath =
        `${session.user.id}/${savedProduct.id}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await app.storage
        .from("product-images")
        .upload(storagePath, file, {
          contentType: file.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { error: imageError } = await app
        .from("product_images")
        .insert({
          product_id: savedProduct.id,
          storage_path: storagePath,
          sort_order: i + 1
        });

      if (imageError) throw imageError;
    }

    clearProductDraft();
    await renderView("products");

    showProductMessage(
      "Produto registado com sucesso! Aguarda aprovação da administração."
    );

  } catch (error) {
    showProductMessage(friendly(error), true);

  } finally {
    busy = false;

    const currentButton = $("#product-submit");

    if (currentButton) {
      currentButton.disabled = false;
      currentButton.textContent = "Registar produto";
    }
  }
}

// ======================================================
// 13. COTAÇÕES
// ======================================================

function quotesPlaceholder() {
  return `
    <h2>Cotações</h2>

    <div class="card">

      <p>
        A área de cotações será integrada depois do catálogo
        e dos perfis.
      </p>

      <p>
        A estrutura utiliza as tabelas
        <code>quotations</code>,
        <code>quotation_items</code> e
        <code>quotation_responses</code>.
      </p>

    </div>
  `;
}

// ======================================================
// 14. MODERAÇÃO ADMINISTRATIVA
// ======================================================

async function adminView() {
  // Buscar produtos pendentes.
  const { data: products, error } = await app
    .from("products")
    .select(`
      id,
      farmer_id,
      name,
      description,
      price_mzn,
      quantity,
      unit,
      province,
      district,
      locality,
      created_at,
      product_images(storage_path, sort_order)
    `)
    .eq("moderation_status", "pendente")
    .order("created_at", { ascending: false });

  if (error) throw error;

  if (!products || products.length === 0) {
    return `
      <h2>Moderação de produtos</h2>

      <div id="admin-notice"></div>

      <div class="card">
        <p>
          Não existem produtos pendentes de aprovação.
        </p>
      </div>
    `;
  }

  // Buscar perfis dos agricultores separadamente.
  const farmerIds = [
    ...new Set(products.map(product => product.farmer_id))
  ];

  const { data: farmers, error: farmerError } = await app
    .from("profiles")
    .select("id, full_name, phone")
    .in("id", farmerIds);

  if (farmerError) throw farmerError;

  const farmerMap = Object.fromEntries(
    (farmers || []).map(farmer => [
      farmer.id,
      farmer
    ])
  );

  return `
    <h2>Moderação de produtos</h2>

    <div id="admin-notice"></div>

    <p>
      Produtos aguardando aprovação:
      <strong>${products.length}</strong>
    </p>

    <div class="grid">

      ${products.map(product => {
        const farmer =
          farmerMap[product.farmer_id] || {};

        return `
          <article class="card product">${galleryHtml(product.product_images, product.name)}

            <h3>${esc(product.name)}</h3>

            <p>
              ${esc(product.description || "Sem descrição")}
            </p>

            <p>
              <strong>Preço:</strong>
              ${Number(product.price_mzn).toLocaleString("pt-MZ")}
              MT / ${esc(product.unit)}
            </p>

            <p>
              <strong>Quantidade:</strong>
              ${esc(product.quantity)}
              ${esc(product.unit)}
            </p>

            <p>
              <strong>Localização:</strong>
              ${esc(product.district)},
              ${esc(product.province)}
              ${product.locality
                ? " · " + esc(product.locality)
                : ""}
            </p>

            <p>
              <strong>Agricultor:</strong>
              ${esc(farmer.full_name || "Não identificado")}
            </p>

            <p>
              <strong>Telefone:</strong>
              ${esc(farmer.phone || "Não informado")}
            </p>

            <p>
              <strong>Estado:</strong> Pendente
            </p>

            <label for="note-${product.id}">
              Nota de moderação
            </label>

            <textarea
              id="note-${product.id}"
              rows="3"
              maxlength="1000"
              placeholder="Obrigatória em caso de rejeição"
            ></textarea>

            <div class="actions">

              <button
                type="button"
                class="btn"
                data-approve="${product.id}">
                Aprovar
              </button>

              <button
                type="button"
                class="btn"
                data-reject="${product.id}">
                Rejeitar
              </button>

            </div>

          </article>
        `;
      }).join("")}

    </div>
  `;
}

// ======================================================
// 15. APROVAR OU REJEITAR PRODUTO
// ======================================================

async function moderateProduct(productId, status) {
  if (busy) return;

  if (![
    "aprovado",
    "rejeitado"
  ].includes(status)) {
    showAdminMessage(
      "Estado de moderação inválido.",
      true
    );
    return;
  }

  const noteElement = $(`#note-${productId}`);
  const note = noteElement?.value.trim() || "";

  if (status === "rejeitado" && !note) {
    showAdminMessage(
      "Escreva a justificação antes de rejeitar o produto.",
      true
    );

    noteElement?.focus();
    return;
  }

  const confirmation =
    status === "aprovado"
      ? "Tem a certeza de que pretende aprovar este produto?"
      : "Tem a certeza de que pretende rejeitar este produto?";

  if (!window.confirm(confirmation)) {
    return;
  }

  const buttons = document.querySelectorAll(
    `[data-approve="${productId}"], [data-reject="${productId}"]`
  );

  busy = true;

  buttons.forEach(button => {
    button.disabled = true;
  });

  try {
    // Chamada à função RPC protegida no Supabase.
    const { error } = await app.rpc(
      "admin_moderate_product",
      {
        p_product: productId,
        p_status: status,
        p_note: note || null
      }
    );

    if (error) throw error;

    // Libertar a operação antes de recarregar a interface.
    busy = false;

    // Actualizar a lista de produtos pendentes.
    await renderView("admin");

    const message =
      status === "aprovado"
        ? "Produto aprovado com sucesso!"
        : "Produto rejeitado com sucesso!";

    showAdminMessage(message);

  } catch (error) {
    busy = false;

    showAdminMessage(
      "Não foi possível moderar o produto: " + friendly(error),
      true
    );

    buttons.forEach(button => {
      button.disabled = false;
    });
  }
}


async function usersAdminView() {
  const { data, error } = await app
    .from("profiles")
    .select("id, role, status, full_name, phone, province, district, verified, created_at")
    .in("role", ["agricultor", "comprador"])
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;

  const rows = (data || []).map(u => `
    <tr>
      <td>${esc(u.full_name)}</td>
      <td>${esc(ROLE_LABEL[u.role] || u.role)}</td>
      <td>${esc([u.district, u.province].filter(Boolean).join(", "))}</td>
      <td>${esc(u.phone || "—")}</td>
      <td>${badge(u.verified)}</td>
      <td>${esc(u.status)}</td>
      <td>
        <button class="btn" type="button" data-verify="${u.id}|${u.verified ? 0 : 1}">${u.verified ? "Retirar selo" : "Verificar"}</button>
        <button class="btn o" type="button" data-doc="${u.id}">Ver documento</button>
        <button class="btn o" type="button" data-status="${u.id}|${u.status === "ativo" ? "suspenso" : "ativo"}">${u.status === "ativo" ? "Suspender" : "Reactivar"}</button>
      </td>
    </tr>`).join("");

  return `
    <h2>Utilizadores</h2>
    <div id="admin-notice"></div>
    <div class="tw card"><table>
      <tr><th>Nome</th><th>Perfil</th><th>Local</th><th>Telefone</th><th>Selo</th><th>Estado</th><th>Acções</th></tr>
      ${rows || `<tr><td colspan="7" class="mu">Ainda não há utilizadores.</td></tr>`}
    </table></div>`;
}

const ADMIN_PERMISSION_OPTIONS = [
  ["manage_farmers", "Gerir agricultores"],
  ["manage_buyers", "Gerir compradores"],
  ["moderate_products", "Moderar produtos"],
  ["moderate_reviews", "Moderar avaliações"],
  ["manage_payments", "Gerir mensalidades"],
  ["manage_quotation_payments", "Gerir pagamentos de cotações"],
  ["manage_refunds", "Gerir reembolsos"],
  ["manage_reports", "Gerir relatórios"],
  ["manage_subscriptions", "Gerir subscrições"],
  ["manage_verification", "Gerir verificações"],
  ["view_users", "Consultar utilizadores"],
  ["view_reports", "Consultar relatórios"],
  ["view_support_tickets", "Consultar tickets de assistência"],
  ["reply_support_tickets", "Responder a tickets"],
  ["assign_support_tickets", "Atribuir tickets"],
  ["forward_support_tickets", "Encaminhar tickets"],
  ["resolve_support_tickets", "Resolver tickets"],
  ["manage_support_settings", "Gerir definições de assistência"]
];

function adminInvitePasswordView() {
  return `<section class="card" style="max-width:560px;margin:32px auto">
    <h2>Confirmar acesso administrativo</h2>
    <p>O teu e-mail foi confirmado. Define agora uma palavra-passe pessoal para concluir a activação da conta administrativa.</p>
    <div id="admin-invite-notice"></div>
    <form id="admin-invite-password-form">
      <label for="admin-invite-password">Nova palavra-passe (mínimo 12 caracteres)</label>
      ${passwordField("admin-invite-password", 'required minlength="12" maxlength="72" autocomplete="new-password"')}
      <label for="admin-invite-password-confirm">Confirmar palavra-passe</label>
      ${passwordField("admin-invite-password-confirm", 'required minlength="12" maxlength="72" autocomplete="new-password"')}
      <button class="btn" type="submit" id="admin-invite-password-submit">Definir palavra-passe e activar conta</button>
    </form>
  </section>`;
}

async function completeAdminInvite(event) {
  event.preventDefault();
  const password = $("#admin-invite-password")?.value || "";
  const confirm = $("#admin-invite-password-confirm")?.value || "";
  const notice = $("#admin-invite-notice");
  const button = $("#admin-invite-password-submit");
  const adminPassIssue = password.length < 12 ? "A palavra-passe deve ter entre 12 e 72 caracteres." : passwordProblem(password, session?.user?.email || "");
  if (adminPassIssue) {
    if (notice) notice.innerHTML = `<div class="demo" role="alert">${esc(adminPassIssue)}</div>`;
    return;
  }
  if (password !== confirm) {
    if (notice) notice.innerHTML = '<div class="demo" role="alert">As palavras-passe não coincidem.</div>';
    return;
  }
  if (busy) return;
  busy = true;
  if (button) { button.disabled = true; button.textContent = "A activar…"; }
  try {
    adminInviteCompleting = true;
    const { error: passwordError } = await app.auth.updateUser({ password, data: { agrolink_admin_pending: false } });
    if (passwordError) throw passwordError;
    const { data, error } = await app.rpc("admin_activate_pending_invite");
    if (error) throw error;
    if (data !== true) throw new Error("O convite não está disponível, expirou ou o e-mail ainda não foi confirmado. Contacte o administrador principal.");
    await loadProfile();
  } catch (error) {
    if (notice) notice.innerHTML = `<div class="demo" role="alert">${esc(friendly(error))}</div>`;
  } finally {
    adminInviteCompleting = false;
    busy = false;
    if (button) { button.disabled = false; button.textContent = "Definir palavra-passe e activar conta"; }
  }
}

async function adminManagersView() {
  if (profile?.role !== "administrador") throw new Error("Acesso reservado à administração.");
  const { data: owner, error } = await app.rpc("is_admin_owner");
  if (error) throw error;
  if (owner !== true) throw new Error("Esta área é exclusiva do administrador principal.");

  const { data: managers, error: listError } = await app.rpc("admin_list_secondary");
  if (listError) throw listError;
  const rows = (managers || []).map(m => {
    const perms = Array.isArray(m.permissions) ? m.permissions : [];
    return `<tr>
      <td>${esc(m.full_name || "—")}<br><small class="mu">${esc(m.email || "—")}</small></td>
      <td>${m.active ? '<span class="badge">Activo</span>' : '<span class="badge">Suspenso</span>'}</td>
      <td>${perms.length} de 18</td>
      <td><button class="btn o" type="button" data-manager-edit="${m.user_id}">Permissões</button>
      <button class="btn o" type="button" data-manager-toggle="${m.user_id}|${m.active ? "0" : "1"}">${m.active ? "Suspender" : "Reactivar"}</button></td>
    </tr>`;
  }).join("");
  const checks = ADMIN_PERMISSION_OPTIONS.map(([key, label]) => `
    <label class="check"><input type="checkbox" name="admin-permission" value="${key}"> ${esc(label)}</label>
  `).join("");
  return `
    <h2>Gestão de administradores</h2>
    <p class="mu">Apenas o administrador principal pode adicionar, alterar permissões, suspender ou reactivar administradores secundários.</p>
    <div id="manager-notice"></div>
    <section class="card" style="max-width:900px">
      <h3>Convidar administrador</h3>
      <form id="admin-create-form">
        <label for="admin-create-email">E-mail</label>
        <input id="admin-create-email" name="email" type="email" required maxlength="254" autocomplete="off" placeholder="nome@exemplo.com">
        <h3>Permissões administrativas</h3>
        <div class="grid">${checks}</div>
        <div class="toolbar">
          <button class="btn o" type="button" id="admin-permissions-all">Seleccionar todas</button>
          <button class="btn o" type="button" id="admin-permissions-none">Limpar selecção</button>
        </div>
        <button class="btn" type="submit" id="admin-create-submit">Enviar convite</button>
      </form>
      <p class="mu">O convidado recebe um e-mail, confirma o endereço e define a sua própria palavra-passe (mín. 12 caracteres). O administrador principal nunca conhece nem define essa palavra-passe. Se o e-mail já tiver conta de agricultor ou comprador activa, a conta é associada de imediato.</p>
    </section>
    <section class="card" style="margin-top:18px">
      <h3>Administradores secundários</h3>
      <div class="tw"><table><thead><tr><th>Administrador</th><th>Estado</th><th>Permissões</th><th>Acções</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4" class="mu">Ainda não existem administradores secundários.</td></tr>'}</tbody></table></div>
    </section>
    <section class="card" id="manager-edit-panel" hidden style="margin-top:18px">
      <h3>Editar permissões</h3><form id="admin-edit-form"><input type="hidden" id="admin-edit-user">
      <div class="grid">${ADMIN_PERMISSION_OPTIONS.map(([key,label]) => `<label class="check"><input type="checkbox" name="admin-edit-permission" value="${key}"> ${esc(label)}</label>`).join("")}</div>
      <button class="btn" type="submit">Guardar permissões</button></form>
    </section>`;
}

async function createAdminAccount(event) {
  event.preventDefault();
  const notice = $("#manager-notice");
  const email = $("#admin-create-email")?.value.trim().toLowerCase();
  const permissions = [...document.querySelectorAll('input[name="admin-permission"]:checked')].map(x => x.value);
  const button = $("#admin-create-submit");
  const fail = text => { if (notice) notice.innerHTML = `<div class="demo" role="alert">${esc(text)}</div>`; };

  // (corrigido na V19.1.5: a expressão anterior tinha barras duplas e rejeitava qualquer e-mail)
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Introduza um endereço de e-mail válido.");
  if (!permissions.length) return fail("Seleccione pelo menos uma permissão.");
  if (busy) return;

  busy = true;
  if (button) { button.disabled = true; button.textContent = "A enviar convite…"; }
  try {
    const { data, error } = await app.functions.invoke("invite-admin", { body: { email, permissions } });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || "Não foi possível convidar o administrador.");

    clearAutoSaveDraft($("#admin-create-form"));
    const message = data.account_exists
      ? "A conta existente foi associada como administrador secundário."
      : "Convite enviado. O destinatário deve confirmar o e-mail e definir a palavra-passe.";
    $("#admin-create-form")?.reset();
    await renderView("admin-managers");
    const n = $("#manager-notice");
    if (n) n.innerHTML = `<div class="demo">${esc(message)}</div>`;
  } catch (error) {
    fail(friendly(error));
  } finally {
    busy = false;
    if (button) { button.disabled = false; button.textContent = "Enviar convite"; }
  }
}

async function editSecondaryAdmin(userId) {
  const { data, error } = await app.rpc("admin_list_secondary");
  if (error) return showAdminMessage(friendly(error), true);
  const manager = (data || []).find(x => x.user_id === userId);
  if (!manager) return showAdminMessage("Administrador não encontrado.", true);
  $("#admin-edit-user").value = userId;
  $("#admin-edit-form").dataset.id = userId;
  const allowed = new Set(manager.permissions || []);
  document.querySelectorAll('input[name="admin-edit-permission"]').forEach(x => x.checked = allowed.has(x.value));
  restoreAutoSaveDraft($("#admin-edit-form"));
  $("#manager-edit-panel").hidden = false;
  $("#manager-edit-panel").scrollIntoView({behavior:"smooth", block:"start"});
}

async function saveSecondaryAdminPermissions(event) {
  event.preventDefault();
  const userId = $("#admin-edit-user")?.value;
  const permissions = [...document.querySelectorAll('input[name="admin-edit-permission"]:checked')].map(x => x.value);
  if (!permissions.length) return showAdminMessage("Seleccione pelo menos uma permissão.", true);
  const { error } = await app.rpc("admin_update_secondary_permissions", { p_user_id:userId, p_permissions:permissions });
  if (error) return showAdminMessage(friendly(error), true);
  clearAutoSaveDraft(event.target);
  await renderView("admin-managers");
  showAdminMessage("Permissões actualizadas.");
}

async function toggleSecondaryAdmin(value) {
  const [userId, active] = value.split("|");
  const { error } = await app.rpc("admin_set_secondary_active", { p_user_id:userId, p_active:active === "1" });
  if (error) return showAdminMessage(friendly(error), true);
  await renderView("admin-managers");
  showAdminMessage(active === "1" ? "Administrador reactivado." : "Administrador suspenso.");
}

async function adminAction(task, successMessage) {
  if (busy) return;
  busy = true;
  try {
    await task();
    busy = false;
    await renderView("users");
    showAdminMessage(successMessage);
  } catch (error) {
    busy = false;
    showAdminMessage("Não foi possível concluir: " + friendly(error), true);
  }
}

const setVerified = (id, verified) => adminAction(async () => {
  const { error } = await app.rpc("admin_set_verified", { p_user: id, p_verified: verified });
  if (error) throw error;
}, verified ? "Selo de verificação atribuído." : "Selo de verificação retirado.");

function setStatus(id, status) {
  if (!window.confirm(status === "suspenso" ? "Suspender esta conta?" : "Reactivar esta conta?")) return;
  return adminAction(async () => {
    const { error } = await app.rpc("admin_set_account_status", { p_user: id, p_status: status, p_reason: null });
    if (error) throw error;
  }, status === "suspenso" ? "Conta suspensa." : "Conta reactivada.");
}

async function viewDocument(userId) {
  const bucket = app.storage.from("private-documents");
  const { data, error } = await bucket.list(userId, { limit: 50, sortBy: { column: "created_at", order: "desc" } });
  if (error) return showAdminMessage(friendly(error), true);
  if (!data?.length) return showAdminMessage("Este utilizador ainda não enviou documentos.", true);
  const front = data.find(x => /^bi-frente-/i.test(x.name || ""));
  const back = data.find(x => /^bi-verso-/i.test(x.name || ""));
  const legacy = data.filter(x => /^bi-(?!frente-|verso-)/i.test(x.name || ""));
  const links = [];
  for (const [label, file] of [["Parte frontal", front], ["Parte traseira", back]]) {
    if (!file) { links.push(`<p>${label}: <span class="mu">não enviada</span></p>`); continue; }
    const { data: signed, error: signError } = await bucket.createSignedUrl(`${userId}/${file.name}`, 60);
    if (signError) throw signError;
    links.push(`<p><a class="btn" href="${esc(signed.signedUrl)}" target="_blank" rel="noopener noreferrer">Abrir ${label.toLowerCase()}</a></p>`);
  }
  if (legacy.length) {
    const { data: signed, error: signError } = await bucket.createSignedUrl(`${userId}/${legacy[0].name}`, 60);
    if (!signError) links.push(`<p><a class="link" href="${esc(signed.signedUrl)}" target="_blank" rel="noopener noreferrer">Abrir documento antigo</a></p>`);
  }
  openModal(`<h3>Documentos de identificação</h3><p class="mu">As ligações expiram em 60 segundos.</p>${links.join("")}`);
}
// ======================================================
// 16. MOSTRAR ÁREAS E ACTIVAR EVENTOS
// ======================================================

async function buildView(view) {
  if (profile?.status === "por_validar" && !["account", "catalog", "admin-password-setup"].includes(view)) {
    currentView = "account";
    accountTab = "perfil";
    return accountView();
  }
  if (view === "admin-password-setup" && profile?.role === "administrador" && profile?.status === "por_validar") return adminInvitePasswordView();
  if (view === "account") return accountView();
  if (view === "support" && profile && ["agricultor", "comprador"].includes(profile.role)) return supportView();
  if (view === "support-admin" && profile?.role === "administrador") return supportAdminView();
  if (view === "catalog") return catalogView();
  if (view === "directory") return directoryView();
  if (view === "contacts") return contactsHtml();
  if (view === "products" && profile?.role === "agricultor") return productsView();
  if (view === "quotes" && profile) { accountTab = "actividade"; return accountView(); }
  if (view === "quote-detail" && profile) return quotationDetailView(viewParam);
  if (view === "bought" && profile?.role === "comprador") return boughtView();
  if (view === "profile") return profileView(viewParam);
  if (view === "admin" && profile?.role === "administrador") return adminView();
  if (view === "users" && profile?.role === "administrador") return usersAdminView();
  if (view === "admin-managers" && profile?.role === "administrador") return adminManagersView();
  if (view === "reviews" && profile?.role === "administrador") return reviewsAdminView();
  if (view === "payments" && profile?.role === "administrador") return paymentsAdminView();
  if (view === "datareq" && profile?.role === "administrador") return dataRequestsAdminView();
  if (QUOTE_VIEWS[view]) return QUOTE_VIEWS[view]();
  currentView = "account";
  return accountView();
}

async function renderView(view) {
  if (profile && ["login", "signup", "forgot"].includes(view)) view = "account";
  if (profile?.status === "por_validar" && !["account", "catalog", "admin-password-setup"].includes(view)) {
    view = "account";
    accountTab = "perfil";
  }
  if (!profile && !PUBLIC_VIEWS.includes(view)) view = "login";

  currentView = view;
  if (profile?.role === "administrador" && adminOwnerState === null) {
    const ownerCheck = await app.rpc("is_admin_owner");
    adminOwnerState = !ownerCheck.error && ownerCheck.data === true;
  }
  if (profile?.role === "administrador" && !adminPermsChecked) {
    adminPermsChecked = true;
    // Se a função ainda não existir no servidor, mantém-se o comportamento anterior (o servidor decide).
    const perms = await app.rpc("my_admin_permissions");
    adminPermissions = !perms.error && Array.isArray(perms.data) ? perms.data : null;
  }
  if (profile?.role === "administrador" && !adminCan(view)) {
    view = ["admin", "users", "reviews", "payments", "qpay", "refunds", "tariffs", "support-admin", "datareq"].find(adminCan) || "account";
    currentView = view;
  }
  if (profile && profile.role !== "administrador") { try { await refreshMembership(); } catch (_) { /* o servidor continua a bloquear */ } }
  nav();
  document.querySelector(".bar")?.classList.remove("open");

  const target = $("#app");

  try {
    let html;

    if (["login", "signup", "forgot", "recovery"].includes(view)) {
      html = authView(view);
    } else {
      target.innerHTML = `<p class="mu">A carregar…</p>`;
      html = await buildView(view);
    }

    target.innerHTML = html;
    if (membershipExpired() && !["login", "signup", "forgot", "recovery"].includes(view)) {
      target.insertAdjacentHTML("afterbegin", `<div class="demo" role="alert"><b>Mensalidade vencida: modo de consulta.</b>
        Pode rever as suas informações e <button class="link" type="button" data-tab="relatorios" data-view="account">descarregar relatórios em PDF</button>.
        Não pode publicar, editar, cotar, pagar cotações nem avaliar até renovar.
        <button class="link" type="button" data-tab="mensalidade" data-view="account">Renovar a mensalidade</button></div>`);
    }
    restoreAutoSaveDrafts(target);
    if (view === "products") restoreProductDraft();
    target.classList.remove("enter");
    void target.offsetWidth;
    target.classList.add("enter");
    window.scrollTo({ top: 0 });
    /* Teclado e leitores de ecrã: levar o foco para o novo conteúdo e actualizar o título da página. */
    const heading = target.querySelector("h2");
    document.title = (heading ? heading.textContent.trim() + " · " : "") + SITE.name;
    (heading || target).setAttribute("tabindex", "-1");
    (heading || target).focus({ preventScroll: true });

  } catch (error) {
    target.innerHTML = `<div class="demo" role="alert">${esc(friendly(error))}</div>`;
  }
}

const SUBMIT_HANDLERS = {
  "login-form": doLogin,
  "signup-form": doSignup,
  "forgot-form": doForgot,
  "recovery-form": doRecovery,
  "profile-form": saveProfile,
  "product-form": createProduct,
  "edit-form": saveProduct,
  "password-form": changePassword,
  "payment-form": submitPayment,
  "confirm-form": submitConfirm,
  "reject-form": submitReject,
  "fees-form": saveFees,
  "admin-create-form": createAdminAccount,
  "admin-edit-form": saveSecondaryAdminPermissions,
  "admin-invite-password-form": completeAdminInvite,
  "support-ticket-form": createSupportTicket,
  "support-reply-form": sendSupportReply,
  "support-admin-reply-form": sendAdminSupportReply
};

function bindEvents() {
  document.addEventListener("submit", event => {
    if (event.target.classList?.contains("review-form")) return submitReview(event);
    if (event.target.classList?.contains("account-form")) return saveAccount(event);
    const handler = SUBMIT_HANDLERS[event.target.id];
    if (handler) handler(event);
  });

  document.addEventListener("click", event => {
    const el = event.target.closest?.(
      "[data-view],[data-legal],[data-approve],[data-reject],[data-verify],[data-status],[data-doc],[data-profile],#doc-upload,[data-hide],[data-quote],[data-edit],[data-tab],[data-ptab],[data-readall],[data-proof],[data-pay],[data-toggle-password],#menu-toggle,#logout,#admin-permissions-all,#admin-permissions-none,[data-manager-edit],[data-manager-toggle],[data-support-open],[data-support-close],[data-quote-detail]"
    );
    if (!el) return;
    event.preventDefault();
    const d = el.dataset;
    if (d.togglePassword) {
      const field = document.getElementById(d.togglePassword);
      if (!field) return;
      const reveal = field.type === "password";
      field.type = reveal ? "text" : "password";
      el.setAttribute("aria-pressed", String(reveal));
      el.setAttribute("aria-label", reveal ? "Ocultar palavra-passe" : "Mostrar palavra-passe");
      el.title = reveal ? "Ocultar palavra-passe" : "Mostrar palavra-passe";
      el.textContent = reveal ? "◎" : "◉";
      return;
    }
    if (d.supportOpen) return openSupportTicket(d.supportOpen);
    if (d.supportClose) return resolveSupportTicket(d.supportClose);
    if (d.quoteDetail) { viewParam = d.quoteDetail; return renderView("quote-detail"); }
    if (d.managerEdit) return editSecondaryAdmin(d.managerEdit);
    if (d.managerToggle) return toggleSecondaryAdmin(d.managerToggle);
    if (el.id === "admin-permissions-all") {
      document.querySelectorAll('input[name="admin-permission"]').forEach(x => x.checked = true);
      return;
    }
    if (el.id === "admin-permissions-none") {
      document.querySelectorAll('input[name="admin-permission"]').forEach(x => x.checked = false);
      return;
    }
    if (el.id === "menu-toggle") {
      const bar = document.querySelector(".bar");
      const open = bar.classList.toggle("open");
      el.setAttribute("aria-expanded", String(open));
      return;
    }
    if (el.id === "logout") {
      confirmDialog("Tens a certeza de que desejas sair?", "Sair").then(ok => { if (ok) signOut(); });
      return;
    }
    if (d.legal) return openLegal(d.legal);
    if (d.tab && d.view === "account") { accountTab = d.tab; return renderView("account"); }
    if (d.view) return renderView(d.view);
    if (d.approve) return moderateProduct(d.approve, "aprovado");
    if (d.reject) return moderateProduct(d.reject, "rejeitado");
    if (d.verify) { const [id, v] = d.verify.split("|"); return setVerified(id, v === "1"); }
    if (d.status) { const [id, s] = d.status.split("|"); return setStatus(id, s); }
    if (d.doc) return viewDocument(d.doc);
    if (el.id === "doc-upload") return uploadDocuments($("#doc-front")?.files?.[0], $("#doc-back")?.files?.[0]);
    if (d.profile) { viewParam = d.profile; return renderView("profile"); }
    if (d.quote) return openQuoteForm(d.quote);
    if (d.edit) return openEditProduct(d.edit);
    if (d.tab) { accountTab = d.tab; return renderView("account"); }
    if (d.ptab) { productsTab = d.ptab; return renderView("products"); }
    if (d.readall !== undefined) return markNotificationsRead();
    if (d.proof) return viewProof(d.proof);
    if (d.pay) { const [id, action] = d.pay.split("|"); return paymentAction(id, action); }
    if (d.hide) { const [id, h] = d.hide.split("|"); return moderateReview(id, h === "1"); }
  });

  document.addEventListener("change", event => {
    const t = event.target;
    saveAutoDraftFromElement(t);
    if (t.closest?.("#product-form") && PRODUCT_DRAFT_FIELDS.includes(t.id)) saveProductDraft();
    if (t.id === "avatar-file") uploadAvatar(t.files[0]);
    else if (t.id === "doc-upload") uploadDocuments($("#doc-front")?.files?.[0], $("#doc-back")?.files?.[0]);
    else if (t.id === "prov" || t.id === "role-filter") repaintGrid();
    else if (t.id === "pay-fstatus" || t.id === "pay-fmethod") { payFilter = { status: $("#pay-fstatus").value, method: $("#pay-fmethod").value }; renderView("payments"); }
  });

  document.addEventListener("input", event => {
    saveAutoDraftFromElement(event.target);
    if (event.target.id === "q") repaintGrid();
    else if (event.target.closest?.("#product-form") && PRODUCT_DRAFT_FIELDS.includes(event.target.id)) saveProductDraft();
  });
}

// ======================================================
// Assistência: tickets do comprador, agricultor e administração
// ======================================================
const SUPPORT_CATEGORY = {
  conta: "Conta e acesso", pagamentos: "Pagamentos", cotacoes: "Cotações e vendas", produtos: "Produtos",
  transporte: "Transporte", problemas_tecnicos: "Problema técnico", outros: "Outro"
};
const SUPPORT_STATUS = {
  aberto: "Aberto",
  em_analise: "Em análise",
  aguarda_utilizador: "A aguardar a sua resposta",
  em_atendimento: "Em atendimento",
  resolvido: "Resolvido",
  fechado: "Fechado"
};
const supportCategory = c => SUPPORT_CATEGORY[c] || c || "Outro";
const supportStatus = st => SUPPORT_STATUS[st] || String(st || "").replaceAll("_", " ");

async function supportView() {
  // A listagem é feita por RPC SECURITY DEFINER; não depende de SELECT directo
  // numa tabela protegida por RLS sem políticas de leitura.
  const { data, error } = await app.rpc("support_list_my_tickets");
  if (error) throw error;
  const tickets = [...(data || [])].sort((a, b) =>
    new Date(b.created_at || 0) - new Date(a.created_at || 0)
  ).slice(0, 50);
  const rows = tickets.map(t => `
    <article class="card">
      <div class="row" style="justify-content:space-between;gap:12px;flex-wrap:wrap">
        <b>${esc(t.subject)}</b><span class="badge ${t.status === "resolvido" ? "ok" : ""}">${esc(supportStatus(t.status))}</span>
      </div>
      <p class="mu">${esc(supportCategory(t.category))} · ${esc(t.priority)} · ${fmtDate(t.created_at)}</p>
      <button class="btn o" type="button" data-support-open="${esc(t.id)}">Ver conversa</button>
    </article>`).join("");
  return `<h2>Assistência</h2><p class="mu">Abra um pedido de assistência ou acompanhe as respostas da equipa AgroLink.</p>
    <section class="card"><h3>Novo pedido</h3><div id="support-notice"></div>
      <form id="support-ticket-form"><label for="st-subject">Assunto</label><input id="st-subject" maxlength="140" minlength="5" required>
      <div><label for="st-category">Categoria</label><select id="st-category" required>
        ${Object.entries(SUPPORT_CATEGORY).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></div>
      <label for="st-message">Descreva o problema (mín. 10 caracteres)</label><textarea id="st-message" rows="4" minlength="10" maxlength="3000" required></textarea>
      <p class="mu">Nunca envie palavras-passe, PIN da carteira móvel ou códigos recebidos por SMS.</p>
      <button class="btn" type="submit" id="st-submit">Enviar pedido</button></form></section>
    <h3>Os meus pedidos</h3><div class="grid wide">${rows || '<p class="mu">Ainda não abriu pedidos de assistência.</p>'}</div>`;
}

async function createSupportTicket(event) {
  event.preventDefault();
  if (busy) return;
  const subject = $("#st-subject").value.trim(), message = $("#st-message").value.trim();
  if (subject.length < 5) return showError(new Error("Indique um assunto com pelo menos 5 caracteres."));
  if (message.length < 10) return showError(new Error("Descreva o problema com pelo menos 10 caracteres."));
  busy = true;
  $("#st-submit").disabled = true;
  try {
    const { error } = await app.rpc("create_support_ticket", {
      p_subject: subject,
      p_category: $("#st-category").value,
      p_priority: "normal",
      p_message: message
    });
    if (error) throw error;
    clearAutoSaveDraft(event.target);
    busy = false;
    await renderView("support");
    showNotice("Pedido enviado. A equipa de assistência irá responder.");
  } catch (e) {
    showError(e);
    if ($("#st-submit")) $("#st-submit").disabled = false;
  } finally { busy = false; }
}

async function openSupportTicket(id) {
  // A função valida se o utilizador é o requerente ou se tem permissão de assistência.
  const { data: ticket, error } = await app.rpc("support_get_ticket", {
    p_ticket_id: id
  });
  if (error) return showError(error);
  if (!ticket) {
    return showError(new Error("Pedido não encontrado ou sem autorização para o consultar."));
  }

  // As mensagens são obtidas pela função existente, que também valida a autorização.
  const { data: msgs, error: me } = await app.rpc(
    "support_get_ticket_messages",
    { p_ticket_id: id }
  );
  if (me) return showError(me);

  const closed = ["resolvido", "fechado"].includes(ticket.status);
  const canReply = profile?.role !== "administrador"
    || adminOwnerState === true
    || (Array.isArray(adminPermissions) && adminPermissions.includes("reply_support_tickets"));
  const box = openModal(`<h3>${esc(ticket.subject)}</h3><p class="mu">${esc(supportCategory(ticket.category))} · ${esc(supportStatus(ticket.status))}</p>
    <div class="support-thread">${(msgs || []).map(m => `<article class="card"><p>${esc(m.message)}</p><p class="mu">${m.sender_id === session.user.id ? "Você" : "Assistência AgroLink"} · ${fmtDate(m.created_at)}</p></article>`).join("") || '<p class="mu">Sem mensagens.</p>'}</div>
    ${!closed && canReply ? `<form id="support-reply-form" data-id="${esc(id)}"><label for="str-message">Responder</label><textarea id="str-message" rows="3" minlength="2" maxlength="3000" required></textarea><button class="btn" type="submit">Enviar resposta</button></form>` : (closed ? '<p class="mu">Este pedido está resolvido ou fechado.</p>' : '<p class="mu">A sua conta não tem permissão para responder a este pedido.</p>')}`);
  box.dataset.ticketId = id;
}

async function sendSupportReply(event) {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  const id = form.dataset.id, message = $("#str-message").value.trim();
  if (message.length < 2) return;
  busy = true;
  try {
    const { error } = await app.rpc("reply_support_ticket", { p_ticket: id, p_message: message });
    if (error) throw error;
    clearAutoSaveDraft(form);
    closeModals();
    busy = false;
    await openSupportTicket(id);
  } catch (e) {
    showError(e);
  } finally { busy = false; }
}

async function supportAdminView() {
  const { data, error } = await app.rpc("admin_list_support_tickets");
  if (error) throw error;
  const canResolve = adminOwnerState === true
    || (Array.isArray(adminPermissions) && adminPermissions.includes("resolve_support_tickets"));
  const rows = (data || []).map(t=>`<article class="card"><div class="row" style="justify-content:space-between;gap:12px;flex-wrap:wrap"><b>${esc(t.subject)}</b><span class="badge">${esc(supportStatus(t.status))}</span></div>
    <p class="mu">${esc(t.user_name || "Utilizador")} · ${esc(t.user_role)} · ${esc(supportCategory(t.category))} · ${esc(t.priority)} · ${fmtDate(t.created_at)}</p>
    <button class="btn" type="button" data-support-open="${esc(t.id)}">Abrir pedido</button>
    ${canResolve && !["resolvido", "fechado"].includes(t.status) ? `<button class="btn o" type="button" data-support-close="${esc(t.id)}">Resolver</button>` : ""}</article>`).join("");
  return `<h2>Assistência — Administração</h2><p class="mu">Pedidos submetidos por agricultores e compradores.</p><div class="grid wide">${rows || '<p class="mu">Não existem pedidos de assistência.</p>'}</div>`;
}

async function sendAdminSupportReply(event) { return sendSupportReply(event); }
async function resolveSupportTicket(id) {
  const { error } = await app.rpc("admin_resolve_support_ticket", { p_ticket: id });
  if (error) return showError(error);
  await renderView("support-admin"); showNotice("Pedido marcado como resolvido.");
}


// ======================================================
// 17. INICIALIZAÇÃO
// ======================================================

async function init() {
  showSplash();
  bindEvents();
  document.addEventListener("consentchange", () => { if (currentView === "contacts") renderView("contacts"); });

  const copy = $("#copy");
  if (copy) copy.textContent = `© ${SITE.year} ${SITE.name}. Todos os direitos reservados.`;

  if (!app) {
    $("#app").innerHTML = `
      <div class="demo">
        Não foi possível carregar o SDK do Supabase.
        Verifique a ligação à internet e actualize a página.
      </div>`;
    return;
  }

  if (/type=recovery/.test(location.hash)) recoveryMode = true;

  // Ligações de e-mail expiradas ou já usadas chegam como #error=...&error_code=otp_expired.
  let linkProblem = "";
  if (/(^#|&)error=/.test(location.hash)) {
    const hp = new URLSearchParams(location.hash.replace(/^#/, ""));
    linkProblem = hp.get("error_code") === "otp_expired"
      ? "A ligação do e-mail expirou ou já foi utilizada. Peça uma nova (por exemplo em «Esqueci a palavra-passe»)."
      : "Não foi possível validar a ligação do e-mail. Peça uma nova ligação e tente de novo.";
    history.replaceState(null, "", location.pathname + location.search);
  }

  app.auth.onAuthStateChange((event, newSession) => {
    if (event === "INITIAL_SESSION") return;
    session = newSession;
    // Renovação do token e alteração de dados não devem recarregar a aplicação (perdia-se o ecrã e os formulários).
    if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
    // Ao voltar ao separador o SDK volta a emitir SIGNED_IN para a mesma conta: ignorar.
    if (event === "SIGNED_IN" && profile && newSession?.user?.id === lastUserId) return;

    if (event === "PASSWORD_RECOVERY") {
      recoveryMode = true;
      profile = null;
      renderView("recovery");
      return;
    }

    if (!newSession) {
      closeModals();
      clearSessionState();
      lastUserId = null;
      renderView("catalog");
      return;
    }

    // Executar fora do callback de autenticação.
    window.setTimeout(() => { loadProfile().catch(showError); }, 0);
  });

  const { data, error } = await app.auth.getSession();
  if (error) showError(error);
  session = data?.session ?? null;

  if (recoveryMode) {
    await renderView("recovery");
    return;
  }

  try {
    await loadProfile();
    if (linkProblem) { if (!profile) await renderView("login"); showError(new Error(linkProblem)); }
  } catch (error) {
    await app.auth.signOut();
    session = null;
    clearSessionState();
    await renderView("catalog");
    showError(error);
  }
}
// ======================================================
// 17b. COTAÇÕES, AVALIAÇÕES BILATERAIS E PERFIS PÚBLICOS
// ======================================================
const STATUS_LABEL = {
  pendente: "Pendente", respondida: "Respondida", em_negociacao: "Em negociação",
  aceite: "Aceite", confirmado: "Confirmado", recusada: "Recusada", concluida: "Concluída", cancelada: "Cancelada"
};

function reviewBlock(q, mine, otherName) {
  if (mine) {
    return mine.published_at
      ? `<p>✔ Avaliação publicada: ${starsOnly(mine.rating)} <span class="mu">(${esc(mine.rating)}/5)</span></p>
         ${mine.comment ? `<p class="mu">“${esc(mine.comment)}”</p>` : ""}`
      : `<p class="mu">🔒 Avaliação enviada (${esc(mine.rating)}/5). Fica privada até ${esc(otherName)} também avaliar;
         só então as duas são publicadas em simultâneo.</p>`;
  }
  return `
    <form class="review-form" data-q="${esc(q.id)}">
      <p><b>Avaliar ${esc(otherName)}</b></p>
      <div class="rate" role="radiogroup" aria-label="Estrelas">
        ${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="r-${esc(q.id)}-${n}" name="rating-${esc(q.id)}" value="${n}"><label for="r-${esc(q.id)}-${n}" title="${n} estrela(s)">★</label>`).join("")}
      </div>
      <label for="c-${esc(q.id)}">Comentário (opcional)</label>
      <textarea id="c-${esc(q.id)}" maxlength="1000" rows="3" placeholder="Sem ligações, e-mails nem linguagem ofensiva."></textarea>
      <p class="mu">A sua avaliação fica privada e só é publicada, em simultâneo com a da outra parte, quando ambos tiverem avaliado.</p>
      <button class="btn" type="submit">Enviar avaliação</button>
    </form>`;
}

/* (a lista de cotações passou para activityView, dentro de Minha conta) */

async function submitReview(event) {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  const quotationId = form.dataset.q;
  const rating = Number(form.querySelector('input[type="radio"]:checked')?.value);
  const comment = form.querySelector("textarea").value.trim();
  if (!requireActiveAccount("enviar avaliações")) return;
  if (!rating) return showError(new Error("Escolha de 1 a 5 estrelas."));
  if (/(https?:\/\/|www\.|[\w.-]+@[\w.-]+\.\w{2,})/i.test(comment)) {
    return showError(new Error("O comentário não pode conter ligações nem e-mails."));
  }
  busy = true;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const { data, error } = await app.rpc("submit_review", {
      p_quotation: quotationId, p_rating: rating, p_comment: comment || null
    });
    if (error) throw error;
    busy = false;
    clearAutoSaveDraft(form);
    viewParam = quotationId;
    await renderView("quote-detail");
    showNotice(data === true
      ? "Avaliação enviada. As duas avaliações foram publicadas."
      : "Avaliação enviada. Será publicada quando a outra parte também avaliar.");
  } catch (error) {
    showError(error);
    button.disabled = false;
  } finally {
    busy = false;
  }
}

async function profileView(id) {
  const [profileResult, reviewsResult] = await Promise.all([
    app.from("public_directory_safe").select("*").eq("id", id).maybeSingle(),
    app.from("public_reviews").select("*").eq("reviewed_id", id)
      .order("published_at", { ascending: false }).limit(50)
  ]);
  const p = profileResult.data;
  if (!p) throw new Error("Perfil não encontrado.");
  const list = (reviewsResult.data || []).map(r => `
    <article class="card">
      <p>${starsOnly(r.rating)} <b>${esc(r.reviewer_name)}</b>
        <span class="mu">· ${esc(ROLE_LABEL[r.reviewer_role] || r.reviewer_role)} · ${new Date(r.published_at).toLocaleDateString("pt-MZ")}</span></p>
      ${r.comment ? `<p>${esc(r.comment)}</p>` : r.comment_hidden ? `<p class="mu">Comentário ocultado pela administração.</p>` : ""}
    </article>`).join("");

  return `
    <button class="link" type="button" data-view="directory">← Voltar ao diretório</button>
    <div class="card">
      <div class="profile-head">
        <img class="avatar-lg" src="${esc(avatarUrl(p.avatar_path))}" alt="">
        <div>
          <h2 style="margin:0">${esc(p.company_name || p.full_name)}</h2>
          <p class="mu">${esc(ROLE_LABEL[p.role] || p.role)} · ${esc([p.locality, p.district, p.province].filter(Boolean).join(", "))}</p>
          <p>${badge(p.verified)} ${stars(p.rating_avg, p.rating_count)}</p>
          <p class="mu">Contacto pessoal protegido pela plataforma.</p>
        </div>
      </div>
    </div>
    <h3>Avaliações publicadas</h3>
    ${list || `<p class="mu">Ainda não há avaliações publicadas.</p>`}`;
}

async function reviewsAdminView() {
  const { data, error } = await app.from("reviews")
    .select(`id, rating, comment, comment_hidden, published_at,
      reviewer:profiles!reviews_reviewer_id_fkey(full_name),
      reviewed:profiles!reviews_reviewed_id_fkey(full_name)`)
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(100);
  if (error) throw error;

  const rows = (data || []).map(r => `
    <tr>
      <td>${esc(r.reviewer?.full_name || "—")} → ${esc(r.reviewed?.full_name || "—")}</td>
      <td>${starsOnly(r.rating)}</td>
      <td style="white-space:normal;min-width:220px">${r.comment ? esc(r.comment) : "—"}${r.comment_hidden ? ` <span class="badge">oculto</span>` : ""}</td>
      <td>${new Date(r.published_at).toLocaleDateString("pt-MZ")}</td>
      <td>${r.comment ? `<button class="btn o" type="button" data-hide="${r.id}|${r.comment_hidden ? 0 : 1}">${r.comment_hidden ? "Repor comentário" : "Ocultar comentário"}</button>` : ""}</td>
    </tr>`).join("");

  return `
    <h2>Avaliações publicadas</h2>
    <div id="admin-notice"></div>
    <div class="tw card"><table>
      <tr><th>Quem avaliou → quem foi avaliado</th><th>Estrelas</th><th>Comentário</th><th>Data</th><th></th></tr>
      ${rows || `<tr><td colspan="5" class="mu">Ainda não há avaliações publicadas.</td></tr>`}
    </table></div>`;
}

async function moderateReview(id, hide) {
  if (busy) return;
  busy = true;
  try {
    const { error } = await app.rpc("admin_moderate_review", { p_review: id, p_hide: hide, p_note: null });
    if (error) throw error;
    busy = false;
    await renderView("reviews");
    showAdminMessage(hide ? "Comentário ocultado." : "Comentário reposto.");
  } catch (error) {
    busy = false;
    showAdminMessage("Não foi possível concluir: " + friendly(error), true);
  }
}

// ======================================================
// 17c. FASE B: MINHA CONTA, COTAÇÕES, TERMOS, PRODUTOS
// ======================================================
const MOD_LABEL = { pendente: "Pendente", aprovado: "Aprovado", rejeitado: "Rejeitado" };
const BOUGHT_LABEL = {
  pendente: "Pendente", respondida: "Pendente", em_negociacao: "Pendente",
  aceite: "Aprovado", recusada: "Rejeitado", cancelada: "Rejeitado", concluida: "Concluído"
};

// ---- Termos de Uso por versão (aceitar uma única vez por versão)
async function termsAccepted() {
  const { data, error } = await app.from("terms_acceptances").select("id")
    .eq("user_id", session.user.id).eq("version", SITE.termsVersion).maybeSingle();
  if (error) throw error; // falha fechada: sem confirmar a aceitação não se avança
  return !!data;
}

function termsGate() {
  return new Promise(resolve => {
    const box = document.createElement("div");
    box.className = "modal";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("data-locked", "1"); // não se fecha com Escape: tem de aceitar ou sair
    box.innerHTML = `<div class="modal-card"><div id="gate-notice"></div>${termsHtml()}
      <label class="check"><input type="checkbox" id="gate-ok"><span>Li e aceito os Termos de Uso (versão ${esc(SITE.termsVersion)}).</span></label>
      <div class="actions"><button type="button" class="btn" id="gate-accept">Aceitar e continuar</button>
      <button type="button" class="btn o" id="gate-leave">Não aceitar os termos</button></div></div>`;
    document.body.appendChild(box);
    const warn = text => { box.querySelector("#gate-notice").innerHTML = `<div class="demo" role="alert">${esc(text)}</div>`; };
    box.querySelector("#gate-leave").addEventListener("click", async () => { box.remove(); await signOut(); resolve(false); });
    box.querySelector("#gate-accept").addEventListener("click", async () => {
      if (!box.querySelector("#gate-ok").checked) return warn("Marque a caixa para aceitar os Termos de Uso.");
      const { error } = await app.rpc("accept_terms", { p_version: SITE.termsVersion });
      if (error) return warn(friendly(error));
      box.remove();
      resolve(true);
    });
  });
}

// ---- Minha conta (separadores)
async function accountView() {
  const isAdmin = profile.role === "administrador";
  const pending = isPendingAccount();
  const tabs = [["perfil", "Perfil"]];
  if (!isAdmin) {
    if (!pending) tabs.push(["actividade", "Actividade e operações"]);
    tabs.push(["notificacoes", "Notificações"], ["mensalidade", "Mensalidade e pagamentos"]);
    if (!pending) tabs.push(["relatorios", "Relatórios (PDF)"]);
  }
  tabs.push(["seguranca", "Segurança e privacidade"]);
  if (!tabs.some(t => t[0] === accountTab)) accountTab = "perfil";

  const body = accountTab === "actividade" ? await activityView()
    : accountTab === "notificacoes" ? await notificationsView()
    : accountTab === "mensalidade" ? await feeView()
    : accountTab === "relatorios" ? reportsViewHtml()
    : accountTab === "seguranca" ? await securityView()
    : await profileTabView();

  return `
    <h2>Minha conta</h2>
    ${pending ? `<div class="demo" role="status"><b>Conta por validar</b><p>A sua conta está em análise. Pode completar o perfil, enviar o documento de identificação e submeter o pagamento da mensalidade. As operações comerciais ficam disponíveis depois da aprovação.</p></div>` : ""}
    <div class="tabs" role="tablist">
      ${tabs.map(([k, l]) => `<button type="button" role="tab" aria-selected="${accountTab === k}" class="${accountTab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}
    </div>
    <div id="notice"></div>
    <div role="tabpanel" aria-label="${esc((tabs.find(t => t[0] === accountTab) || [])[1] || "")}">${body}</div>`;
}

async function notificationsView() {
  const { data, error } = await app.from("notifications")
    .select("id, title, body, is_read, created_at, quotation_id").eq("user_id", session.user.id)
    .order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  const unread = (data || []).filter(n => !n.is_read).length;
  const list = (data || []).map(n => `
    <article class="card ${n.is_read ? "" : "unread"}">
      <p><b>${esc(n.title)}</b> <span class="mu">· ${new Date(n.created_at).toLocaleString("pt-MZ")}</span></p>
      ${n.body ? `<p>${esc(n.body)}</p>` : ""}
      ${n.quotation_id ? `<button class="btn o" type="button" data-quote-detail="${esc(n.quotation_id)}">Ver detalhes da cotação</button>` : ""}
    </article>`).join("");
  return `
    <p class="mu">${unread ? `${unread} por ler.` : "Tudo lido."}
      ${unread ? `<button class="link" type="button" data-readall="">Marcar todas como lidas</button>` : ""}</p>
    ${list || `<p class="mu">Ainda não tem notificações.</p>`}`;
}

async function markNotificationsRead() {
  const { error } = await app.from("notifications").update({ is_read: true })
    .eq("user_id", session.user.id).eq("is_read", false);
  if (error) return showError(error);
  await renderView("account");
}

async function securityView() {
  const { data } = await app.from("terms_acceptances").select("version, accepted_at")
    .eq("user_id", session.user.id).order("accepted_at", { ascending: false }).limit(1);
  const t = data && data[0];
  return `
    <div class="card" style="max-width:720px">
      <h3>Alterar palavra-passe</h3>
      <form id="password-form">
        <div class="f">
          <div><label for="pw1">Nova palavra-passe (mín. 10)</label>
            ${passwordField("pw1", 'minlength="10" maxlength="72" autocomplete="new-password" required')}</div>
          <div><label for="pw2">Repetir palavra-passe</label>
            ${passwordField("pw2", 'minlength="10" maxlength="72" autocomplete="new-password" required')}</div>
        </div>
        <button class="btn" type="submit" id="pw-submit">Alterar palavra-passe</button>
      </form>
    </div>
    <div class="card" style="max-width:720px">
      <h3>Privacidade</h3>
      <p>O seu número de telefone não é apresentado publicamente. É utilizado apenas nas operações autorizadas da sua conta.</p>
      <p>${t ? `Aceitou os Termos de Uso (versão ${esc(t.version)}) em ${new Date(t.accepted_at).toLocaleDateString("pt-MZ")}.` : "Ainda não há aceitação de Termos registada."}</p>
      <p><a href="#" data-legal="terms">Termos de Uso</a> · <a href="#" data-legal="privacy">Política de Privacidade</a></p>
    </div>
    ${await privacyCardHtml()}
    <div class="card" style="max-width:720px"><button class="btn btn-logout" type="button" id="logout">Sair da conta</button></div>`;
}

async function changePassword(event) {
  event.preventDefault();
  if (busy) return;
  const p1 = $("#pw1").value;
  const p1Issue = passwordProblem(p1, session?.user?.email || "");
  if (p1Issue) return showError(new Error(p1Issue));
  if (p1 !== $("#pw2").value) return showError(new Error("As palavras-passe não coincidem."));
  busy = true;
  $("#pw-submit").disabled = true;
  try {
    const { error } = await app.auth.updateUser({ password: p1 });
    if (error) throw error;
    busy = false;
    await renderView("account");
    showNotice("Palavra-passe alterada com sucesso.");
  } catch (error) {
    showError(error);
    if ($("#pw-submit")) $("#pw-submit").disabled = false;
  } finally {
    busy = false;
  }
}

// ---- Actividade e operações (cotações)






// ---- Comprador: Meus produtos (compras e operações)
async function boughtView() {
  const { data, error } = await app.from("quotation_items")
    .select(`quantity, unit, offered_unit_price_mzn, created_at, product:products(name),
      quotation:quotations(id, status, farmer:profiles!quotations_farmer_id_fkey(full_name, company_name))`)
    .order("created_at", { ascending: false }).limit(60);
  if (error) throw error;
  const cards = (data || []).map(i => `
    <article class="card">
      <h3>${esc(i.product?.name || "Produto")}</h3>
      <p>${esc(i.quantity)} ${esc(i.unit)}${i.offered_unit_price_mzn != null ? ` · ${Number(i.offered_unit_price_mzn).toLocaleString("pt-MZ")} MT/${esc(i.unit)}` : ""}</p>
      <p class="mu">Agricultor: ${esc(i.quotation?.farmer?.company_name || i.quotation?.farmer?.full_name || "—")}</p>
      <p><span class="badge">${esc(BOUGHT_LABEL[i.quotation?.status] || "—")}</span>
        <span class="mu">${esc(STATUS_LABEL[i.quotation?.status] || "")}</span></p>
      <button class="link" type="button" data-quote-detail="${esc(i.quotation?.id || "")}">Ver detalhes da cotação</button>
    </article>`).join("");
  return `
    <h2>Meus produtos</h2>
    <p class="mu">Produtos das suas cotações e compras, com o estado de cada operação.</p>
    <div class="grid">${cards || `<p class="mu">Ainda não pediu cotações. Vá a «Produtos disponíveis» e escolha «Solicitar cotação».</p>`}</div>`;
}

// ---- Solicitar cotação a partir do produto
function quoteButton(p) {
  if (!profile) return `<button class="btn" type="button" data-view="login">Entrar para solicitar cotação</button>`;
  if (isPendingAccount() && profile.role === "comprador") return `<p class="mu">A sua conta aguarda validação. Poderá solicitar cotações depois da aprovação.</p>`;
  if (profile.status !== "ativo" || profile.role !== "comprador") return "";
  return `<button class="btn" type="button" data-quote="${esc(p.id)}">Solicitar cotação</button>`;
}

function openModal(html) {
  const box = document.createElement("div");
  box.className = "modal";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.innerHTML = `<div class="modal-card"><button class="lb-close" type="button" aria-label="Fechar">✕</button>${html}</div>`;
  box.addEventListener("click", e => { if (e.target === box || e.target.closest(".lb-close")) box.remove(); });
  document.body.appendChild(box);
  restoreAutoSaveDrafts(box);
  box.querySelector(".lb-close")?.focus();
  return box;
}



// ---- Agricultor: separadores e edição de produtos
function productsTabsHtml() {
  return `<div class="tabs" role="tablist">
    <button type="button" role="tab" class="${productsTab === "upload" ? "on" : ""}" data-ptab="upload">Carregar produtos</button>
    <button type="button" role="tab" class="${productsTab === "list" ? "on" : ""}" data-ptab="list">Ver produtos carregados</button>
  </div>`;
}

function openEditProduct(id) {
  if (!requireActiveAccount("editar produtos")) return;
  const p = productsCache.find(x => x.id === id);
  if (!p) return;
  openModal(`
    <h3>Editar produto</h3>
    <p class="mu">Mudar o nome ou a descrição volta a enviar o produto para moderação.</p>
    <div id="edit-notice"></div>
    <form id="edit-form" data-id="${esc(id)}">
      <div class="f">
        <div><label for="e-name">Nome</label><input id="e-name" maxlength="150" required value="${esc(p.name)}"></div>
        <div><label for="e-cat">Categoria</label><select id="e-cat">${categoriesCache.map(c => `<option value="${c.id}" ${c.id === p.category_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div><label for="e-desc">Descrição</label><textarea id="e-desc" rows="3">${esc(p.description || "")}</textarea></div>
        <div><label for="e-price">Preço em MT</label><input id="e-price" type="number" min="0.01" step="0.01" required value="${esc(p.price_mzn)}"></div>
        <div><label for="e-qty">Quantidade disponível</label><input id="e-qty" type="number" min="0" step="0.01" required value="${esc(p.quantity)}"></div>
        <div><label for="e-unit">Unidade</label><select id="e-unit">${["kg", "tonelada", "saco", "unidade", "caixa"].map(u => `<option ${u === p.unit ? "selected" : ""}>${u}</option>`).join("")}</select></div>
        <div><label for="e-prov">Província</label><select id="e-prov">${PROVINCES.map(x => `<option ${x === p.province ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
        <div><label for="e-dist">Distrito</label><input id="e-dist" maxlength="80" required value="${esc(p.district)}"></div>
        <div><label for="e-loc">Localidade</label><input id="e-loc" maxlength="80" value="${esc(p.locality || "")}"></div>
        <div><label for="e-harv">Época de colheita</label><input id="e-harv" maxlength="100" value="${esc(p.harvest_period || "")}"></div>
      </div>
      <label class="check"><input type="checkbox" id="e-active" ${p.active ? "checked" : ""}><span>Produto disponível (desmarque para o desactivar)</span></label>
      <button class="btn" type="submit" id="edit-submit">Guardar alterações</button>
    </form>`);
}

async function saveProduct(event) {
  event.preventDefault();
  if (!requireActiveAccount("editar produtos")) return;
  if (busy) return;
  const warn = text => { const n = $("#edit-notice"); if (n) n.innerHTML = `<div class="demo" role="alert">${esc(text)}</div>`; };
  const price = Number($("#e-price").value);
  if (!(price > 0)) return warn("Indique um preço válido.");
  busy = true;
  $("#edit-submit").disabled = true;
  try {
    const { error } = await app.from("products").update({
      name: $("#e-name").value.trim(),
      category_id: Number($("#e-cat").value),
      description: $("#e-desc").value.trim() || null,
      price_mzn: price,
      quantity: Number($("#e-qty").value),
      unit: $("#e-unit").value,
      province: $("#e-prov").value,
      district: $("#e-dist").value.trim(),
      locality: $("#e-loc").value.trim() || null,
      harvest_period: $("#e-harv").value.trim() || null,
      active: $("#e-active").checked
    }).eq("id", event.target.dataset.id).eq("farmer_id", session.user.id);
    if (error) throw error;
    busy = false;
    clearAutoSaveDraft(event.target);
    document.querySelector(".modal")?.remove();
    productsTab = "list";
    await renderView("products");
    showProductMessage("Produto actualizado.");
  } catch (error) {
    warn(friendly(error));
    if ($("#edit-submit")) $("#edit-submit").disabled = false;
  } finally {
    busy = false;
  }
}

// ======================================================
// 17d. FASE C: MENSALIDADES E PAGAMENTOS (M-Pesa / e-Mola)
// ======================================================
const PAY_LABEL = { pendente: "Pendente", em_verificacao: "Em verificação", confirmado: "Confirmado", rejeitado: "Rejeitado" };
const MEM_LABEL = { por_pagar: "Por pagar", activa: "Activa", vencida: "Vencida" };
const METHOD_LABEL = { mpesa: "M-Pesa", emola: "e-Mola" };
const fmtMT = n => `${Number(n || 0).toLocaleString("pt-MZ", { maximumFractionDigits: 2 })} MT`;
const fmtDate = d => (d ? new Date(d).toLocaleDateString("pt-MZ") : "—");

async function viewProof(path) {
  const { data, error } = await app.storage.from("payment-proofs").createSignedUrl(path, 60);
  if (error) return showError(error);
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

async function feeView() {
  const uid = session.user.id;
  const [mem, pays, accts, legacy] = await Promise.all([
    app.rpc("my_membership"),
    app.from("payments")
      .select("id, method, reference, submitted_amount, confirmed_amount, transaction_date, status, rejection_reason, proof_path, starts_at, ends_at, created_at")
      .eq("user_id", uid).order("created_at", { ascending: false }).limit(50),
    app.from("payment_accounts").select("method, number, holder, active").eq("active", true),
    app.from("subscriptions").select("period, amount_mzn, status, paid_at").eq("user_id", uid).order("period", { ascending: false }).limit(24)
  ]);
  if (pays.error) throw pays.error;

  const m = mem.data || { state: "por_pagar", days_left: 0 };
  const fee = Number(settings["fee_" + profile.role] || SITE.fees[profile.role] || 0);
  const list = pays.data || [];
  const open = list.find(p => ["pendente", "em_verificacao"].includes(p.status));

  // Uma mensalidade activa cobre os primeiros 30 dias restantes.
  // Apenas os blocos completos adicionais são considerados adiantamento.
  const remainingDays = Number(m.days_left || 0);
  const prepaidMonths = m.state === "activa" && remainingDays > 30
    ? Math.floor((remainingDays - 1) / 30)
    : 0;
  const advancedAmount = prepaidMonths * fee;
  // Opção A: não acumular dívidas de vários meses.
  // Enquanto não houver mensalidade activa, é apresentado apenas um mês em dívida.
  const debtAmount = m.state === "activa" ? 0 : fee;
  const methods = (accts.data || []).filter(a => a.number);
  const today = new Date().toISOString().slice(0, 10);

  const warning = m.state === "vencida"
    ? `<p class="demo" role="alert">A sua mensalidade está vencida. Submeta um novo pagamento para a renovar.</p>`
    : m.state === "activa" && m.days_left <= 7
      ? `<p class="demo" role="alert">A sua mensalidade termina em ${esc(m.days_left)} dia(s). Pode renovar já.</p>` : "";

  const status = `
    <div class="card" style="max-width:720px">
      <h3>Minha mensalidade</h3>
      <p class="mu"><b>Sem renovação automática:</b> nunca debitamos nada sem o seu pedido. Cada período de 30 dias só começa depois de pagar e a administração confirmar. Avisamos aqui quando faltarem 7 dias ou menos. Para deixar de renovar, basta não pagar; para encerrar a conta, veja «Segurança e privacidade». <a href="#" data-legal="refund">Política de Reembolso</a></p>
      <p>Estado: <span class="badge ${m.state === "activa" ? "ok" : ""}">${esc(MEM_LABEL[m.state] || m.state)}</span></p>
      <p>Montante adiantado: <b>${fmtMT(advancedAmount)}</b></p>
      <p>Em dívida: <b>${fmtMT(debtAmount)}</b></p>
      <p>Data de vencimento: <b>${fmtDate(m.valid_until)}</b></p>
      <p>Valor mensal: <b>${fmtMT(fee)}</b> por 30 dias, contados a partir da confirmação do pagamento pela administração.</p>
      ${warning}
    </div>`;

  const how = methods.length ? `
    <div class="card" style="max-width:720px">
      <h3>Como pagar</h3>
      <ol>
        <li>Pague ${fmtMT(fee)} para um dos números oficiais abaixo, fora desta plataforma.</li>
        <li>Guarde a referência da transacção e o comprovativo.</li>
        <li>Submeta os dados aqui em baixo. A administração verifica e confirma.</li>
      </ol>
      ${methods.map(a => `<p><b>${esc(METHOD_LABEL[a.method])}:</b> ${esc(a.number)}${a.holder ? ` · ${esc(a.holder)}` : ""}</p>`).join("")}
      <p class="mu">Nunca partilhe o PIN nem a palavra-passe da sua carteira móvel.</p>
    </div>` : `<div class="card" style="max-width:720px"><p class="mu">A administração ainda não configurou os números oficiais de pagamento.</p></div>`;

  const form = open
    ? `<div class="card" style="max-width:720px"><p>Tem um pagamento <b>${esc(PAY_LABEL[open.status])}</b> (referência ${esc(open.reference)}). Aguarde a decisão da administração.</p></div>`
    : methods.length ? `
    <div class="card" style="max-width:720px">
      <h3>Submeter pagamento</h3>
      <form id="payment-form">
        <div role="radiogroup" aria-label="Método de pagamento">
          ${methods.map((a, i) => `<label class="check"><input type="radio" name="pay-method" value="${esc(a.method)}" ${i === 0 ? "checked" : ""}><span>${esc(METHOD_LABEL[a.method])}</span></label>`).join("")}
        </div>
        <div class="f">
          <div><label for="pay-ref">Referência da transacção</label><input id="pay-ref" maxlength="60" required></div>
          <div><label for="pay-phone">Telefone usado no pagamento</label><input id="pay-phone" inputmode="tel" maxlength="20" required value="${esc(profile.phone || "")}"></div>
          <div><label for="pay-amount">Valor pago (MT)</label><input id="pay-amount" type="number" min="1" step="0.01" required value="${esc(fee)}"></div>
          <div><label for="pay-date">Data da transacção</label><input id="pay-date" type="date" max="${today}" value="${today}" required></div>
          <div><label for="pay-proof">Comprovativo (PDF ou foto)</label><input id="pay-proof" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required></div>
        </div>
        <button class="btn" type="submit" id="pay-submit">Submeter pagamento</button>
      </form>
    </div>` : "";

  const rows = list.map(p => `
    <tr>
      <td>${fmtDate(p.created_at)}</td><td>${esc(METHOD_LABEL[p.method])}</td><td>${esc(p.reference)}</td>
      <td>${fmtMT(p.confirmed_amount ?? p.submitted_amount)}</td>
      <td><span class="badge ${p.status === "confirmado" ? "ok" : ""}">${esc(PAY_LABEL[p.status])}</span></td>
      <td>${p.starts_at ? `${fmtDate(p.starts_at)} a ${fmtDate(p.ends_at)}` : "—"}</td>
      <td style="white-space:normal;min-width:160px">${p.rejection_reason ? esc(p.rejection_reason) : ""}
        ${p.proof_path ? `<button class="link" type="button" data-proof="${esc(p.proof_path)}">Ver comprovativo</button>` : ""}</td>
    </tr>`).join("");

  const old = (legacy.data || []).map(r => `<tr><td>${esc(r.period)}</td><td>${fmtMT(r.amount_mzn)}</td><td>${esc(r.status)}</td><td>${fmtDate(r.paid_at)}</td></tr>`).join("");

  return `
    ${status}${how}${form}
    <h3>Histórico de pagamentos</h3>
    <div class="tw card"><table>
      <tr><th>Submetido</th><th>Método</th><th>Referência</th><th>Valor</th><th>Estado</th><th>Validade</th><th>Notas</th></tr>
      ${rows || `<tr><td colspan="7" class="mu">Ainda não submeteu pagamentos.</td></tr>`}
    </table></div>
    ${old ? `<h3>Registos anteriores (feitos pela administração)</h3>
      <div class="tw card"><table><tr><th>Período</th><th>Valor</th><th>Estado</th><th>Data</th></tr>${old}</table></div>` : ""}`;
}

async function submitPayment(event) {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  const method = form.querySelector('input[name="pay-method"]:checked')?.value;
  const reference = $("#pay-ref").value.trim();
  const phone = $("#pay-phone").value.trim();
  const amount = Number($("#pay-amount").value);
  const file = $("#pay-proof").files[0];
  if (!method) return showError(new Error("Escolha M-Pesa ou e-Mola."));
  if (reference.length < 4) return showError(new Error("Indique a referência da transacção."));
  if (!/^\+?[0-9 ]{7,20}$/.test(phone)) return showError(new Error("Telefone inválido. Exemplo: +258 84 000 0000."));
  if (!(amount > 0)) return showError(new Error("Indique o valor pago."));
  if (!file) return showError(new Error("Anexe o comprovativo do pagamento."));
  const isPdf = file.type === "application/pdf";
  if (!isPdf && !file.type.startsWith("image/")) return showError(new Error("O comprovativo deve ser um PDF ou uma fotografia."));
  if (isPdf && file.size > 5 * 1024 * 1024) return showError(new Error("O PDF deve ter no máximo 5 MB."));

  busy = true;
  const button = $("#pay-submit");
  if (button) button.disabled = true;
  let path = null;
  try {
    const body = isPdf ? file : await prepareImage(file, 1600);
    path = `${session.user.id}/${Date.now()}.${isPdf ? "pdf" : "jpg"}`;
    const upload = await app.storage.from("payment-proofs")
      .upload(path, body, { contentType: isPdf ? "application/pdf" : "image/jpeg", upsert: false });
    if (upload.error) throw upload.error;
    const { error } = await app.rpc("submit_payment", {
      p_method: method, p_reference: reference, p_payer_phone: phone, p_amount: amount,
      p_transaction_date: $("#pay-date").value, p_proof_path: path
    });
    if (error) {
      await app.storage.from("payment-proofs").remove([path]); // limpa o ficheiro se o registo falhar
      throw error;
    }
    busy = false;
    await renderView("account");
    showNotice("Pagamento submetido. Fica em verificação pela administração; será notificado da decisão.");
  } catch (error) {
    showError(error);
    if ($("#pay-submit")) $("#pay-submit").disabled = false;
  } finally {
    busy = false;
  }
}

// ---- Administrador: pagamentos, números oficiais, valores e mensalidades
async function paymentsAdminView() {
  const [pays, accts, hist, overview] = await Promise.all([
    app.from("payments")
      .select(`id, method, reference, payer_phone, submitted_amount, expected_amount, confirmed_amount, transaction_date, status,
        rejection_reason, proof_path, starts_at, ends_at, created_at, confirmed_at,
        user:profiles!payments_user_id_fkey(full_name, role)`)
      .order("created_at", { ascending: false }).limit(300),
    app.from("payment_accounts").select("method, number, holder, active"),
    app.from("payment_account_history").select("method, old_number, new_number, old_active, new_active, changed_at")
      .order("changed_at", { ascending: false }).limit(8),
    app.rpc("admin_membership_overview")
  ]);
  if (pays.error) throw pays.error;
  if (accts.error) throw accts.error;

  paymentsCache = pays.data || [];
  const rows = paymentsCache.filter(p => (!payFilter.status || p.status === payFilter.status) && (!payFilter.method || p.method === payFilter.method));
  const month = new Date().toISOString().slice(0, 7);
  const received = paymentsCache.filter(p => p.status === "confirmado" && (p.confirmed_at || "").slice(0, 7) === month);
  const total = received.reduce((sum, p) => sum + Number(p.confirmed_amount), 0);
  const ov = overview.data || [];
  const count = state => ov.filter(o => o.state === state).length;
  const byMethod = id => (accts.data || []).find(a => a.method === id) || {};

  const body = rows.map(p => `
    <tr>
      <td>${fmtDate(p.created_at)}</td>
      <td>${esc(p.user?.full_name || "—")}<br><span class="mu">${esc(ROLE_LABEL[p.user?.role] || "")}</span></td>
      <td>${esc(METHOD_LABEL[p.method])}</td>
      <td>${esc(p.reference)}<br><span class="mu">${esc(p.payer_phone)}</span></td>
      <td>${fmtMT(p.submitted_amount)}<br><span class="mu">esperado ${fmtMT(p.expected_amount)}</span></td>
      <td>${fmtDate(p.transaction_date)}</td>
      <td><span class="badge ${p.status === "confirmado" ? "ok" : ""}">${esc(PAY_LABEL[p.status])}</span>
        ${p.rejection_reason ? `<br><span class="mu">${esc(p.rejection_reason)}</span>` : ""}
        ${p.ends_at ? `<br><span class="mu">até ${fmtDate(p.ends_at)}</span>` : ""}</td>
      <td style="white-space:normal;min-width:200px">
        ${p.proof_path ? `<button class="btn o" type="button" data-proof="${esc(p.proof_path)}">Comprovativo</button>` : ""}
        ${p.status === "pendente" ? `<button class="btn o" type="button" data-pay="${esc(p.id)}|verify">Iniciar verificação</button>` : ""}
        ${["pendente", "em_verificacao"].includes(p.status) ? `<button class="btn" type="button" data-pay="${esc(p.id)}|confirm">Confirmar</button><button class="btn o" type="button" data-pay="${esc(p.id)}|reject">Rejeitar</button>` : ""}
      </td>
    </tr>`).join("");

  const accountForms = ["mpesa", "emola"].map(id => {
    const a = byMethod(id);
    return `
      <form class="account-form card" data-method="${id}">
        <h4>${esc(METHOD_LABEL[id])}</h4>
        <div class="f">
          <div><label>Número oficial</label><input class="a-number" inputmode="tel" maxlength="20" value="${esc(a.number || "")}"></div>
          <div><label>Beneficiário</label><input class="a-holder" maxlength="120" value="${esc(a.holder || "")}"></div>
        </div>
        <label class="check"><input type="checkbox" class="a-active" ${a.active ? "checked" : ""}><span>Disponível para os utilizadores</span></label>
        <button class="btn" type="submit">Guardar ${esc(METHOD_LABEL[id])}</button>
      </form>`;
  }).join("");

  const history = (hist.data || []).map(h => `<li class="mu">${new Date(h.changed_at).toLocaleString("pt-MZ")}: ${esc(METHOD_LABEL[h.method])}
    ${esc(h.old_number || "—")} → ${esc(h.new_number || "—")} (${h.new_active ? "activo" : "inactivo"})</li>`).join("");

  const overviewRows = ov.map(o => `<tr><td>${esc(o.full_name)}</td><td>${esc(ROLE_LABEL[o.role] || o.role)}</td>
    <td><span class="badge ${o.state === "activa" ? "ok" : ""}">${esc(MEM_LABEL[o.state])}</span></td><td>${fmtDate(o.valid_until)}</td></tr>`).join("");

  return `
    <h2>Pagamentos e mensalidades</h2>
    <div id="admin-notice"></div>
    <div class="grid">
      <div class="card"><div class="kpi">${fmtMT(total)}</div>Recebido este mês (${received.length})</div>
      <div class="card"><div class="kpi">${paymentsCache.filter(p => ["pendente", "em_verificacao"].includes(p.status)).length}</div>Por verificar</div>
      <div class="card"><div class="kpi">${count("activa")}</div>Mensalidades activas</div>
      <div class="card"><div class="kpi">${count("vencida")}</div>Vencidas · ${count("por_pagar")} por pagar</div>
    </div>

    <h3>Pagamentos submetidos</h3>
    <div class="toolbar">
      <select id="pay-fstatus" aria-label="Estado"><option value="">Todos os estados</option>
        ${Object.entries(PAY_LABEL).map(([k, l]) => `<option value="${k}" ${payFilter.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <select id="pay-fmethod" aria-label="Método"><option value="">M-Pesa e e-Mola</option>
        ${Object.entries(METHOD_LABEL).map(([k, l]) => `<option value="${k}" ${payFilter.method === k ? "selected" : ""}>${l}</option>`).join("")}</select>
    </div>
    <div class="tw card"><table>
      <tr><th>Data</th><th>Utilizador</th><th>Método</th><th>Referência</th><th>Valor</th><th>Transacção</th><th>Estado</th><th>Acções</th></tr>
      ${body || `<tr><td colspan="8" class="mu">Sem pagamentos para mostrar.</td></tr>`}
    </table></div>

    <h3>Números oficiais de pagamento</h3>
    <div class="grid wide">${accountForms}</div>
    ${history ? `<ul>${history}</ul>` : ""}

    <h3>Valores da mensalidade</h3>
    <form id="fees-form" class="card" style="max-width:520px">
      <div class="f">
        <div><label for="fee-agr">Agricultor (MT / 30 dias)</label><input id="fee-agr" type="number" min="1" step="1" required value="${esc(settings.fee_agricultor || SITE.fees.agricultor)}"></div>
        <div><label for="fee-comp">Comprador (MT / 30 dias)</label><input id="fee-comp" type="number" min="1" step="1" required value="${esc(settings.fee_comprador || SITE.fees.comprador)}"></div>
      </div>
      <button class="btn" type="submit">Guardar valores</button>
    </form>

    <h3>Estado das mensalidades</h3>
    <div class="tw card"><table>
      <tr><th>Utilizador</th><th>Perfil</th><th>Mensalidade</th><th>Válida até</th></tr>
      ${overviewRows || `<tr><td colspan="4" class="mu">Sem utilizadores.</td></tr>`}
    </table></div>`;
}

async function adminPay(task, successMessage) {
  if (busy) return;
  busy = true;
  try {
    await task();
    busy = false;
    document.querySelector(".modal")?.remove();
    await renderView("payments");
    showAdminMessage(successMessage);
  } catch (error) {
    busy = false;
    showAdminMessage("Não foi possível concluir: " + friendly(error), true);
  }
}

function paymentAction(id, action) {
  if (action === "verify") {
    return adminPay(async () => {
      const { error } = await app.rpc("admin_start_verification", { p_payment: id });
      if (error) throw error;
    }, "Verificação iniciada.");
  }
  const p = paymentsCache.find(x => x.id === id);
  if (!p) return;
  if (action === "confirm") {
    openModal(`
      <h3>Confirmar pagamento</h3>
      <p>${esc(p.user?.full_name || "")} · ${esc(METHOD_LABEL[p.method])} · referência <b>${esc(p.reference)}</b></p>
      <p class="mu">Confirme só depois de ver o valor na conta oficial. A mensalidade fica activa 30 dias a partir de agora.</p>
      <div id="confirm-notice"></div>
      <form id="confirm-form" data-id="${esc(id)}">
        <label for="c-amount">Valor recebido (MT) — mínimo ${esc(fmtMT(p.expected_amount))}</label>
        <input id="c-amount" type="number" min="1" step="0.01" required value="${esc(p.submitted_amount)}">
        <button class="btn" type="submit" id="confirm-submit">Confirmar pagamento</button>
      </form>`);
  } else if (action === "reject") {
    openModal(`
      <h3>Rejeitar pagamento</h3>
      <p>${esc(p.user?.full_name || "")} · referência <b>${esc(p.reference)}</b></p>
      <div id="confirm-notice"></div>
      <form id="reject-form" data-id="${esc(id)}">
        <label for="r-reason">Motivo (o utilizador vai vê-lo)</label>
        <textarea id="r-reason" rows="3" maxlength="500" required></textarea>
        <button class="btn" type="submit" id="reject-submit">Rejeitar pagamento</button>
      </form>`);
  }
}

async function submitConfirm(event) {
  event.preventDefault();
  const amount = Number($("#c-amount").value);
  if (!(amount > 0)) return;
  const id = event.target.dataset.id;
  return adminPay(async () => {
    const { error } = await app.rpc("admin_confirm_payment", { p_payment: id, p_amount_received: amount });
    if (error) throw error;
  }, "Pagamento confirmado. Mensalidade activada por 30 dias.");
}

async function submitReject(event) {
  event.preventDefault();
  const reason = $("#r-reason").value.trim();
  if (reason.length < 3) return;
  const id = event.target.dataset.id;
  return adminPay(async () => {
    const { error } = await app.rpc("admin_reject_payment", { p_payment: id, p_reason: reason });
    if (error) throw error;
  }, "Pagamento rejeitado; o utilizador foi notificado.");
}

async function saveAccount(event) {
  event.preventDefault();
  const form = event.target;
  const number = form.querySelector(".a-number").value.trim();
  if (number && !/^\+?[0-9 ]{7,20}$/.test(number)) return showAdminMessage("Número inválido. Exemplo: +258 84 000 0000.", true);
  return adminPay(async () => {
    const { error } = await app.rpc("admin_set_payment_account", {
      p_method: form.dataset.method, p_number: number || null,
      p_holder: form.querySelector(".a-holder").value.trim() || null,
      p_active: form.querySelector(".a-active").checked
    });
    if (error) throw error;
  }, "Dados de pagamento guardados (a alteração fica no histórico).");
}

async function saveFees(event) {
  event.preventDefault();
  const values = { fee_agricultor: String(Number($("#fee-agr").value)), fee_comprador: String(Number($("#fee-comp").value)) };
  return adminPay(async () => {
    for (const [key, value] of Object.entries(values)) {
      if (!/^[0-9]+(\.[0-9]+)?$/.test(value) || Number(value) <= 0) throw new Error("Indique valores válidos.");
      if (String(settings[key]) === value) continue;
      const { error } = await app.rpc("admin_set_setting", { p_key: key, p_value: value });
      if (error) throw error;
      settings[key] = value;
    }
    clearAutoSaveDraft(event.target);
  }, "Valores da mensalidade guardados. Aplicam-se aos novos pagamentos.");
}

// ======================================================
// 18. EXECUTAR A APLICAÇÃO
// ======================================================

init();
