const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token, Authorization",
  "Access-Control-Expose-Headers": "X-Quota-Remaining, X-Admin-Verified",
  "Access-Control-Max-Age": "86400"
};

const PRIMARY_GEMINI_MODEL = "gemini-3.8-flash";
const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

function textResponse(text, status = 200, extraHeaders = {}) {
  return new Response(text, {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      ...extraHeaders
    }
  });
}

async function callGemini(apiKey, model, prompt, lang = "fa") {
  const cleanModel = (model || PRIMARY_GEMINI_MODEL).replace(/^models\//, "");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemHint =
    lang === "fa"
      ? "پاسخ‌ها را روان، دقیق و به زبان فارسی بنویس."
      : "Answer clearly and concisely.";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemHint }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }]
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Gemini HTTP ${res.status}`;
    throw new Error(msg);
  }

  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p?.text || "").join("").trim() || "پاسخی از مدل دریافت نشد.";
}

async function callOpenAICompatible(url, apiKey, model, prompt, extraHeaders = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }]
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Provider HTTP ${res.status}`;
    throw new Error(msg);
  }

  return data?.choices?.[0]?.message?.content?.trim() || "پاسخ خالی بود.";
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "dana-ai-worker-v2",
        primaryModel: PRIMARY_GEMINI_MODEL,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        cors: "enabled"
      });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const prompt = String(body?.prompt || "").trim();
    if (!prompt) {
      return jsonResponse({ error: "Prompt is required" }, 400);
    }

    const adminHeader = request.headers.get("X-Admin-Token") || "";
    const isAdmin = Boolean(env.ADMIN_TOKEN && adminHeader && adminHeader === env.ADMIN_TOKEN);
    const quotaHeaders = {
      "X-Admin-Verified": isAdmin ? "1" : "0",
      "X-Quota-Remaining": isAdmin ? "unlimited" : "20"
    };

    const provider = String(body?.provider || "gemini").toLowerCase();
    const model = String(body?.model || "").trim();
    const lang = String(body?.lang || "fa").trim();

    try {
      let reply = "";

      if (provider === "openai" && env.OPENAI_API_KEY) {
        reply = await callOpenAICompatible(
          "https://api.openai.com/v1/chat/completions",
          env.OPENAI_API_KEY,
          model || "gpt-4o-mini",
          prompt
        );
      } else if (provider === "openrouter" && env.OPENROUTER_API_KEY) {
        reply = await callOpenAICompatible(
          "https://openrouter.ai/api/v1/chat/completions",
          env.OPENROUTER_API_KEY,
          model || "openrouter/free",
          prompt,
          { "HTTP-Referer": "https://danaadib7-cmd.github.io/Dana/", "X-Title": "Dana AI" }
        );
      } else {
        if (!env.GEMINI_API_KEY) {
          return jsonResponse(
            { error: "GEMINI_API_KEY is not set in Cloudflare Worker secrets." },
            500,
            quotaHeaders
          );
        }

        const requestedModel =
          !model || model.includes("2.5") ? PRIMARY_GEMINI_MODEL : model;

        try {
          reply = await callGemini(env.GEMINI_API_KEY, requestedModel, prompt, lang);
        } catch (firstErr) {
          if (requestedModel !== FALLBACK_GEMINI_MODEL) {
            reply = await callGemini(env.GEMINI_API_KEY, FALLBACK_GEMINI_MODEL, prompt, lang);
          } else {
            throw firstErr;
          }
        }
      }

      return textResponse(reply, 200, quotaHeaders);
    } catch (err) {
      return jsonResponse(
        { error: err?.message || "Worker request failed" },
        502,
        quotaHeaders
      );
    }
  }
};
