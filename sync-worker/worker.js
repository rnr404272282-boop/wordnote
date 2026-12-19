/**
 * WordNote · 坚果云 WebDAV CORS 代理（Cloudflare Worker）
 *
 * 环境变量（在 Cloudflare Worker -> Settings -> Variables and Secrets 中配置）：
 * - WEBDAV_URL     (必填) 坚果云目标文件完整 URL，例如 https://dav.jianguoyun.com/dav/WordNote/wordnote-state.json
 * - WEBDAV_USER    (必填) 坚果云登录邮箱
 * - WEBDAV_PASS    (必填, Secret) 坚果云「应用专用密码」（非登录密码）
 * - SYNC_TOKEN     (必填, Secret) 自定义同步口令（客户端 Authorization: Bearer <SYNC_TOKEN>）
 * - ALLOWED_ORIGIN (可选) 允许跨域的前端 Origin，例如 https://yourname.github.io；留空为 *
 */

function corsHeaders(request, env) {
  const configured = (env.ALLOWED_ORIGIN || "").trim();
  const origin = configured || "*";
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400"
  };
  if (configured) {
    headers["Vary"] = "Origin";
  }
  return headers;
}

function jsonResponse(body, status, extraHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign(
      { "Content-Type": "application/json; charset=utf-8" },
      extraHeaders || {}
    )
  });
}

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const bytesA = enc.encode(String(a || ""));
  const bytesB = enc.encode(String(b || ""));
  const len = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < len; i++) {
    const ba = i < bytesA.length ? bytesA[i] : 0;
    const bb = i < bytesB.length ? bytesB[i] : 0;
    diff |= ba ^ bb;
  }
  return diff === 0;
}

function basicAuthHeader(user, pass) {
  const bytes = new TextEncoder().encode(`${user}:${pass}`);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return "Basic " + btoa(bin);
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (!env.WEBDAV_URL || !env.WEBDAV_USER || !env.WEBDAV_PASS || !env.SYNC_TOKEN) {
      return jsonResponse(
        { error: "Worker 缺少必要环境变量（WEBDAV_URL / WEBDAV_USER / WEBDAV_PASS / SYNC_TOKEN）" },
        500,
        cors
      );
    }

    const auth = request.headers.get("Authorization") || "";
    const prefix = "Bearer ";
    if (!auth.startsWith(prefix) || !timingSafeEqual(auth.slice(prefix.length), env.SYNC_TOKEN)) {
      return jsonResponse({ error: "Unauthorized", code: "INVALID_SYNC_TOKEN" }, 401, cors);
    }

    const url = new URL(request.url);
    if (url.pathname !== "/state") {
      return jsonResponse({ error: "Not Found", path: url.pathname }, 404, cors);
    }

    const davAuth = basicAuthHeader(env.WEBDAV_USER, env.WEBDAV_PASS);

    if (request.method === "GET") {
      let upstream;
      try {
        upstream = await fetch(env.WEBDAV_URL, {
          method: "GET",
          headers: { Authorization: davAuth }
        });
      } catch (err) {
        return jsonResponse(
          { error: `无法连接坚果云 WebDAV：${err.message || "网络错误"}` },
          502,
          cors
        );
      }

      if (upstream.status === 404) {
        return jsonResponse(
          { error: "Remote state not found", code: "REMOTE_EMPTY" },
          404,
          cors
        );
      }

      const text = await upstream.text();
      if (upstream.status === 401 || upstream.status === 403) {
        return jsonResponse(
          {
            error: "坚果云 WebDAV 鉴权失败，请检查 WEBDAV_USER（登录邮箱）和 WEBDAV_PASS（应用专用密码，非登录密码）",
            code: "WEBDAV_AUTH_FAILED"
          },
          upstream.status,
          cors
        );
      }

      if (!upstream.ok) {
        return jsonResponse(
          { error: `WebDAV GET 失败 (${upstream.status})`, detail: text.slice(0, 200) },
          upstream.status,
          cors
        );
      }

      return new Response(text, {
        status: 200,
        headers: Object.assign(
          { "Content-Type": "application/json; charset=utf-8" },
          cors
        )
      });
    }

    if (request.method === "PUT") {
      const rawBody = await request.text();
      try {
        const parsed = JSON.parse(rawBody);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("payload must be a JSON object");
        }
      } catch (err) {
        return jsonResponse({ error: `请求体不是有效 JSON 对象：${err.message}` }, 400, cors);
      }

      let upstream;
      try {
        upstream = await fetch(env.WEBDAV_URL, {
          method: "PUT",
          headers: {
            Authorization: davAuth,
            "Content-Type": "application/json; charset=utf-8"
          },
          body: rawBody
        });
      } catch (err) {
        return jsonResponse(
          { error: `无法连接坚果云 WebDAV：${err.message || "网络错误"}` },
          502,
          cors
        );
      }

      if (upstream.status === 404 || upstream.status === 409) {
        return jsonResponse(
          {
            error: "坚果云目标目录尚未创建，请先在坚果云新建对应文件夹（例如 WordNote）",
            code: "WEBDAV_DIR_MISSING"
          },
          upstream.status,
          cors
        );
      }

      if (upstream.status === 401 || upstream.status === 403) {
        return jsonResponse(
          {
            error: "坚果云 WebDAV 鉴权失败，请检查 WEBDAV_USER（登录邮箱）和 WEBDAV_PASS（应用专用密码，非登录密码）",
            code: "WEBDAV_AUTH_FAILED"
          },
          upstream.status,
          cors
        );
      }

      if (!upstream.ok) {
        const errText = await upstream.text();
        return jsonResponse(
          { error: `WebDAV PUT 失败 (${upstream.status})`, detail: errText.slice(0, 200) },
          upstream.status,
          cors
        );
      }

      return jsonResponse({ ok: true, updatedAt: Date.now() }, 200, cors);
    }

    return jsonResponse({ error: "Method Not Allowed" }, 405, cors);
  }
};
