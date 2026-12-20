// Endpoint legado descontinuado. O frontend V17 utiliza exclusivamente `invite-admin`.
// Fazer deploy desta resposta 410 para impedir que o fluxo antigo crie contas com password definida pelo operador.
const originAllowed = Deno.env.get("AGROLINK_FRONTEND_ORIGIN") ?? "http://localhost:8000";
const headers = {
  "Access-Control-Allow-Origin": originAllowed,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json"
};
Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers });
  return new Response(JSON.stringify({
    success: false,
    error: "Endpoint descontinuado. Utilize a nova gestão de administradores da versão V17."
  }), { status: 410, headers });
});
