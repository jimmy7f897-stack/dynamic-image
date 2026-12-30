import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { token } = await req.json();
    if (typeof token !== "string" || token.length < 40 || token.length > 200) {
      throw new Error("无效链接");
    }

    const bytes = new TextEncoder().encode(token);
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
    ).map((x) => x.toString(16).padStart(2, "0")).join("");

    const url = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    const legacyServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    let serviceKey: string | undefined;
    if (secretKeysRaw) {
      const secretKeys = JSON.parse(secretKeysRaw);
      serviceKey = secretKeys.default || Object.values(secretKeys)[0] as string | undefined;
    }
    serviceKey ||= legacyServiceRoleKey || undefined;

    if (!url || !serviceKey) {
      throw new Error("服务器密钥未就绪，请检查 Supabase Edge Function 环境变量");
    }

    const db = createClient(url, serviceKey);
    const { data, error } = await db
      .from("dynamic_images")
      .select("title,current_object_path")
      .eq("share_token_hash", hash)
      .maybeSingle();

    if (error || !data?.current_object_path) {
      throw new Error("分享链接无效或记录不存在");
    }

    const { data: signed, error: signError } = await db.storage
      .from("dynamic-images")
      .createSignedUrl(data.current_object_path, 300);

    if (signError || !signed?.signedUrl) {
      throw new Error("图片暂时无法读取");
    }

    return new Response(JSON.stringify({ title: data.title, signedUrl: signed.signedUrl }), {
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "无法打开图片";
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
});
