import { withSupabase } from "npm:@supabase/server@^1";

const SERVICE_EMAIL = "comercial.ia@ritocafe.shop";
const SERVICE_NAME = "Diretor Comercial IA";

const fail = (message: string, status = 400) =>
  Response.json({ error: message }, { status });

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") return fail("Método não permitido.", 405);

    const claims = ctx.userClaims as { sub?: string; id?: string } | undefined;
    const callerId = String(claims?.sub ?? claims?.id ?? "");
    if (!callerId) return fail("Sessão inválida.", 401);

    const { data: caller, error: callerError } = await ctx.supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", callerId)
      .single();
    if (callerError || caller?.role !== "admin") {
      return fail("Apenas administradores podem provisionar esta identidade.", 403);
    }

    const password = Deno.env.get("COMMERCIAL_AI_PASSWORD");
    if (!password || password.length < 16) {
      return fail("Configure COMMERCIAL_AI_PASSWORD com pelo menos 16 caracteres.", 503);
    }

    const { data: existing } = await ctx.supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", SERVICE_EMAIL)
      .maybeSingle();

    let userId = existing?.id as string | undefined;
    if (userId) {
      const { error } = await ctx.supabaseAdmin.auth.admin.updateUserById(userId, {
        email: SERVICE_EMAIL,
        password,
        email_confirm: true,
        user_metadata: { name: SERVICE_NAME },
        app_metadata: { app_role: "commercial_ai", service_identity: true },
      });
      if (error) return fail(error.message);
    } else {
      const { data, error } = await ctx.supabaseAdmin.auth.admin.createUser({
        email: SERVICE_EMAIL,
        password,
        email_confirm: true,
        user_metadata: { name: SERVICE_NAME },
        app_metadata: { app_role: "commercial_ai", service_identity: true },
      });
      if (error || !data.user) return fail(error?.message ?? "Não foi possível criar a identidade.");
      userId = data.user.id;
    }

    const { error: profileError } = await ctx.supabaseAdmin
      .from("profiles")
      .update({ name: SERVICE_NAME, email: SERVICE_EMAIL, role: "commercial_ai" })
      .eq("id", userId);
    if (profileError) return fail(profileError.message);

    return Response.json({ ok: true, id: userId, email: SERVICE_EMAIL, role: "commercial_ai" });
  }),
};
