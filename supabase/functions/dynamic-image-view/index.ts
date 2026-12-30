import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  let stage = "request"; // Diagnostic deployment
// Automatic database permission repair is run by the repository deployment workflow.

  try {
    stage = "parse_request";
    const { token } = await req.json();
    if (typeof token !== "string" || token.length < 40 || token.length > 200) {
      throw new Error("无效链接");
    }

    stage = "hash_token";
    const bytes = new TextEncoder().encode(token);
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
    ).map((x) => x.toString(16).padStart(2, "0")).join("");

    stage = "read_server_config";
    const url = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    const legacyServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    let serviceKey: string | undefined;
    if (secretKeysRaw) {
      const secretKeys = JSON.parse(secretKeysRaw);
      serviceKey = typeof secretKeys?.default === "string"
        ? secretKeys.default
        : undefined;
    }
    serviceKey ||= legacyServiceRoleKey || undefined;

    if (!url || !serviceKey) {
      throw new Error("服务器密钥未就绪");
    }

    stage = "query_image_record";
    const db = createClient(url, serviceKey);
    const { data, error } = await db
      .from("dynamic_images")
      .select("title,current_object_path")
      .eq("share_token_hash", hash)
      .maybeSingle();

    if (error) throw new Error("数据库查询失败：" + error.message);
    if (!data?.current_object_path) throw new Error("分享链接无效或记录不存在");

    stage = "create_signed_image_url";
    const { data: signed, error: signError } = await db.storage
      .from("dynamic-images")
      .createSignedUrl(data.current_object_path, 300);

    if (signError) throw new Error("图片存储读取失败：" + signError.message);
    if (!signed?.signedUrl) throw new Error("未能生成图片访问地址");

    stage = "success";
    return new Response(JSON.stringify({ title: data.title, signedUrl: signed.signedUrl }), {
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "未知服务器错误";
    console.error("dynamic-image-view failure", { stage, message });
    return new Response(JSON.stringify({ error: message, stage }), {
      status: 500,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
});
