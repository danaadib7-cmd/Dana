(() => {
  const DEFAULT_WORKER_URL = "https://dana-ai.dlrba.workers.dev";
  const STORAGE_KEYS = {
    workerUrl: "dana_worker_url",
    adminToken: "dana_admin_token",
    provider: "dana_provider",
    model: "dana_model",
    mode: "dana_mode",
    history: "dana_chat_history_v1"
  };

  const state = {
    workerUrl: localStorage.getItem(STORAGE_KEYS.workerUrl) || DEFAULT_WORKER_URL,
    adminToken: localStorage.getItem(STORAGE_KEYS.adminToken) || "",
    provider: localStorage.getItem(STORAGE_KEYS.provider) || "gemini",
    model: localStorage.getItem(STORAGE_KEYS.model) || "gemini-3.8-flash",
    mode: localStorage.getItem(STORAGE_KEYS.mode) || "Fast",
    activeTab: "chat",
    busy: false,
    history: loadHistory()
  };

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.history);
      const parsed = JSON.parse(raw || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history.slice(-40)));
    } catch {
      // نادیده گرفتن خطای پر شدن حافظه
    }
  }

  function qs(selector, root = document) {
    return root.querySelector(selector);
  }

  function ensureShell() {
    if (qs("#dana-runtime-banner")) return;

    const nav = qs("#owner-nav");
    if (nav) {
      const buttons = [...nav.querySelectorAll("button")];
      const mapByText = [
        { match: "چت", tab: "chat" },
        { match: "محاسب", tab: "calc" },
        { match: "تصویر", tab: "image" },
        { match: "موزیک", tab: "music" },
        { match: "تنظیمات", tab: "settings" }
      ];
      buttons.forEach((btn, idx) => {
        const txt = (btn.textContent || "").trim();
        const found = mapByText.find((m) => txt.includes(m.match));
        const tab = found ? found.tab : ["chat", "calc", "image", "music", "settings"][idx] || "chat";
        btn.dataset.tab = tab;
        btn.type = "button";
        btn.addEventListener("click", () => switchTab(tab));
      });
    }

    const banner = document.createElement("div");
    banner.id = "dana-runtime-banner";
    banner.style.cssText =
      "display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px 12px;font-size:12px;border-bottom:1px solid rgba(255,255,255,.12);background:#14181f;color:#f3f4f6;";
    banner.innerHTML = `
      <span id="dana-status-text">وضعیت: آماده</span>
      <span id="dana-quota-text">سهمیه: --</span>
    `;
    const anchor = nav ? nav.nextElementSibling : document.body.firstChild;
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(banner, anchor);
    } else {
      document.body.prepend(banner);
    }

    const settingsPanel = createSettingsPanel();
    document.body.appendChild(settingsPanel);
  }

  function createSettingsPanel() {
    const panel = document.createElement("section");
    panel.id = "dana-settings-panel";
    panel.style.cssText =
      "display:none;max-width:760px;margin:14px auto;padding:14px;border-radius:12px;background:#14181f;border:1px solid rgba(255,255,255,.14);color:#f3f4f6;";
    panel.innerHTML = `
      <h3 style="margin:0 0 10px;font-size:15px;">تنظیمات سرور و ادمین</h3>
      <label style="display:block;font-size:12px;margin-bottom:4px;">آدرس Cloudflare Worker</label>
      <input id="cfg-worker-url" type="url" dir="ltr" style="width:100%;padding:9px;margin-bottom:10px;" />

      <label style="display:block;font-size:12px;margin-bottom:4px;">توکن ادمین (ADMIN_TOKEN)</label>
      <input id="cfg-admin-token" type="password" dir="ltr" placeholder="توکن ثبت‌شده در Worker" style="width:100%;padding:9px;margin-bottom:10px;" />

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
        <div>
          <label style="display:block;font-size:12px;margin-bottom:4px;">ارائه‌دهنده</label>
          <select id="cfg-provider" style="width:100%;padding:8px;">
            <option value="gemini">Gemini</option>
            <option value="openrouter">OpenRouter</option>
            <option value="grok">Grok (xAI)</option>
          </select>
        </div>
        <div>
          <label style="display:block;font-size:12px;margin-bottom:4px;">مدل</label>
          <input id="cfg-model" type="text" dir="ltr" style="width:100%;padding:8px;" />
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="cfg-save-btn" type="button" style="padding:9px 14px;">ذخیره تنظیمات</button>
        <button id="cfg-clear-chat-btn" type="button" style="padding:9px 14px;">پاک کردن تاریخچه چت</button>
      </div>
      <div id="cfg-feedback" style="margin-top:8px;font-size:12px;color:#d4af37;"></div>
    `;

    qs("#cfg-worker-url", panel).value = state.workerUrl;
    qs("#cfg-admin-token", panel).value = state.adminToken;
    qs("#cfg-provider", panel).value = state.provider;
    qs("#cfg-model", panel).value = state.model;

    qs("#cfg-save-btn", panel).addEventListener("click", () => {
      state.workerUrl = (qs("#cfg-worker-url", panel).value || DEFAULT_WORKER_URL).trim().replace(/\/+$/, "");
      state.adminToken = (qs("#cfg-admin-token", panel).value || "").trim();
      state.provider = qs("#cfg-provider", panel).value || "gemini";
      state.model = (qs("#cfg-model", panel).value || "gemini-3.8-flash").trim();

      localStorage.setItem(STORAGE_KEYS.workerUrl, state.workerUrl);
      localStorage.setItem(STORAGE_KEYS.adminToken, state.adminToken);
      localStorage.setItem(STORAGE_KEYS.provider, state.provider);
      localStorage.setItem(STORAGE_KEYS.model, state.model);

      qs("#cfg-feedback", panel).textContent = "تنظیمات ذخیره شد.";
      updateQuotaBadge(state.adminToken ? "∞ (ادمین)" : "--", state.adminToken ? "1" : "0");
    });

    qs("#cfg-clear-chat-btn", panel).addEventListener("click", () => {
      state.history = [];
      saveHistory();
      const box = getMessagesContainer();
      if (box) box.innerHTML = "";
      qs("#cfg-feedback", panel).textContent = "تاریخچه چت پاک شد.";
    });

    return panel;
  }

  function getMessagesContainer() {
    return (
      qs("#messages") ||
      qs(".messages") ||
      qs("#chat-messages") ||
      qs(".chat-container") ||
      qs("main")
    );
  }

  function appendMessage(role, text) {
    const box = getMessagesContainer();
    if (!box) return null;
    const item = document.createElement("div");
    item.className = `msg msg-${role}`;
    item.style.cssText =
      "padding:10px 12px;margin:8px 0;border-radius:12px;white-space:pre-wrap;line-height:1.7;background:#14181f;border:1px solid rgba(255,255,255,.12);color:#f3f4f6;";
    item.textContent = text;
    box.appendChild(item);
    box.scrollTop = box.scrollHeight;
    return item;
  }

  function updateQuotaBadge(remaining, adminVerified) {
    const el = qs("#dana-quota-text");
    if (!el) return;
    const adminTag = adminVerified === "1" ? " | ادمین تایید شد" : "";
    el.textContent = `سهمیه: ${remaining}${adminTag}`;
  }

  function setStatus(text) {
    const el = qs("#dana-status-text");
    if (el) el.textContent = `وضعیت: ${text}`;
  }

  function switchTab(tab) {
    state.activeTab = tab;
    const panel = qs("#dana-settings-panel");
    const nav = qs("#owner-nav");
    if (nav) {
      nav.querySelectorAll("button").forEach((btn) => {
        const active = btn.dataset.tab === tab;
        btn.style.outline = active ? "2px solid #d4af37" : "none";
      });
    }
    if (panel) {
      panel.style.display = tab === "settings" ? "block" : "none";
    }
    if (tab === "calc") {
      appendMessage("assistant", "محاسبه‌گر سریع آماده است؛ عبارت ریاضی را در کادر چت بفرستید.");
    } else if (tab === "image") {
      appendMessage("assistant", "بخش تصویر: توضیح تصویر موردنظر را در کادر چت بنویسید.");
    } else if (tab === "music") {
      appendMessage("assistant", "بخش موزیک: سبک و حال‌وهوای قطعه را در کادر چت وارد کنید.");
    }
  }

  async function sendPrompt(prompt) {
    const cleanPrompt = (prompt || "").trim();
    if (!cleanPrompt || state.busy) return;

    state.busy = true;
    setStatus("در حال ارسال...");

    appendMessage("user", cleanPrompt);
    state.history.push({ role: "user", parts: [{ text: cleanPrompt }] });
    saveHistory();

    const assistantEl = appendMessage("assistant", "...");

    const headers = { "Content-Type": "application/json" };
    if (state.adminToken) {
      headers["X-Admin-Token"] = state.adminToken;
    }

    try {
      const response = await fetch(state.workerUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          prompt: cleanPrompt,
          history: state.history.slice(-20),
          provider: state.provider,
          model: state.model,
          mode: state.mode,
          stream: true,
          lang: "fa"
        })
      });

      const remaining = response.headers.get("X-Quota-Remaining") || "--";
      const adminVerified = response.headers.get("X-Admin-Verified") || "0";
      updateQuotaBadge(remaining, adminVerified);

      if (!response.ok) {
        const errText = await response.text();
        const msg = `خطای سرور (${response.status}): ${errText.slice(0, 240)}`;
        if (assistantEl) assistantEl.textContent = msg;
        setStatus("خطا");
        return;
      }

      const contentType = response.headers.get("Content-Type") || "";
      let fullText = "";

      if (contentType.includes("text/event-stream") && response.body) {
        setStatus("در حال دریافت پاسخ...");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload);
              const delta =
                json?.candidates?.[0]?.content?.parts?.[0]?.text ||
                json?.choices?.[0]?.delta?.content ||
                json?.text ||
                "";
              if (delta) {
                fullText += delta;
                if (assistantEl) assistantEl.textContent = fullText;
              }
            } catch {
              // نادیده گرفتن فریم‌های غیر JSON
            }
          }
        }
      } else {
        const data = await response.json().catch(() => ({}));
        fullText = data.text || "پاسخی دریافت نشد.";
        if (assistantEl) assistantEl.textContent = fullText;
      }

      if (!fullText) {
        fullText = "پاسخ خالی از سرور دریافت شد.";
        if (assistantEl) assistantEl.textContent = fullText;
      }

      state.history.push({ role: "model", parts: [{ text: fullText }] });
      saveHistory();
      setStatus("آماده");
    } catch (err) {
      if (assistantEl) assistantEl.textContent = `خطای شبکه: ${err.message}`;
      setStatus("قطع ارتباط");
    } finally {
      state.busy = false;
    }
  }

  function bindInput() {
    const input = qs("#chat-input") || qs("textarea") || qs('input[type="text"]');
    const form = input ? input.closest("form") : null;
    const sendBtn =
      qs("#send-btn") ||
      (form ? qs('button[type="submit"]', form) : null) ||
      [...document.querySelectorAll("button")].find((b) => (b.textContent || "").includes("ارسال"));

    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!input) return;
        const val = input.value;
        input.value = "";
        sendPrompt(val);
      });
    }

    if (sendBtn && !form) {
      sendBtn.addEventListener("click", () => {
        if (!input) return;
        const val = input.value;
        input.value = "";
        sendPrompt(val);
      });
    }

    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const val = input.value;
          input.value = "";
          sendPrompt(val);
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    ensureShell();
    bindInput();
    switchTab("chat");
    updateQuotaBadge(state.adminToken ? "∞ (ادمین)" : "--", state.adminToken ? "1" : "0");
  });
})();
