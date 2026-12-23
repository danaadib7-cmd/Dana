(() => {
  const DEFAULT_WORKER_URL = "https://dana-ai.dlrba.workers.dev";
  const REQUEST_TIMEOUT_MS = 25000;
  const STORAGE = {
    workerUrl: "dana_worker_url",
    adminToken: "dana_admin_token",
    ownerPin: "dana_owner_pin",
    isOwner: "dana_is_owner",
    privateMode: "dana_private_mode",
    provider: "dana_provider",
    model: "dana_model",
    mode: "dana_mode",
    history: "dana_chat_history_v1"
  };

  let abortController = null;
  let pendingAttachment = null;
  let brandTapCount = 0;
  let brandTapTimer = null;
  let recognition = null;
  let swRegistration = null;

  const state = {
    workerUrl: getLS(STORAGE.workerUrl) || DEFAULT_WORKER_URL,
    adminToken: getLS(STORAGE.adminToken) || "",
    ownerPin: getLS(STORAGE.ownerPin) || "admin",
    isOwner: getLS(STORAGE.isOwner) === "1",
    privateMode: getLS(STORAGE.privateMode) === "1",
    provider: getLS(STORAGE.provider) || "gemini",
    model: getLS(STORAGE.model) || "gemini-3.8-flash",
    mode: getLS(STORAGE.mode) || "Fast",
    activeTab: "chat",
    busy: false,
    history: loadHistory()
  };

  function getLS(k) {
    try { return localStorage.getItem(k) || ""; } catch { return ""; }
  }
  function setLS(k, v) {
    try { localStorage.setItem(k, v); } catch {}
  }
  const $ = (id) => document.getElementById(id);

  function injectAmbientStyles() {
    if (document.getElementById("dana-ambient-style")) return;
    const st = document.createElement("style");
    st.id = "dana-ambient-style";
    st.textContent = `
      /* مخفی کردن دکمه‌های قدیمی ایجاد تصویر و اپ بسازید از روی صفحه */
      #quick-chips { display: none !important; }

      header button, header a, nav button, nav a, #mode-btn, #private-btn {
        color: #f8fafc !important;
        opacity: 1 !important;
      }
      #send-btn {
        background: linear-gradient(135deg, #10b981, #06b6d4, #6366f1) !important;
        color: #ffffff !important;
        border: 1px solid rgba(255,255,255,0.28) !important;
        box-shadow: 0 6px 22px rgba(16,185,129,0.32) !important;
        border-radius: 9999px !important;
        opacity: 1 !important;
      }

      /* کادر سوال کاربر به رنگ یاسی */
      .dana-user-bubble, [data-role="user"] {
        background: linear-gradient(135deg, rgba(167, 139, 250, 0.24), rgba(139, 92, 246, 0.16)) !important;
        border-color: rgba(196, 181, 253, 0.45) !important;
        color: #f5f3ff !important;
      }

      /* سه‌نقطه مواج و چرخان بدون تغییر رنگ */
      .dana-dots {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 6px 4px;
        animation: danaGroupOrbit 2.4s infinite ease-in-out;
        transform-origin: center center;
      }
      .dana-dots span {
        width: 9px;
        height: 9px;
        border-radius: 9999px;
        animation: danaWave 1.2s infinite ease-in-out;
      }
      .dana-dots span:nth-child(1) { background: #34d399; animation-delay: 0s; }
      .dana-dots span:nth-child(2) { background: #38bdf8; animation-delay: 0.18s; }
      .dana-dots span:nth-child(3) { background: #a78bfa; animation-delay: 0.36s; }
      @keyframes danaWave {
        0%, 100% { transform: translateY(0) scale(0.9); opacity: 0.7; }
        50% { transform: translateY(-7px) scale(1.15); opacity: 1; }
      }
      @keyframes danaGroupOrbit {
        0%, 40% { transform: rotate(0deg); }
        65%, 85% { transform: rotate(360deg); }
        100% { transform: rotate(360deg); }
      }

      /* برچسب Dana ai روی گوشه تصویر به‌جای pollinations.ai */
      .dana-img-wrap {
        position: relative;
        display: inline-block;
        width: 100%;
        border-radius: 16px;
        overflow: hidden;
      }
      .dana-img-watermark {
        position: absolute;
        right: 8px;
        bottom: 8px;
        background: rgba(15, 23, 42, 0.88);
        color: #f8fafc;
        border: 1px solid rgba(196, 181, 253, 0.5);
        padding: 3px 10px;
        border-radius: 8px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.4px;
        pointer-events: none;
        backdrop-filter: blur(4px);
      }

      /* دکمه شناور اسکرول به پایین */
      #dana-scroll-down {
        position: fixed;
        left: 16px;
        bottom: 84px;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: rgba(15, 23, 42, 0.92);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.4);
        display: none;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        z-index: 99970;
        cursor: pointer;
        box-shadow: 0 8px 20px rgba(0,0,0,0.45);
      }
      #dana-scroll-down.show { display: flex; }

      .dana-toast {
        position: fixed;
        bottom: 88px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.96);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.45);
        padding: 8px 16px;
        border-radius: 9999px;
        font-size: 12px;
        z-index: 100000;
        box-shadow: 0 10px 25px rgba(0,0,0,0.45);
      }
    `;
    document.head.appendChild(st);
  }

  function initScrollDownButton() {
    if ($("dana-scroll-down")) return;
    const btn = document.createElement("button");
    btn.id = "dana-scroll-down";
    btn.type = "button";
    btn.title = "رفتن به پایین چت";
    btn.textContent = "↓";
    btn.onclick = () => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    document.body.appendChild(btn);

    const toggle = () => {
      const dist = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
      btn.classList.toggle("show", dist > 220);
    };
    window.addEventListener("scroll", toggle, { passive: true });
    setTimeout(toggle, 400);
  }

  function showToast(msg) {
    const old = document.querySelector(".dana-toast");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "dana-toast";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  function loadHistory() {
    try {
      const p = JSON.parse(getLS(STORAGE.history) || "[]");
      return Array.isArray(p) ? p : [];
    } catch { return []; }
  }
  function saveHistory() {
    if (!state.privateMode) setLS(STORAGE.history, JSON.stringify(state.history.slice(-40)));
  }

  function applyOwnerUI() {
    const show = state.isOwner;
    document.querySelectorAll(".owner-only").forEach((el) => { el.style.display = show ? "flex" : "none"; });
    const badge = $("owner-badge");
    if (badge) badge.style.display = show ? "inline-flex" : "none";
  }

  function syncSettings() {
    if ($("worker-url")) $("worker-url").value = state.workerUrl;
    if ($("admin-token")) $("admin-token").value = state.adminToken;
  }

  function updateQuota(rem, adm) {
    const el = $("quota-badge");
    if (el) el.textContent = adm === "1" ? "∞ Admin" : (rem || "--");
  }

  function appendMsg(role, text, isLoading = false, attachActions = false) {
    const hero = $("empty-hero");
    if (hero) hero.style.display = "none";
    const box = $("messages-container");
    if (!box) return null;
    const d = document.createElement("div");
    d.className = "rounded-2xl p-3.5 border text-sm whitespace-pre-wrap " +
      (role === "user"
        ? "dana-user-bubble mr-8"
        : "assistant-message ai-message bg-[#111827]/90 border-cyan-400/20 ml-4 shadow-[0_0_24px_rgba(56,189,248,0.08)]");
    d.dataset.role = role;
    d.dataset.rawText = String(text || "");
    if (isLoading) {
      d.dataset.danaActionsAttached = "1";
      d.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div>';
    } else {
      d.textContent = text;
      if (attachActions && typeof window.DanaAttachMessageActions === "function") {
        window.DanaAttachMessageActions(d);
      }
    }
    box.appendChild(d);
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    return d;
  }

  function renderSavedHistoryOnLoad() {
    if (state.privateMode || !state.history.length) return;
    const box = $("messages-container");
    if (!box) return;
    box.innerHTML = "";
    state.history.slice(-20).forEach((item) => {
      if (!item || !item.role || !item.text) return;
      appendMsg(item.role, item.text, false, true);
    });
  }

  function parseImageIntent(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;
    const prefixRegex =
      /^(?:لطفاً\s+|لطفا\s+)?(?:یک\s+)?(?:پرامپت\s+)?(?:تصویر|عکس|بنر|پوستر|لوگو|نقاشی)\s*(?:بنویس|بساز|بکش|طراحی کن|درست کن|ایجاد کن)?\s*[:\-–—]?\s*/i;
    const isImageKeyword =
      /(?:^|\s)(?:عکس\s+بساز|تصویر\s+بساز|بنر\s+بساز|ایجاد\s+تصویر|ساخت\s+تصویر|پوستر\s+بساز|لوگو\s+بساز|generate\s+image|create\s+image|draw\s+|make\s+an?\s+image)/i.test(
        text
      ) || /^یک\s+پرامپت\s+تصویر/i.test(text);
    if (!isImageKeyword) return null;
    return text.replace(prefixRegex, "").trim() || text;
  }

  window.switchTab = (tab) => {
    if (["terminal", "settings"].includes(tab) && !state.isOwner) {
      state.isOwner = true;
      setLS(STORAGE.isOwner, "1");
      applyOwnerUI();
    }
    state.activeTab = tab;
    ["chat", "terminal", "image", "music", "settings"].forEach((t) => {
      const sec = $("tab-" + t);
      if (!sec) return;
      const on = t === tab;
      sec.classList.toggle("hidden", !on);
      sec.style.display = on ? (t === "chat" ? "flex" : "block") : "none";
    });
    const comp = $("composer");
    if (comp) comp.style.display = tab === "chat" ? "block" : "none";
    if (tab === "settings") syncSettings();
  };

  window.handleBrandTap = () => {
    brandTapCount += 1;
    clearTimeout(brandTapTimer);
    brandTapTimer = setTimeout(() => { brandTapCount = 0; }, 1400);
    if (brandTapCount >= 3) {
      brandTapCount = 0;
      state.isOwner = true;
      setLS(STORAGE.isOwner, "1");
      applyOwnerUI();
      window.switchTab("settings");
    }
  };

  window.saveOwnerSettings = () => {
    state.workerUrl = ($("worker-url")?.value || DEFAULT_WORKER_URL).trim().replace(/\/+$/, "");
    state.adminToken = ($("admin-token")?.value || "").trim();
    const pin = ($("owner-pin")?.value || "").trim();
    if (pin) state.ownerPin = pin;
    setLS(STORAGE.workerUrl, state.workerUrl);
    setLS(STORAGE.adminToken, state.adminToken);
    setLS(STORAGE.ownerPin, state.ownerPin);
    state.isOwner = true;
    setLS(STORAGE.isOwner, "1");
    applyOwnerUI();
    updateQuota("", state.adminToken ? "1" : "0");
    showToast("تنظیمات ذخیره شد.");
  };

  window.logoutOwner = () => {
    state.isOwner = false;
    setLS(STORAGE.isOwner, "0");
    applyOwnerUI();
    window.switchTab("chat");
  };

  window.togglePrivateMode = () => {
    state.privateMode = !state.privateMode;
    setLS(STORAGE.privateMode, state.privateMode ? "1" : "0");
    if ($("private-label")) $("private-label").textContent = state.privateMode ? "خصوصی روشن" : "خصوصی";
    showToast(state.privateMode ? "حالت خصوصی فعال شد" : "حالت خصوصی غیرفعال شد");
  };

  window.openHistoryDrawer = () => {
    const d = $("history-drawer");
    if (d) { d.classList.remove("hidden"); d.style.display = "flex"; window.renderHistoryList(); }
  };
  window.closeHistoryDrawer = () => {
    const d = $("history-drawer");
    if (d) { d.classList.add("hidden"); d.style.display = "none"; }
  };
  window.renderHistoryList = () => {
    const list = $("history-list");
    if (!list) return;
    const q = ($("history-search")?.value || "").trim().toLowerCase();
    const items = state.history.filter((m) => (m.text || "").toLowerCase().includes(q));
    list.innerHTML = items.length
      ? items.slice(-20).reverse().map((m) => `<div class="p-2 rounded bg-white/5">${(m.text || "").slice(0, 80)}</div>`).join("")
      : '<div class="text-white/40 text-center py-4">خالی است</div>';
  };

  window.startNewChat = () => {
    state.history = [];
    saveHistory();
    if ($("messages-container")) $("messages-container").innerHTML = "";
    if ($("empty-hero")) $("empty-hero").style.display = "flex";
    window.switchTab("chat");
  };

  window.openModeSheet = () => { const m = $("mode-sheet"); if (m) { m.classList.remove("hidden"); m.style.display = "flex"; } };
  window.closeModeSheet = () => { const m = $("mode-sheet"); if (m) { m.classList.add("hidden"); m.style.display = "none"; } };
  window.setModel = (provider, model, mode) => {
    state.provider = provider; state.model = model; state.mode = mode;
    setLS(STORAGE.provider, provider); setLS(STORAGE.model, model); setLS(STORAGE.mode, mode);
    if ($("mode-label")) $("mode-label").textContent = mode;
    window.closeModeSheet();
  };

  window.quickAction = (kind) => {
    const inp = $("chat-input");
    if (!inp) return;
    inp.value = kind === "image" ? "تصویر بساز: " : "یک اپ تک‌فایله HTML/CSS/JS بساز: ";
    inp.focus();
  };

  window.clearAttachment = () => {
    pendingAttachment = null;
    if ($("file-input")) $("file-input").value = "";
    $("attachment-pill")?.classList.add("hidden");
  };
  window.handleFileUpload = async (e) => {
    const f = e.target?.files?.[0]; if (!f) return;
    const txt = await f.text().catch(() => "");
    pendingAttachment = { name: f.name, content: txt.slice(0, 12000) };
    if ($("attachment-name")) $("attachment-name").textContent = f.name;
    $("attachment-pill")?.classList.remove("hidden");
  };

  window.toggleVoiceInput = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { showToast("تشخیص صدا در این مرورگر پشتیبانی نمی‌شود."); return; }
    if (recognition) { recognition.stop(); recognition = null; return; }
    recognition = new SR();
    recognition.lang = "fa-IR";
    recognition.onresult = (ev) => {
      const t = ev.results?.[0]?.[0]?.transcript || "";
      if ($("chat-input") && t) $("chat-input").value += ($("chat-input").value ? " " : "") + t;
    };
    recognition.start();
  };

  window.stopGeneration = () => abortController?.abort();
  window.closePreviewModal = () => { const m = $("preview-modal"); if (m) { m.classList.add("hidden"); m.style.display = "none"; } };

  window.generateImage = async () => {
    const promptEl = $("image-prompt") || $("chat-input");
    const ratioEl = $("image-ratio");
    const outEl = $("image-result") || $("tab-image");
    const prompt = (promptEl?.value || "").trim();
    if (!prompt) { showToast("ابتدا توضیح تصویر را بنویس."); return; }
    const ratio = ratioEl?.value || "16:9";
    const [w, h] = ratio === "1:1" ? [1024, 1024] : ratio === "9:16" ? [768, 1344] : [1280, 720];
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true`;
    let box = $("image-preview-box");
    if (!box && outEl) {
      box = document.createElement("div");
      box.id = "image-preview-box";
      box.className = "mt-4 space-y-2";
      outEl.appendChild(box);
    }
    if (box) {
      box.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div>';
      const img = new Image();
      img.src = url;
      img.alt = prompt;
      img.className = "w-full rounded-2xl border border-white/15";
      img.onload = () => {
        box.innerHTML = "";
        const wrap = document.createElement("div");
        wrap.className = "dana-img-wrap";
        const badge = document.createElement("span");
        badge.className = "dana-img-watermark";
        badge.textContent = "Dana ai";
        wrap.append(img, badge);
        box.appendChild(wrap);
        const a = document.createElement("a");
        a.href = url;
        a.download = "dana-banner.png";
        a.target = "_blank";
        a.className = "inline-block text-xs px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30";
        a.textContent = "باز کردن / دانلود تصویر";
        box.appendChild(a);
      };
      img.onerror = () => {
        box.innerHTML = `<div class="p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 text-xs">بارگذاری تصویر ناموفق بود. <a class="underline" href="${url}" target="_blank">لینک مستقیم</a></div>`;
      };
    }
  };

  window.sendMessage = async () => {
    const inp = $("chat-input");
    const raw = (inp?.value || "").trim();
    if ((!raw && !pendingAttachment) || state.busy) return;
    state.busy = true;
    const prompt = pendingAttachment ? `${raw}\n\n[ضمیمه: ${pendingAttachment.name}]\n${pendingAttachment.content}` : raw;
    appendMsg("user", raw || pendingAttachment.name, false, true);
    state.history.push({ role: "user", text: prompt });
    saveHistory();
    window.clearAttachment();
    if (inp) inp.value = "";
    const botEl = appendMsg("assistant", "", true, false);
    $("send-btn")?.classList.add("hidden");
    $("stop-btn")?.classList.remove("hidden");

    abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController?.abort(), REQUEST_TIMEOUT_MS);
    const headers = { "Content-Type": "application/json" };
    if (state.adminToken) headers["X-Admin-Token"] = state.adminToken;

    const imagePrompt = !pendingAttachment ? parseImageIntent(raw) : null;
    const endpoint = (state.workerUrl || DEFAULT_WORKER_URL).replace(/\/+$/, "");

    if (imagePrompt) {
      clearTimeout(timeoutId);
      const seed = Math.floor(Math.random() * 999999);
      const finalImgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePrompt)}?width=1024&height=1024&seed=${seed}&nologo=true`;
      if (botEl) {
        botEl.dataset.danaActionsAttached = "";
        botEl.innerHTML = `
          <div class="space-y-2">
            <div class="dana-img-status text-xs text-cyan-200/90">تصویر در حال ساخت است...</div>
            <div class="dana-img-wrap">
              <img src="${finalImgUrl}" alt="${imagePrompt}" class="w-full rounded-2xl border border-white/15" loading="eager"
                onload="this.closest('.space-y-2')?.querySelector('.dana-img-status')?.remove();"
              />
              <span class="dana-img-watermark">Dana ai</span>
            </div>
            <a href="${finalImgUrl}" target="_blank" download="dana-image.png" class="inline-block text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">دانلود تصویر</a>
          </div>`;
        botEl.dataset.rawText = finalImgUrl;
        window.DanaAttachMessageActions?.(botEl);
      }
      state.history.push({ role: "assistant", text: finalImgUrl });
      saveHistory();
      state.busy = false;
      abortController = null;
      $("stop-btn")?.classList.add("hidden");
      $("send-btn")?.classList.remove("hidden");
      return;
    }

    try {
      const payload = { prompt, provider: state.provider, model: state.model, mode: state.mode, stream: false, lang: "fa" };

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        signal: abortController.signal,
        body: JSON.stringify(payload)
      });
      updateQuota(res.headers.get("X-Quota-Remaining"), res.headers.get("X-Admin-Verified"));
      const txt = await res.text();

      if (!res.ok) {
        if (botEl) {
          botEl.dataset.danaActionsAttached = "";
          botEl.textContent = `خطای سرور (${res.status}): ${txt.slice(0, 200)}`;
          botEl.dataset.rawText = botEl.textContent;
          window.DanaAttachMessageActions?.(botEl);
        }
        return;
      }

      if (botEl) {
        botEl.dataset.danaActionsAttached = "";
        botEl.textContent = txt || "پاسخ خالی بود.";
        botEl.dataset.rawText = botEl.textContent;
        window.DanaAttachMessageActions?.(botEl);
      }
      state.history.push({ role: "assistant", text: txt });
      saveHistory();
    } catch (err) {
      if (botEl) {
        botEl.dataset.danaActionsAttached = "";
        botEl.textContent = err?.name === "AbortError"
          ? "زمان پاسخ‌گویی تمام شد (تایم‌اوت). دوباره تلاش کنید."
          : "خطای شبکه (CORS/Worker/VPN): " + (err?.message || "Failed to fetch");
        botEl.dataset.rawText = botEl.textContent;
        window.DanaAttachMessageActions?.(botEl);
      }
    } finally {
      clearTimeout(timeoutId);
      state.busy = false;
      abortController = null;
      $("stop-btn")?.classList.add("hidden");
      $("send-btn")?.classList.remove("hidden");
    }
  };

  window.applySwUpdate = () => swRegistration?.waiting?.postMessage({ type: "SKIP_WAITING" });

  function runSelfHeal() {
    try {
      const savedUrl = (getLS(STORAGE.workerUrl) || "").trim();
      if (!savedUrl || !savedUrl.startsWith("https://")) {
        state.workerUrl = DEFAULT_WORKER_URL;
        setLS(STORAGE.workerUrl, DEFAULT_WORKER_URL);
      }
      const rawHistory = getLS(STORAGE.history);
      if (rawHistory) {
        const parsed = JSON.parse(rawHistory);
        if (!Array.isArray(parsed)) {
          setLS(STORAGE.history, "[]");
          state.history = [];
        }
      }
    } catch {
      setLS(STORAGE.history, "[]");
      state.history = [];
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    runSelfHeal();
    injectAmbientStyles();
    initScrollDownButton();
    document.querySelectorAll("button").forEach((b) => {
      if ((b.textContent || "").includes("ساخت تصویر") && !b.getAttribute("onclick")) {
        b.addEventListener("click", () => window.generateImage());
      }
    });
    try { window.lucide?.createIcons(); } catch {}
    applyOwnerUI();
    syncSettings();
    if ($("mode-label")) $("mode-label").textContent = state.mode;
    if ($("private-label")) $("private-label").textContent = state.privateMode ? "خصوصی روشن" : "خصوصی";
    updateQuota("", state.adminToken ? "1" : "0");
    renderSavedHistoryOnLoad();
    window.switchTab("chat");

    if ("serviceWorker" in navigator) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        showToast("نسخه جدید اعمال شد، در حال رفرش...");
        window.location.reload();
      });

      navigator.serviceWorker.register("./sw.js").then((reg) => {
        swRegistration = reg;
        reg.update().catch(() => {});
        if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: "SKIP_WAITING" });
            }
          });
        });
        setInterval(() => reg.update().catch(() => {}), 5 * 60 * 1000);
      }).catch(() => {});
    }
  });
})();
