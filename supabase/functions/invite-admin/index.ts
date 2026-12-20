import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const FRONTEND_ORIGIN = Deno.env.get("AGROLINK_FRONTEND_ORIGIN") ?? "http://localhost:8000";
const ALLOWED = new Set([
  "manage_farmers", "manage_buyers", "moderate_products", "moderate_reviews",
  "manage_payments", "manage_quotation_payments", "manage_refunds", "manage_reports",
  "manage_subscriptions", "manage_verification", "view_users", "view_reports",
  "view_support_tickets", "reply_support_tickets", "assign_support_tickets",
  "forward_support_tickets", "resolve_support_tickets", "manage_support_settings"
]);

const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin === FRONTEND_ORIGIN ? FRONTEND_ORIGIN : FRONTEND_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
});
const json = (body: unknown, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json({ success: false, error: "Método não permitido." }, 405, origin);
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ success: false, error: "Autenticação obrigatória." }, 401, origin);
    if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) return json({ success: false, error: "Configuração do servidor incompleta." }, 500, origin);
    if (origin && origin !== FRONTEND_ORIGIN) return json({ success: false, error: "Origem não autorizada." }, 403, origin);
    const caller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: authData, error: authError } = await caller.auth.getUser();
    if (authError || !authData.user) return json({ success: false, error: "Sessão inválida." }, 401, origin);
    const { data: isOwner, error: ownerError } = await caller.rpc("is_admin_owner");
    if (ownerError || isOwner !== true) return json({ success: false, error: "Apenas o administrador principal pode executar esta operação." }, 403, origin);

    const body = await req.json();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const permissions = body?.permissions;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ success: false, error: "E-mail inválido." }, 400, origin);
    if (!Array.isArray(permissions) || permissions.length < 1 || permissions.length > 18 || new Set(permissions).size !== permissions.length || permissions.some((p: unknown) => typeof p !== "string" || !ALLOWED.has(p))) {
      return json({ success: false, error: "Seleccione entre 1 e 18 permissões válidas, sem duplicados." }, 400, origin);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    let existing: any = null;
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      existing = data.users.find((u) => (u.email ?? "").toLowerCase() === email) ?? null;
      if (existing || data.users.length < 1000) break;
    }

    if (existing) {
      const { error } = await caller.rpc("admin_register_secondary", { p_user_id: existing.id, p_permissions: permissions });
      if (error) throw error;
      return json({ success: true, account_exists: true }, 200, origin);
    }

    const { error: pendingError } = await admin.from("admin_pending_invites").insert({
      email, permissions, created_by: authData.user.id
    });
    if (pendingError) throw pendingError;

    const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: FRONTEND_ORIGIN,
      data: { agrolink_admin_pending: "true", full_name: email.split("@")[0] }
    });
    if (inviteError) {
      await admin.from("admin_pending_invites").delete().eq("email", email).is("claimed_at", null);
      throw inviteError;
    }
    return json({ success: true, account_exists: false, invited_user_id: inviteData.user?.id ?? null }, 200, origin);
  } catch (error) {
    console.error("invite-admin:", error);
    return json({ success: false, error: error instanceof Error ? error.message : "Erro interno." }, 400, origin);
  }
});
