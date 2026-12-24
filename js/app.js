(() => {
  "use strict";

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
    bridgeUrl: "dana_bridge_url",
    termFs: "dana_term_fs_v1",
    history: "dana_chat_history_v1"
  };

  let abortController = null;
  let pendingAttachment = null;
  let brandTapCount = 0;
  let brandTapTimer = null;
  let recognition = null;
  let isRecordingVoice = false;
  let swRegistration = null;

  function getLS(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  }

  function setLS(key, value) {
    try {
      localStorage.setItem(key, String(value ?? ""));
    } catch {}
  }

  const $ = (id) => document.getElementById(id);

  function loadHistory() {
    try {
      const parsed = JSON.parse(getLS(STORAGE.history) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  const state = {
    workerUrl: getLS(STORAGE.workerUrl) || DEFAULT_WORKER_URL,
    adminToken: getLS(STORAGE.adminToken) || "",
    ownerPin: getLS(STORAGE.ownerPin) || "admin",
    isOwner: getLS(STORAGE.isOwner) === "1",
    privateMode: getLS(STORAGE.privateMode) === "1",
    provider: getLS(STORAGE.provider) || "gemini",
    model: getLS(STORAGE.model) || "gemini-3.8-flash",
    mode: getLS(STORAGE.mode) || "Fast",
    bridgeUrl: getLS(STORAGE.bridgeUrl) || "",
    activeTab: "chat",
    busy: false,
    history: loadHistory()
  };

  // Pure non-recursive DOM visibility helper (never calls showToast/notify/toggleEl)
  function toggleEl(target, show, displayType = "flex") {
    const el = typeof target === "string" ? $(target) : target;
    if (!el) return;
    if (show) {
      el.classList.remove("hidden");
      el.style.display = displayType;
    } else {
      el.classList.add("hidden");
      el.style.display = "none";
    }
  }

  // Pure non-recursive toast notification (never calls toggleEl/showToast/notify)
  function showToast(msg) {
    try {
      const old = document.querySelector(".dana-toast");
      if (old) old.remove();
      const el = document.createElement("div");
      el.className = "dana-toast";
      el.textContent = String(msg ?? "");
      if (document.body) {
        document.body.appendChild(el);
        setTimeout(() => {
          try { el.remove(); } catch {}
        }, 2200);
      }
    } catch {}
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function saveHistory() {
    if (!state.privateMode) {
      setLS(STORAGE.history, JSON.stringify(state.history.slice(-40)));
    }
  }

  function renderMarkdown(rawText) {
    let text = String(rawText ?? "");
    const codeBlocks = [];

    text = text.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const safeLang = escapeHtml(lang || "code");
      const safeCode = escapeHtml(code.replace(/\n$/, ""));
      codeBlocks.push(
        `<div class="dana-code-block"><div class="dana-code-head"><span>${safeLang}</span><button type="button" class="dana-code-copy" onclick="navigator.clipboard?.writeText(this.closest('.dana-code-block').querySelector('code').innerText).then(()=>{this.textContent='کپی شد ✓';setTimeout(()=>this.textContent='کپی کد',1400);})">کپی کد</button></div><pre><code>${safeCode}</code></pre></div>`
      );
      return `@@DANA_CODE_${idx}@@`;
    });

    text = escapeHtml(text);
    text = text.replace(/^### (.*)$/gm, "<h3>$1</h3>");
    text = text.replace(/^## (.*)$/gm, "<h2>$1</h2>");
    text = text.replace(/^# (.*)$/gm, "<h1>$1</h1>");
    text = text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\*(.*?)\*/g, "<em>$1</em>");
    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    text = text.replace(/^(?:-|\*) (.*)$/gm, "<li>$1</li>");
    text = text.replace(/(?:<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`);
    text = text.replace(/\n/g, "<br>");

    codeBlocks.forEach((html, idx) => {
      text = text.replace(`@@DANA_CODE_${idx}@@`, html);
    });
    return `<div class="dana-md">${text}</div>`;
  }

  function injectAmbientStyles() {
    if (document.getElementById("dana-ambient-style") || !document.head) return;
    const st = document.createElement("style");
    st.id = "dana-ambient-style";
    st.textContent = `
      #quick-chips { display: none !important; }
      header button, header a, nav button, nav a, #mode-pill { color: #f8fafc !important; opacity: 1 !important; }
      #send-btn {
        background: linear-gradient(135deg, #10b981, #06b6d4, #6366f1) !important;
        color: #ffffff !important;
        border: 1px solid rgba(255,255,255,0.28) !important;
        box-shadow: 0 6px 22px rgba(16,185,129,0.32) !important;
        border-radius: 9999px !important;
        opacity: 1 !important;
      }
      .dana-user-bubble, [data-role="user"] {
        background: linear-gradient(135deg, rgba(167, 139, 250, 0.24), rgba(139, 92, 246, 0.16)) !important;
        border-color: rgba(196, 181, 253, 0.45) !important;
        color: #f5f3ff !important;
      }
      .dana-dots {
        display: inline-flex; align-items: center; gap: 7px; padding: 6px 4px;
        animation: danaGroupOrbit 2.4s infinite ease-in-out; transform-origin: center center;
      }
      .dana-dots span { width: 9px; height: 9px; border-radius: 9999px; animation: danaWave 1.2s infinite ease-in-out; }
      .dana-dots span:nth-child(1) { background: #34d399; animation-delay: 0s; }
      .dana-dots span:nth-child(2) { background: #38bdf8; animation-delay: 0.18s; }
      .dana-dots span:nth-child(3) { background: #a78bfa; animation-delay: 0.36s; }
      @keyframes danaWave { 0%, 100% { transform: translateY(0) scale(0.9); opacity: 0.7; } 50% { transform: translateY(-7px) scale(1.15); opacity: 1; } }
      @keyframes danaGroupOrbit { 0%, 40% { transform: rotate(0deg); } 65%, 85% { transform: rotate(360deg); } 100% { transform: rotate(360deg); } }
      .dana-img-wrap { position: relative; display: inline-block; width: 100%; border-radius: 16px; overflow: hidden; }
      .dana-img-watermark {
        position: absolute; right: 8px; bottom: 8px; background: rgba(15, 23, 42, 0.88);
        color: #f8fafc; border: 1px solid rgba(196, 181, 253, 0.5); padding: 3px 10px;
        border-radius: 8px; font-size: 11px; font-weight: 700; letter-spacing: 0.4px; pointer-events: none;
      }
      #mode-sheet { background: rgba(2, 6, 23, 0.86) !important; backdrop-filter: blur(10px) !important; z-index: 99998 !important; }
      #mode-sheet > div { background: #0f172a !important; border: 1px solid rgba(148, 163, 184, 0.32) !important; }
      #mode-sheet button { background: rgba(30, 41, 59, 0.94) !important; color: #f8fafc !important; border: 1px solid rgba(148, 163, 184, 0.24) !important; }
      html, body { max-width: 100% !important; overflow-x: hidden !important; }
      #messages-container, [data-role="user"], [data-role="assistant"], .dana-md {
        max-width: 100% !important; overflow-wrap: anywhere !important; word-break: break-word !important; box-sizing: border-box !important;
      }
      #dana-scroll-down {
        position: fixed; left: 16px; bottom: 84px; width: 40px; height: 40px; border-radius: 9999px;
        background: rgba(15, 23, 42, 0.92); color: #f8fafc; border: 1px solid rgba(148, 163, 184, 0.4);
        display: none; align-items: center; justify-content: center; font-size: 18px; z-index: 99970; cursor: pointer;
      }
      #dana-scroll-down.show { display: flex; }
      .dana-md { line-height: 1.8; word-break: break-word; }
      .dana-md h1, .dana-md h2, .dana-md h3 { font-weight: 700; color: #e0f2fe; margin: 10px 0 6px; }
      .dana-md ul { padding-right: 18px; margin: 6px 0; list-style: disc; }
      .dana-md code { background: rgba(15, 23, 42, 0.9); color: #67e8f9; padding: 1px 6px; border-radius: 6px; font-family: ui-monospace, Menlo, monospace; font-size: 0.82rem; direction: ltr; unicode-bidi: embed; }
      .dana-code-block { background: #020617; border: 1px solid rgba(56, 189, 248, 0.25); border-radius: 12px; margin: 10px 0; overflow: hidden; direction: ltr; text-align: left; }
      .dana-code-head { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: rgba(15, 23, 42, 0.95); font-size: 11px; color: #94a3b8; }
      .dana-code-copy { background: rgba(56, 189, 248, 0.18); color: #e0f2fe; border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 6px; padding: 2px 8px; font-size: 10px; cursor: pointer; }
      .dana-code-block pre { margin: 0; padding: 10px 12px; overflow-x: auto; font-size: 12px; color: #e2e8f0; }
      #dana-starter-chips { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 14px auto 0; max-width: 460px; width: 100%; }
      .dana-chip-card { background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(148, 163, 184, 0.24); border-radius: 14px; padding: 10px 12px; color: #e2e8f0; font-size: 12px; text-align: right; cursor: pointer; }
      .dana-retry-btn { display: inline-flex; align-items: center; gap: 5px; margin-top: 8px; padding: 5px 12px; border-radius: 9999px; font-size: 11px; font-weight: 600; background: rgba(244, 63, 94, 0.18); color: #fecdd3; border: 1px solid rgba(251, 113, 133, 0.4); cursor: pointer; }
      .dana-toast { position: fixed; bottom: 88px; left: 50%; transform: translateX(-50%); background: rgba(15, 23, 42, 0.96); color: #f8fafc; border: 1px solid rgba(56, 189, 248, 0.45); padding: 8px 16px; border-radius: 9999px; font-size: 12px; z-index: 100000; box-shadow: 0 10px 25px rgba(0,0,0,0.45); }
    `;
    document.head.appendChild(st);
  }

  function applyOwnerUI() {
    const show = Boolean(state.isOwner);
    document.querySelectorAll(".owner-only").forEach((el) => {
      el.style.display = show ? "flex" : "none";
    });
    const badge = $("owner-badge");
    if (badge) badge.style.display = show ? "inline-flex" : "none";
  }

  function syncSettings() {
    if ($("worker-url")) $("worker-url").value = state.workerUrl;
    if ($("admin-token")) $("admin-token").value = state.adminToken;
    if ($("bridge-url")) $("bridge-url").value = state.bridgeUrl;
    if ($("mode-label")) $("mode-label").textContent = state.mode;
    if ($("private-label")) $("private-label").textContent = state.privateMode ? "خصوصی روشن" : "خصوصی";
  }

  function updateQuota(rem, adm) {
    const el = $("quota-badge");
    if (el) el.textContent = adm === "1" ? "∞ Admin" : (rem || "--");
  }

  function initScrollDownButton() {
    if ($("dana-scroll-down") || !document.body) return;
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

  function initStarterChips() {
    const hero = $("empty-hero");
    if (!hero || $("dana-starter-chips")) return;
    const grid = document.createElement("div");
    grid.id = "dana-starter-chips";
    const items = [
      { label: "🎨 ساخت تصویر حرفه‌ای", prompt: "تصویر بساز: یک تاج طلایی سلطنتی با یاقوت قرمز روی پس‌زمینه مخملی تیره" },
      { label: "✍️ کپشن اینستاگرام", prompt: "یک کپشن جذاب و کوتاه اینستاگرامی همراه با هشتگ برای معرفی پیج جدید بنویس." },
      { label: "📝 خلاصه‌سازی متن", prompt: "این متن را به‌صورت کوتاه، نکات کلیدی و خوانا خلاصه کن:\n" },
      { label: "🚀 ساخت اپلیکیشن", prompt: "یک اپ تک‌فایله کامل HTML/CSS/JS با طراحی فارسی و مدرن بساز برای: " }
    ];
    items.forEach((it) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dana-chip-card";
      b.textContent = it.label;
      b.onclick = () => {
        const inp = $("chat-input");
        if (!inp) return;
        inp.value = it.prompt;
        inp.focus();
      };
      grid.appendChild(b);
    });
    hero.appendChild(grid);
  }

  function setComposerBusy(busy) {
    state.busy = Boolean(busy);
    toggleEl("send-btn", !state.busy, "flex");
    toggleEl("stop-btn", state.busy, "flex");
  }

  function appendMsg(role, text, isLoading = false, attachActions = false) {
    const hero = $("empty-hero");
    if (hero) hero.style.display = "none";
    const box = $("messages-container");
    if (!box) return null;

    const d = document.createElement("div");
    d.className = "rounded-2xl p-3.5 border text-sm whitespace-pre-wrap " + (
      role === "user"
        ? "dana-user-bubble mr-8"
        : "assistant-message ai-message bg-[#111827]/90 border-cyan-400/20 ml-4 shadow-[0_0_24px_rgba(56,189,248,0.08)]"
    );
    d.dataset.role = role;
    d.dataset.rawText = String(text ?? "");

    if (isLoading) {
      d.dataset.danaActionsAttached = "1";
      d.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div>';
    } else if (role === "assistant") {
      d.innerHTML = renderMarkdown(text);
      if (attachActions && typeof window.DanaAttachMessageActions === "function") {
        try { window.DanaAttachMessageActions(d); } catch {}
      }
    } else {
      d.textContent = String(text ?? "");
      if (attachActions && typeof window.DanaAttachMessageActions === "function") {
        try { window.DanaAttachMessageActions(d); } catch {}
      }
    }
    box.appendChild(d);
    try { window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); } catch {}
    return d;
  }

  function attachRetryButton(botEl, rawPrompt, message) {
    if (!botEl) return;
    botEl.dataset.danaActionsAttached = "";
    botEl.innerHTML = "";
    const msg = document.createElement("div");
    msg.textContent = String(message ?? "خطا در ارتباط.");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "dana-retry-btn";
    retry.textContent = "🔄 تلاش مجدد";
    retry.onclick = () => {
      const inp = $("chat-input");
      if (inp) {
        inp.value = rawPrompt;
        botEl.remove();
        sendMessageImpl();
      }
    };
    botEl.append(msg, retry);
    botEl.dataset.rawText = String(message ?? "");
    if (typeof window.DanaAttachMessageActions === "function") {
      try { window.DanaAttachMessageActions(botEl); } catch {}
    }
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

  function renderHistoryListImpl() {
    const list = $("history-list");
    if (!list) return;
    const q = ($("history-search")?.value || "").trim().toLowerCase();
    list.innerHTML = "";
    const items = state.history
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => item && item.text && (!q || String(item.text).toLowerCase().includes(q)))
      .reverse();

    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "text-white/50 text-center py-6";
      empty.textContent = q ? "موردی پیدا نشد." : "هنوز پیامی ذخیره نشده است.";
      list.appendChild(empty);
      return;
    }

    items.forEach(({ item }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "w-full text-right p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 space-y-1";
      const tag = document.createElement("div");
      tag.className = "text-[10px] " + (item.role === "user" ? "text-violet-300" : "text-cyan-300");
      tag.textContent = item.role === "user" ? "شما" : "Dana ai";
      const preview = document.createElement("div");
      preview.className = "text-xs text-white/85 truncate";
      preview.textContent = String(item.text).slice(0, 120);
      btn.append(tag, preview);
      btn.onclick = () => {
        const inp = $("chat-input");
        if (inp) {
          inp.value = String(item.text);
          inp.focus();
        }
        switchTabImpl("chat");
        closeHistoryDrawerImpl();
      };
      list.appendChild(btn);
    });
  }

  function openHistoryDrawerImpl() {
    renderHistoryListImpl();
    toggleEl("history-drawer", true, "flex");
  }

  function closeHistoryDrawerImpl() {
    toggleEl("history-drawer", false, "none");
  }

  function openModeSheetImpl() {
    toggleEl("mode-sheet", true, "flex");
  }

  function closeModeSheetImpl() {
    toggleEl("mode-sheet", false, "none");
  }

  function setModelImpl(provider, model, modeLabel) {
    state.provider = String(provider || "gemini");
    state.model = String(model || "gemini-3.8-flash");
    state.mode = String(modeLabel || "Fast");
    setLS(STORAGE.provider, state.provider);
    setLS(STORAGE.model, state.model);
    setLS(STORAGE.mode, state.mode);
    if ($("mode-label")) $("mode-label").textContent = state.mode;
    closeModeSheetImpl();
    showToast("حالت فعال: " + state.mode);
  }

  function switchTabImpl(tab) {
    const safeTab = ["chat", "terminal", "image", "music", "settings"].includes(tab) ? tab : "chat";
    if (["terminal", "settings"].includes(safeTab) && !state.isOwner) {
      state.isOwner = true;
      setLS(STORAGE.isOwner, "1");
      applyOwnerUI();
    }
    state.activeTab = safeTab;
    ["chat", "terminal", "image", "music", "settings"].forEach((t) => {
      toggleEl("tab-" + t, t === safeTab, t === "chat" ? "flex" : "block");
    });
    toggleEl("composer", safeTab === "chat", "block");
  }

  function clearAttachmentImpl() {
    pendingAttachment = null;
    const fileInp = $("file-input");
    if (fileInp) fileInp.value = "";
    const nameEl = $("attachment-name");
    if (nameEl) nameEl.textContent = "";
    toggleEl("attachment-pill", false, "none");
  }

  function startNewChatImpl() {
    if (abortController) {
      try { abortController.abort(); } catch {}
      abortController = null;
    }
    setComposerBusy(false);
    clearAttachmentImpl();
    const box = $("messages-container");
    if (box) box.innerHTML = "";
    const hero = $("empty-hero");
    if (hero) hero.style.display = "flex";
    const inp = $("chat-input");
    if (inp) {
      inp.value = "";
      inp.style.height = "auto";
    }
    switchTabImpl("chat");
    showToast("گفتگوی جدید آماده است.");
  }

  function togglePrivateModeImpl() {
    state.privateMode = !state.privateMode;
    setLS(STORAGE.privateMode, state.privateMode ? "1" : "0");
    const lbl = $("private-label");
    if (lbl) lbl.textContent = state.privateMode ? "خصوصی روشن" : "خصوصی";
    showToast(state.privateMode ? "حالت خصوصی فعال شد (بدون ذخیره تاریخچه)." : "حالت خصوصی خاموش شد.");
  }

  function openOwnerPinBox() {
    const existing = $("dana-pin-modal");
    if (existing) existing.remove();
    const wrap = document.createElement("div");
    wrap.id = "dana-pin-modal";
    wrap.className = "fixed inset-0 z-[100001] bg-black/75 flex items-center justify-center p-4";
    const card = document.createElement("div");
    card.className = "glass rounded-2xl p-4 w-full max-w-xs space-y-3 border border-white/15 bg-[#0f172a]";
    const title = document.createElement("div");
    title.className = "text-sm font-semibold text-amber-300";
    title.textContent = "ورود به پنل ادمین";
    const input = document.createElement("input");
    input.type = "password";
    input.placeholder = "رمز ادمین";
    input.className = "w-full bg-black/50 rounded-xl px-3 py-2 text-xs border border-white/15 outline-none text-white";
    const row = document.createElement("div");
    row.className = "flex gap-2 justify-end";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "px-3 py-1.5 rounded-lg bg-white/10 text-xs text-white";
    cancel.textContent = "انصراف";
    cancel.onclick = () => wrap.remove();
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "px-3 py-1.5 rounded-lg bg-emerald-600 text-xs text-white";
    ok.textContent = "ورود";
    ok.onclick = () => {
      const val = (input.value || "").trim();
      if (val === state.ownerPin) {
        state.isOwner = true;
        setLS(STORAGE.isOwner, "1");
        applyOwnerUI();
        wrap.remove();
        showToast("حالت ادمین فعال شد.");
      } else {
        showToast("رمز اشتباه است.");
      }
    };
    row.append(cancel, ok);
    card.append(title, input, row);
    wrap.appendChild(card);
    wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
    document.body.appendChild(wrap);
    input.focus();
  }

  function handleBrandTapImpl() {
    brandTapCount += 1;
    if (brandTapTimer) clearTimeout(brandTapTimer);
    brandTapTimer = setTimeout(() => { brandTapCount = 0; }, 1800);
    if (brandTapCount >= 5) {
      brandTapCount = 0;
      if (state.isOwner) {
        switchTabImpl("settings");
        showToast("پنل ادمین فعال است.");
      } else {
        openOwnerPinBox();
      }
    }
  }

  function saveOwnerSettingsImpl() {
    const newUrl = ($("worker-url")?.value || "").trim().replace(/\/+$/, "");
    const newToken = ($("admin-token")?.value || "").trim();
    const newPin = ($("owner-pin")?.value || "").trim();

    if (newUrl && /^https:\/\//.test(newUrl)) {
      state.workerUrl = newUrl;
      setLS(STORAGE.workerUrl, newUrl);
    } else if (!newUrl) {
      state.workerUrl = DEFAULT_WORKER_URL;
      setLS(STORAGE.workerUrl, DEFAULT_WORKER_URL);
    }

    state.adminToken = newToken;
    setLS(STORAGE.adminToken, newToken);

    if (newPin) {
      state.ownerPin = newPin;
      setLS(STORAGE.ownerPin, newPin);
      if ($("owner-pin")) $("owner-pin").value = "";
    }

    syncSettings();
    updateQuota("", state.adminToken ? "1" : "0");
    showToast("تنظیمات ذخیره شد.");
  }

  function logoutOwnerImpl() {
    state.isOwner = false;
    setLS(STORAGE.isOwner, "0");
    applyOwnerUI();
    switchTabImpl("chat");
    showToast("از حالت ادمین خارج شدید.");
  }

  function quickActionImpl(kind) {
    const inp = $("chat-input");
    if (kind === "image") {
      switchTabImpl("image");
    } else if (kind === "app") {
      setModelImpl("gemini", "gemini-3.8-flash", "Build");
      if (inp) {
        inp.value = "یک اپ تک‌فایله کامل HTML/CSS/JS با طراحی فارسی بساز برای: ";
        inp.focus();
      }
    }
  }

  async function handleFileUploadImpl(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
      let content = "";
      if (file.type === "application/pdf" && window.pdfjsLib) {
        showToast("در حال خواندن PDF...");
        const buf = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
        const pages = [];
        for (let i = 1; i <= Math.min(pdf.numPages, 15); i += 1) {
          const p = await pdf.getPage(i);
          const tc = await p.getTextContent();
          pages.push(tc.items.map((it) => it.str).join(" "));
        }
        content = pages.join("\n").slice(0, 20000);
      } else if (file.type.startsWith("image/") && window.Tesseract) {
        showToast("در حال استخراج متن تصویر (OCR)...");
        const res = await window.Tesseract.recognize(file, "fas+eng");
        content = (res?.data?.text || "").trim().slice(0, 12000);
      } else {
        content = (await file.text()).slice(0, 20000);
      }
      pendingAttachment = { name: file.name, content: content || "[فایل خالی یا غیرمتنی]" };
      const nameEl = $("attachment-name");
      if (nameEl) nameEl.textContent = file.name;
      toggleEl("attachment-pill", true, "flex");
      showToast("فایل ضمیمه شد: " + file.name);
    } catch (err) {
      showToast("خطا در خواندن فایل: " + (err?.message || "نامشخص"));
    }
  }

  function parseImageIntent(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;
    const prefixRegex =
      /^(?:لطفاً\s+|لطفا\s+)?(?:یک\s+)?(?:پرامپت\s+)?(?:تصویر|عکس|بنر|پوستر|لوگو|نقاشی)\s*(?:بنویس|بساز|بکش|طراحی کن|درست کن|ایجاد کن)?\s*[:\-–—]?\s*/i;
    const isImageKeyword =
      /(?:^|\s)(?:عکس\s+بساز|تصویر\s+بساز|بنر\s+بساز|ایجاد\s+تصویر|ساخت\s+تصویر|پوستر\s+بساز|لوگو\s+بساز|generate\s+image|create\s+image|draw\s+|make\s+an?\s+image)/i.test(text) ||
      /^یک\s+پرامپت\s+تصویر/i.test(text);
    if (!isImageKeyword) return null;
    return text.replace(prefixRegex, "").trim() || text;
  }

  async function translatePromptToEnglish(text) {
    if (!/[\u0600-\u06FF]/.test(text)) return text;
    try {
      const endpoint = (state.workerUrl || DEFAULT_WORKER_URL).replace(/\/+$/, "");
      const headers = { "Content-Type": "application/json" };
      if (state.adminToken) headers["X-Admin-Token"] = state.adminToken;
      const ctrl = new AbortController();
      const tId = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          prompt: `Translate the following Persian image description into a concise, vivid English image generation prompt. Return ONLY the English prompt with no explanation or quotes:\n\n${text}`,
          provider: state.provider,
          model: state.model,
          mode: "Fast",
          stream: false,
          lang: "en"
        })
      });
      clearTimeout(tId);
      if (!res.ok) return text;
      const out = ((await res.text()) || "").trim().replace(/^["']|["']$/g, "");
      return out.length > 2 ? out : text;
    } catch {
      return text;
    }
  }

  async function generateImageImpl() {
    const promptEl = $("image-prompt") || $("chat-input");
    const ratioEl = $("img-ratio") || $("image-ratio");
    const outEl = $("image-gallery") || $("image-result") || $("tab-image");
    const rawPrompt = (promptEl?.value || "").trim();
    if (!rawPrompt) {
      showToast("ابتدا توضیح تصویر را بنویس.");
      return;
    }
    const ratio = ratioEl?.value || "16:9";
    const [w, h] = ratio === "1:1" ? [1024, 1024] : ratio === "9:16" ? [768, 1344] : [1280, 720];

    const card = document.createElement("div");
    card.className = "glass rounded-2xl p-2 space-y-2 border border-white/10";
    card.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div>';
    if (outEl) outEl.prepend(card);

    const prompt = await translatePromptToEnglish(rawPrompt);
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true`;

    const img = new Image();
    img.src = url;
    img.alt = rawPrompt;
    img.className = "w-full rounded-xl border border-white/15";
    img.onload = () => {
      card.innerHTML = "";
      const wrap = document.createElement("div");
      wrap.className = "dana-img-wrap";
      const badge = document.createElement("span");
      badge.className = "dana-img-watermark";
      badge.textContent = "Dana ai";
      wrap.append(img, badge);
      const dl = document.createElement("a");
      dl.href = url;
      dl.download = "dana-image.png";
      dl.target = "_blank";
      dl.rel = "noopener";
      dl.className = "inline-block text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-200";
      dl.textContent = "باز کردن / دانلود تصویر";
      card.append(wrap, dl);
    };
    img.onerror = () => {
      card.innerHTML = "";
      const err = document.createElement("div");
      err.className = "p-2 text-xs text-rose-200 space-y-1";
      err.textContent = "بارگذاری تصویر ناموفق بود. ";
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      link.className = "underline text-cyan-300";
      link.textContent = "لینک مستقیم";
      err.appendChild(link);
      card.appendChild(err);
    };
  }

  function setVoiceButtonState(recording) {
    isRecordingVoice = Boolean(recording);
    const btn = document.querySelector('button[onclick*="toggleVoiceInput"]');
    if (!btn) return;
    btn.classList.toggle("ring-2", isRecordingVoice);
    btn.classList.toggle("ring-rose-400", isRecordingVoice);
    btn.classList.toggle("text-rose-300", isRecordingVoice);
    btn.setAttribute("title", isRecordingVoice ? "توقف ضبط صدا" : "تایپ صوتی");
  }

  async function toggleVoiceInputImpl() {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      showToast("تشخیص صدا در این مرورگر پشتیبانی نمی‌شود.");
      return;
    }
    if (isRecordingVoice && recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
      setVoiceButtonState(false);
      showToast("ضبط صوتی متوقف شد.");
      return;
    }
    try {
      const rec = new SpeechRecognitionCtor();
      recognition = rec;
      rec.lang = "fa-IR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;
      const inp = $("chat-input");
      const baseValue = (inp?.value || "").trim();

      rec.onstart = () => {
        setVoiceButtonState(true);
        showToast("در حال گوش دادن... صحبت کنید.");
      };
      rec.onresult = (ev) => {
        let transcript = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          transcript += ev.results[i]?.[0]?.transcript || "";
        }
        transcript = transcript.trim();
        if (inp && transcript) {
          inp.value = baseValue ? `${baseValue} ${transcript}` : transcript;
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        }
      };
      rec.onerror = (ev) => {
        const code = ev?.error || "unknown";
        setVoiceButtonState(false);
        recognition = null;
        if (code !== "aborted") {
          showToast("خطای میکروفون: " + code);
        }
      };
      rec.onend = () => {
        setVoiceButtonState(false);
        recognition = null;
      };
      rec.start();
    } catch (err) {
      setVoiceButtonState(false);
      recognition = null;
      showToast("فعال‌سازی میکروفون ناموفق بود: " + (err?.message || ""));
    }
  }

  function stopGenerationImpl() {
    if (abortController) {
      try { abortController.abort(); } catch {}
      abortController = null;
    }
    setComposerBusy(false);
  }

  function closePreviewModalImpl() {
    toggleEl("preview-modal", false, "none");
  }

  function lblRateImpl() {
    const el = $("lbl-rate");
    const r = Number($("remix-rate")?.value || 1);
    if (el) el.textContent = r.toFixed(2) + "x";
  }

  function lblBassImpl() {
    const el = $("lbl-bass");
    const b = Number($("remix-bass")?.value || 4);
    if (el) el.textContent = b + " dB";
  }

  function encodeWav(buffer) {
    const numCh = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const samples = buffer.length;
    const dataSize = samples * numCh * 2;
    const ab = new ArrayBuffer(44 + dataSize);
    const view = new DataView(ab);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);
    let offset = 44;
    for (let i = 0; i < samples; i += 1) {
      for (let ch = 0; ch < numCh; ch += 1) {
        const s = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([ab], { type: "audio/wav" });
  }

  async function renderAndSaveRemixImpl() {
    const file = $("music-file")?.files?.[0];
    const status = $("music-status");
    const list = $("music-list");
    if (!file) {
      showToast("ابتدا یک فایل صوتی انتخاب کنید.");
      return;
    }
    try {
      if (status) status.textContent = "در حال پردازش صدا...";
      const rate = Number($("remix-rate")?.value || 1);
      const bass = Number($("remix-bass")?.value || 4);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const rawBuf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(rawBuf);
      const outLen = Math.max(1, Math.floor(decoded.length / rate));
      const offline = new OfflineAudioContext(decoded.numberOfChannels, outLen, decoded.sampleRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = rate;
      const filter = offline.createBiquadFilter();
      filter.type = "lowshelf";
      filter.frequency.value = 180;
      filter.gain.value = bass;
      src.connect(filter);
      filter.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();
      const wavBlob = encodeWav(rendered);
      const url = URL.createObjectURL(wavBlob);
      if (list) {
        const row = document.createElement("div");
        row.className = "p-2.5 rounded-xl bg-white/5 border border-white/10 space-y-2 text-xs";
        const name = document.createElement("div");
        name.textContent = `${file.name} (${rate.toFixed(2)}x, bass +${bass}dB)`;
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.src = url;
        audio.className = "w-full";
        const dl = document.createElement("a");
        dl.href = url;
        dl.download = "dana-remix.wav";
        dl.className = "inline-block px-3 py-1 rounded-lg bg-indigo-600/40 border border-indigo-400/40 text-indigo-100";
        dl.textContent = "دانلود WAV";
        row.append(name, audio, dl);
        list.prepend(row);
      }
      if (status) status.textContent = "رندر آماده شد.";
      ctx.close?.();
    } catch (err) {
      if (status) status.textContent = "خطا در پردازش: " + (err?.message || "");
      showToast("خطا در رندر صدا.");
    }
  }

  function safeMath(expr) {
    const cleaned = String(expr || "").replace(/\s+/g, "");
    if (!cleaned || !/^[\d+\-*/().]+$/.test(cleaned)) {
      throw new Error("عبارت ریاضی نامعتبر است.");
    }
    const tokens = cleaned.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
    if (!tokens) throw new Error("خطا در عبارت.");
    let pos = 0;
    const peek = () => tokens[pos];
    const eat = () => tokens[pos++];
    function parseExpr() {
      let left = parseTerm();
      while (peek() === "+" || peek() === "-") {
        const op = eat();
        const right = parseTerm();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      let left = parseFactor();
      while (peek() === "*" || peek() === "/") {
        const op = eat();
        const right = parseFactor();
        left = op === "*" ? left * right : left / right;
      }
      return left;
    }
    function parseFactor() {
      const t = peek();
      if (t === "(") {
        eat();
        const v = parseExpr();
        if (eat() !== ")") throw new Error("پرانتز بسته نشده.");
        return v;
      }
      if (t === "-") {
        eat();
        return -parseFactor();
      }
      if (t === "+") {
        eat();
        return parseFactor();
      }
      if (t === undefined || !/^\d/.test(t)) throw new Error("توکن نامعتبر: " + t);
      return Number(eat());
    }
    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) throw new Error("نتیجه نامعتبر.");
    return result;
  }

  function getTermFs() {
    try { return JSON.parse(getLS(STORAGE.termFs) || "{}"); } catch { return {}; }
  }

  function printTerm(text, cls = "") {
    const scr = $("term-screen");
    if (!scr) return;
    const line = document.createElement("div");
    if (cls) line.className = cls;
    line.textContent = String(text ?? "");
    scr.appendChild(line);
    scr.scrollTop = scr.scrollHeight;
  }

  function saveBridgeUrlImpl() {
    const val = ($("bridge-url")?.value || "").trim().replace(/\/+$/, "");
    state.bridgeUrl = val;
    setLS(STORAGE.bridgeUrl, val);
    showToast(val ? "آدرس پل Termux ذخیره شد." : "پل Termux پاک شد.");
  }

  async function runTerminalCmdImpl(event) {
    event?.preventDefault?.();
    const inp = $("term-input");
    const raw = (inp?.value || "").trim();
    if (!raw) return;
    if (inp) inp.value = "";
    printTerm("$ " + raw, "text-white/90");
    const parts = raw.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg1 = parts[1];
    const rest = parts.slice(2).join(" ");
    const fsData = getTermFs();

    try {
      if (cmd === "help") {
        printTerm("Commands: help, ls, cat <file>, write <file> <text>, rm <file>, calc <expr>, date, clear, export");
      } else if (cmd === "clear") {
        const scr = $("term-screen");
        if (scr) scr.innerHTML = "";
      } else if (cmd === "date") {
        printTerm(new Date().toString());
      } else if (cmd === "ls") {
        const keys = Object.keys(fsData);
        printTerm(keys.length ? keys.join("  ") : "(empty)");
      } else if (cmd === "cat") {
        printTerm(arg1 && arg1 in fsData ? fsData[arg1] : "File not found.");
      } else if (cmd === "write") {
        if (!arg1) { printTerm("Usage: write <file> <text>"); return; }
        fsData[arg1] = rest;
        setLS(STORAGE.termFs, JSON.stringify(fsData));
        printTerm("Saved: " + arg1);
      } else if (cmd === "rm") {
        if (arg1 && arg1 in fsData) {
          delete fsData[arg1];
          setLS(STORAGE.termFs, JSON.stringify(fsData));
          printTerm("Removed: " + arg1);
        } else {
          printTerm("File not found.");
        }
      } else if (cmd === "calc") {
        printTerm(String(safeMath(parts.slice(1).join(" "))));
      } else if (cmd === "export") {
        printTerm(JSON.stringify(state.history.slice(-10), null, 2));
      } else if (state.bridgeUrl) {
        const res = await fetch(state.bridgeUrl + "/exec", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cmd: raw })
        });
        printTerm(await res.text());
      } else {
        printTerm("Unknown command. Type 'help'.");
      }
    } catch (err) {
      printTerm("Error: " + (err?.message || ""), "text-rose-300");
    }
  }

  async function sendMessageImpl() {
    const inp = $("chat-input");
    const raw = (inp?.value || "").trim();
    if ((!raw && !pendingAttachment) || state.busy) return;

    const attachmentCopy = pendingAttachment;
    const prompt = attachmentCopy
      ? `${raw}\n\n[ضمیمه: ${attachmentCopy.name}]\n${attachmentCopy.content}`
      : raw;

    setComposerBusy(true);
    appendMsg("user", raw || attachmentCopy.name, false, true);
    state.history.push({ role: "user", text: prompt });
    saveHistory();
    clearAttachmentImpl();
    if (inp) {
      inp.value = "";
      inp.style.height = "auto";
    }

    const botEl = appendMsg("assistant", "", true, false);
    const imagePrompt = !attachmentCopy ? parseImageIntent(raw) : null;
    const endpoint = (state.workerUrl || DEFAULT_WORKER_URL).replace(/\/+$/, "");

    if (imagePrompt) {
      try {
        const enPrompt = await translatePromptToEnglish(imagePrompt);
        const seed = Math.floor(Math.random() * 999999);
        const finalImgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(enPrompt)}?width=1024&height=1024&seed=${seed}&nologo=true`;
        if (botEl) {
          botEl.dataset.danaActionsAttached = "";
          botEl.innerHTML = `
            <div class="space-y-2">
              <div class="dana-img-status text-xs text-cyan-200/90">تصویر در حال ساخت است...</div>
              <div class="dana-img-wrap">
                <img src="${finalImgUrl}" alt="${escapeHtml(imagePrompt)}" class="w-full rounded-2xl border border-white/15" loading="eager"
                  onload="this.closest('.space-y-2')?.querySelector('.dana-img-status')?.remove();" />
                <span class="dana-img-watermark">Dana ai</span>
              </div>
              <a href="${finalImgUrl}" target="_blank" rel="noopener" download="dana-image.png" class="inline-block text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">دانلود تصویر</a>
            </div>`;
          botEl.dataset.rawText = finalImgUrl;
          if (typeof window.DanaAttachMessageActions === "function") {
            try { window.DanaAttachMessageActions(botEl); } catch {}
          }
        }
        state.history.push({ role: "assistant", text: finalImgUrl });
        saveHistory();
      } catch (err) {
        attachRetryButton(botEl, raw, "خطا در ساخت تصویر: " + (err?.message || ""));
      } finally {
        setComposerBusy(false);
      }
      return;
    }

    abortController = new AbortController();
    const timeoutId = setTimeout(() => {
      try { abortController?.abort(); } catch {}
    }, REQUEST_TIMEOUT_MS);

    const headers = { "Content-Type": "application/json" };
    if (state.adminToken) headers["X-Admin-Token"] = state.adminToken;

    try {
      const payload = {
        prompt,
        provider: state.provider,
        model: state.model,
        mode: state.mode,
        stream: false,
        lang: "fa"
      };
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        signal: abortController.signal,
        body: JSON.stringify(payload)
      });
      updateQuota(res.headers.get("X-Quota-Remaining"), res.headers.get("X-Admin-Verified"));
      const txt = await res.text();

      if (!res.ok) {
        attachRetryButton(botEl, raw, `خطای سرور (${res.status}): ${txt.slice(0, 200)}`);
        return;
      }

      const finalText = txt || "پاسخ خالی بود.";
      if (botEl) {
        botEl.dataset.danaActionsAttached = "";
        botEl.innerHTML = renderMarkdown(finalText);
        botEl.dataset.rawText = finalText;
        if (typeof window.DanaAttachMessageActions === "function") {
          try { window.DanaAttachMessageActions(botEl); } catch {}
        }
      }
      state.history.push({ role: "assistant", text: finalText });
      saveHistory();
    } catch (err) {
      const errMsg = err?.name === "AbortError"
        ? "زمان پاسخ‌گویی تمام شد (تایم‌اوت). دوباره تلاش کنید."
        : "خطای شبکه (CORS/Worker/VPN): " + (err?.message || "Failed to fetch");
      attachRetryButton(botEl, raw, errMsg);
    } finally {
      clearTimeout(timeoutId);
      abortController = null;
      setComposerBusy(false);
    }
  }

  function applySwUpdateImpl() {
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }

  function runSelfHeal() {
    try {
      const savedUrl = getLS(STORAGE.workerUrl).trim();
      if (!savedUrl || !savedUrl.startsWith("https://")) {
        state.workerUrl = DEFAULT_WORKER_URL;
        setLS(STORAGE.workerUrl, DEFAULT_WORKER_URL);
      }
      const rawHistory = getLS(STORAGE.history);
      if (rawHistory && !Array.isArray(JSON.parse(rawHistory))) {
        setLS(STORAGE.history, "[]");
        state.history = [];
      }
    } catch {
      setLS(STORAGE.history, "[]");
      state.history = [];
    }
  }

  // ثبت مستقیم و غیربازگشتی تمام توابع سراسری روی window
  window.toggleEl = toggleEl;
  window.showToast = showToast;
  window.notify = showToast;
  window.openHistoryDrawer = openHistoryDrawerImpl;
  window.closeHistoryDrawer = closeHistoryDrawerImpl;
  window.renderHistoryList = renderHistoryListImpl;
  window.openModeSheet = openModeSheetImpl;
  window.openModesSheet = openModeSheetImpl;
  window.closeModeSheet = closeModeSheetImpl;
  window.closeModesSheet = closeModeSheetImpl;
  window.setModel = setModelImpl;
  window.startNewChat = startNewChatImpl;
  window.handleBrandTap = handleBrandTapImpl;
  window.togglePrivateMode = togglePrivateModeImpl;
  window.clearAttachment = clearAttachmentImpl;
  window.quickAction = quickActionImpl;
  window.handleFileUpload = handleFileUploadImpl;
  window.saveOwnerSettings = saveOwnerSettingsImpl;
  window.logoutOwner = logoutOwnerImpl;
  window.switchTab = switchTabImpl;
  window.toggleVoiceInput = toggleVoiceInputImpl;
  window.stopGeneration = stopGenerationImpl;
  window.closePreviewModal = closePreviewModalImpl;
  window.generateImage = generateImageImpl;
  window.generateStudioImage = generateImageImpl;
  window.lblRate = lblRateImpl;
  window.lblBass = lblBassImpl;
  window.renderAndSaveRemix = renderAndSaveRemixImpl;
  window.saveBridgeUrl = saveBridgeUrlImpl;
  window.runTerminalCmd = runTerminalCmdImpl;
  window.sendMessage = sendMessageImpl;
  window.applySwUpdate = applySwUpdateImpl;

  document.addEventListener("DOMContentLoaded", () => {
    runSelfHeal();
    injectAmbientStyles();
    initScrollDownButton();
    initStarterChips();
    try { window.lucide?.createIcons(); } catch {}
    applyOwnerUI();
    syncSettings();
    updateQuota("", state.adminToken ? "1" : "0");
    renderSavedHistoryOnLoad();
    switchTabImpl("chat");

    const chatInp = $("chat-input");
    if (chatInp) {
      chatInp.addEventListener("input", () => {
        chatInp.style.height = "auto";
        chatInp.style.height = Math.min(chatInp.scrollHeight, 144) + "px";
      });
      chatInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          sendMessageImpl();
        }
      });
    }

    if ("serviceWorker" in navigator) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });

      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((reg) => {
        swRegistration = reg;
        reg.update().catch(() => {});
        if (reg.waiting) toggleEl("update-banner", true, "flex");
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) {
              toggleEl("update-banner", true, "flex");
            }
          });
        });
      }).catch(() => {});
    }
  });
})();
;(() => {
  if (window.__danaPatchV2) return;
  window.__danaPatchV2 = true;

  const style = document.createElement("style");
  style.id = "dana-patch-v2-style";
  style.textContent = `
    .dana-img-wrap { position: relative !important; display: block !important; overflow: hidden !important; border-radius: 16px !important; }
    .dana-img-wrap img { display: block !important; width: 100% !important; height: auto !important; }
    .dana-img-watermark {
      position: absolute !important; right: 10px !important; bottom: 10px !important; left: auto !important; top: auto !important;
      z-index: 20 !important; background: rgba(2, 6, 23, 0.92) !important; color: #f8fafc !important;
      border: 1px solid rgba(56, 189, 248, 0.65) !important; padding: 4px 12px !important;
      border-radius: 999px !important; font-size: 12px !important; font-weight: 800 !important; pointer-events: none !important;
    }
  `;
  document.head.appendChild(style);

  // تبدیل لینک‌های خام pollinations در پیام‌ها به کارت تصویر با واترمارک Dana ai
  const upgradePollinationsLinks = () => {
    document.querySelectorAll('[data-role="assistant"]').forEach((el) => {
      if (el.dataset.danaImgUpgraded === "1") return;
      const txt = (el.dataset.rawText || el.textContent || "").trim();
      const match = txt.match(/https:\/\/image\.pollinations\.ai\/prompt\/[^\s"'<>]+/i);
      if (!match) return;
      const url = match[0];
      el.dataset.danaImgUpgraded = "1";
      el.innerHTML = `
        <div class="space-y-2">
          <div class="dana-img-wrap">
            <img src="${url}" alt="Dana ai image" loading="eager" />
            <span class="dana-img-watermark">Dana ai</span>
          </div>
          <a href="${url}" target="_blank" rel="noopener" download="dana-image.png" class="inline-block text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">دانلود تصویر</a>
        </div>
      `;
    });
  };

  // بازیابی / تنظیم سریع رمز ادمین در کنسول یا با کلید کمکی
  window.danaResetAdminPin = (newPin = "admin") => {
    try {
      localStorage.setItem("dana_owner_pin", String(newPin));
      localStorage.setItem("dana_is_owner", "1");
    } catch {}
    window.showToast?.("رمز ادمین روی «" + newPin + "» تنظیم و حالت ادمین فعال شد.");
    setTimeout(() => location.reload(), 600);
  };

  // ارتقای اکشن ساخت اپ به حالت چندفایله
  const origQuickAction = window.quickAction;
  window.quickAction = (kind) => {
    if (kind === "app") {
      window.setModel?.("gemini", "gemini-3.8-flash", "Build");
      const inp = document.getElementById("chat-input");
      if (inp) {
        inp.value = "یک اپ چندفایله کامل (index.html، css/style.css و js/app.js) با کد جداگانه هر فایل و توضیح کوتاه بساز برای: ";
        inp.focus();
      }
      return;
    }
    if (typeof origQuickAction === "function") origQuickAction(kind);
  };

  const obs = new MutationObserver(() => upgradePollinationsLinks());
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    upgradePollinationsLinks();
  }
})();
 ;(() => {
  if (window.__danaSixDotsPatch) return;
  window.__danaSixDotsPatch = true;

  const states = [
    "dana-dot-state-0", // موج عمودی
    "dana-dot-state-1", // چرخش گروهی
    "dana-dot-state-2", // نبض و بزرگ‌شدن
    "dana-dot-state-3", // پرش متناوب
    "dana-dot-state-4", // باز و بسته شدن افقی
    "dana-dot-state-5"  // درخشش و جابه‌جایی رنگی
  ];

  const style = document.createElement("style");
  style.id = "dana-six-dots-style";
  style.textContent = `
    .dana-dots {
      display: inline-flex !important;
      align-items: center !important;
      gap: 8px !important;
      padding: 6px 8px !important;
      transition: transform 0.35s ease, gap 0.35s ease;
    }
    .dana-dots span {
      width: 9px !important;
      height: 9px !important;
      border-radius: 9999px !important;
      display: inline-block !important;
      transition: transform 0.35s ease, box-shadow 0.35s ease;
    }
    .dana-dots span:nth-child(1) { background: #34d399 !important; }
    .dana-dots span:nth-child(2) { background: #38bdf8 !important; }
    .dana-dots span:nth-child(3) { background: #a78bfa !important; }

    /* حالت 1: موج عمودی */
    .dana-dots.dana-dot-state-0 span { animation: danaS0 1.1s infinite ease-in-out; }
    .dana-dots.dana-dot-state-0 span:nth-child(2) { animation-delay: 0.16s; }
    .dana-dots.dana-dot-state-0 span:nth-child(3) { animation-delay: 0.32s; }
    @keyframes danaS0 { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }

    /* حالت 2: چرخش گروهی */
    .dana-dots.dana-dot-state-1 { animation: danaS1 1.4s infinite cubic-bezier(0.4,0,0.2,1); }
    @keyframes danaS1 { 0%{transform:rotate(0deg)} 100%{transform:rotate(360deg)} }

    /* حالت 3: نبض و بزرگ‌شدن */
    .dana-dots.dana-dot-state-2 span { animation: danaS2 1s infinite ease-in-out; }
    .dana-dots.dana-dot-state-2 span:nth-child(2) { animation-delay: 0.2s; }
    .dana-dots.dana-dot-state-2 span:nth-child(3) { animation-delay: 0.4s; }
    @keyframes danaS2 { 0%,100%{transform:scale(0.75);opacity:0.65} 50%{transform:scale(1.45);opacity:1} }

    /* حالت 4: پرش متناوب */
    .dana-dots.dana-dot-state-3 span:nth-child(odd) { animation: danaS3a 0.9s infinite ease-in-out; }
    .dana-dots.dana-dot-state-3 span:nth-child(even) { animation: danaS3b 0.9s infinite ease-in-out; }
    @keyframes danaS3a { 0%,100%{transform:translateY(-5px)} 50%{transform:translateY(5px)} }
    @keyframes danaS3b { 0%,100%{transform:translateY(5px)} 50%{transform:translateY(-5px)} }

    /* حالت 5: باز و بسته شدن افقی */
    .dana-dots.dana-dot-state-4 { gap: 16px !important; }
    .dana-dots.dana-dot-state-4 span { animation: danaS4 1.1s infinite ease-in-out; }
    @keyframes danaS4 { 0%,100%{transform:scaleX(1)} 50%{transform:scaleX(1.55)} }

    /* حالت 6: درخشش و هاله رنگی */
    .dana-dots.dana-dot-state-5 span {
      animation: danaS5 1.2s infinite alternate ease-in-out;
      box-shadow: 0 0 12px currentColor;
    }
    .dana-dots.dana-dot-state-5 span:nth-child(1) { color: #34d399; }
    .dana-dots.dana-dot-state-5 span:nth-child(2) { color: #38bdf8; animation-delay: 0.2s; }
    .dana-dots.dana-dot-state-5 span:nth-child(3) { color: #a78bfa; animation-delay: 0.4s; }
    @keyframes danaS5 { 0%{transform:translateY(0) scale(0.9)} 100%{transform:translateY(-6px) scale(1.25)} }
  `;
  document.head.appendChild(style);

  let idx = 0;
  const cycleDots = () => {
    const dotsList = document.querySelectorAll(".dana-dots");
    if (!dotsList.length) return;
    const nextClass = states[idx % states.length];
    dotsList.forEach((el) => {
      states.forEach((c) => el.classList.remove(c));
      el.classList.add(nextClass);
      el.dataset.stateIndex = String((idx % states.length) + 1);
    });
    idx += 1;
  };

  const obs = new MutationObserver(() => cycleDots());
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    cycleDots();
  }
  setInterval(cycleDots, 1800);
})();
 

;(() => {
  if (window.__danaSixDotsPatch) return;
  window.__danaSixDotsPatch = true;
  const states = [
    "dana-dot-state-0",
    "dana-dot-state-1",
    "dana-dot-state-2",
    "dana-dot-state-3",
    "dana-dot-state-4",
    "dana-dot-state-5"
  ];
  const style = document.createElement("style");
  style.id = "dana-six-dots-style";
  style.textContent = `
    .dana-dots{display:inline-flex!important;align-items:center!important;gap:8px!important;padding:6px 8px!important;transition:transform .35s ease,gap .35s ease}
    .dana-dots span{width:9px!important;height:9px!important;border-radius:9999px!important;display:inline-block!important;transition:transform .35s ease,box-shadow .35s ease}
    .dana-dots span:nth-child(1){background:#34d399!important}
    .dana-dots span:nth-child(2){background:#38bdf8!important}
    .dana-dots span:nth-child(3){background:#a78bfa!important}
    .dana-dots.dana-dot-state-0 span{animation:danaS0 1.1s infinite ease-in-out}
    .dana-dots.dana-dot-state-0 span:nth-child(2){animation-delay:.16s}
    .dana-dots.dana-dot-state-0 span:nth-child(3){animation-delay:.32s}
    @keyframes danaS0{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
    .dana-dots.dana-dot-state-1{animation:danaS1 1.4s infinite cubic-bezier(.4,0,.2,1)}
    @keyframes danaS1{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}
    .dana-dots.dana-dot-state-2 span{animation:danaS2 1s infinite ease-in-out}
    .dana-dots.dana-dot-state-2 span:nth-child(2){animation-delay:.2s}
    .dana-dots.dana-dot-state-2 span:nth-child(3){animation-delay:.4s}
    @keyframes danaS2{0%,100%{transform:scale(.75);opacity:.65}50%{transform:scale(1.45);opacity:1}}
    .dana-dots.dana-dot-state-3 span:nth-child(odd){animation:danaS3a .9s infinite ease-in-out}
    .dana-dots.dana-dot-state-3 span:nth-child(even){animation:danaS3b .9s infinite ease-in-out}
    @keyframes danaS3a{0%,100%{transform:translateY(-5px)}50%{transform:translateY(5px)}}
    @keyframes danaS3b{0%,100%{transform:translateY(5px)}50%{transform:translateY(-5px)}}
    .dana-dots.dana-dot-state-4{gap:16px!important}
    .dana-dots.dana-dot-state-4 span{animation:danaS4 1.1s infinite ease-in-out}
    @keyframes danaS4{0%,100%{transform:scaleX(1)}50%{transform:scaleX(1.55)}}
    .dana-dots.dana-dot-state-5 span{animation:danaS5 1.2s infinite alternate ease-in-out;box-shadow:0 0 12px currentColor}
    .dana-dots.dana-dot-state-5 span:nth-child(1){color:#34d399}
    .dana-dots.dana-dot-state-5 span:nth-child(2){color:#38bdf8;animation-delay:.2s}
    .dana-dots.dana-dot-state-5 span:nth-child(3){color:#a78bfa;animation-delay:.4s}
    @keyframes danaS5{0%{transform:translateY(0) scale(.9)}100%{transform:translateY(-6px) scale(1.25)}}
  `;
  document.head.appendChild(style);
  let idx = 0;
  const cycle = () => {
    const list = document.querySelectorAll(".dana-dots");
    if (!list.length) return;
    const cls = states[idx % states.length];
    list.forEach((el) => {
      states.forEach((c) => el.classList.remove(c));
      el.classList.add(cls);
    });
    idx += 1;
  };
  const obs = new MutationObserver(cycle);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    cycle();
  }
  setInterval(cycle, 1800);
})();

;(() => {
  if (window.__danaCoreV3) return;
  window.__danaCoreV3 = true;

  // 1) CSS قفل‌شده برای واترمارک روی تصویر و کارت چندفایله
  const st = document.createElement("style");
  st.id = "dana-core-v3-style";
  st.textContent = `
    .dana-wm-box{position:relative!important;display:block!important;width:100%!important;border-radius:16px!important;overflow:hidden!important;background:#090d16!important}
    .dana-wm-box img,.dana-wm-box canvas{display:block!important;width:100%!important;height:auto!important}
    .dana-wm-badge{position:absolute!important;right:8px!important;bottom:8px!important;z-index:30!important;background:rgba(2,6,23,.96)!important;color:#f8fafc!important;border:1px solid rgba(56,189,248,.75)!important;padding:5px 14px!important;border-radius:10px!important;font-size:12px!important;font-weight:800!important;pointer-events:none!important;box-shadow:0 6px 18px rgba(0,0,0,.6)!important}
    .dana-multi-bar{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;direction:rtl}
    .dana-multi-btn{padding:6px 12px;border-radius:10px;font-size:11px;font-weight:700;background:rgba(20,184,166,.18);color:#99f6e4;border:1px solid rgba(45,212,191,.4);cursor:pointer}
  `;
  document.head.appendChild(st);

  // 2) جایگزینی واقعی واترمارک روی Canvas (با fallback لایه قفل‌شده)
  async function stampDanaImage(container, url, filename = "dana-ai-image.png") {
    if (!container || !url) return;
    container.innerHTML = "";
    const box = document.createElement("div");
    box.className = "dana-wm-box";

    const badge = document.createElement("span");
    badge.className = "dana-wm-badge";
    badge.textContent = "Dana ai";

    const dl = document.createElement("a");
    dl.target = "_blank";
    dl.rel = "noopener";
    dl.download = filename;
    dl.href = url;
    dl.className = "inline-block mt-2 text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200";
    dl.textContent = "دانلود تصویر Dana ai";

    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.src = url;
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1024;
      canvas.height = img.naturalHeight || 1024;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // پوشاندن گوشه پایین راست واترمارک منبع و درج لوگوی Dana ai
      const bw = Math.max(130, Math.round(canvas.width * 0.22));
      const bh = Math.max(42, Math.round(canvas.height * 0.065));
      const bx = canvas.width - bw - 12;
      const by = canvas.height - bh - 12;
      ctx.fillStyle = "rgba(2, 6, 23, 0.96)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.font = `bold ${Math.max(16, Math.round(bh * 0.48))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Dana ai", bx + bw / 2, by + bh / 2 + 1);

      const stampedUrl = canvas.toDataURL("image/png");
      dl.href = stampedUrl;
      box.appendChild(canvas);
      container.append(box, dl);
      return;
    } catch {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "Dana ai";
      box.append(img, badge);
      container.append(box, dl);
    }
  }

  const upgradeAllImages = () => {
    document.querySelectorAll('[data-role="assistant"]').forEach((el) => {
      if (el.dataset.danaStamped === "1") return;
      const raw = (el.dataset.rawText || el.textContent || "").trim();
      const m = raw.match(/https:\/\/image\.pollinations\.ai\/prompt\/[^\s"'<>]+/i);
      if (!m) return;
      el.dataset.danaStamped = "1";
      const holder = document.createElement("div");
      el.innerHTML = "";
      el.appendChild(holder);
      stampDanaImage(holder, m[0]);
    });
  };

  // 3) ساخت اپ چندفایله + خروجی ZIP واقعی
  const origQuick = window.quickAction;
  window.quickAction = (kind) => {
    if (kind === "app") {
      window.setModel?.("gemini", "gemini-3.8-flash", "Build");
      const inp = document.getElementById("chat-input");
      if (inp) {
        inp.value =
          "یک اپ چندفایله کامل بساز و هر فایل را دقیقاً با عنوان خودش در بلاک کد جدا بده:\n" +
          "1) index.html\n2) css/style.css\n3) js/app.js\nموضوع اپ: ";
        inp.focus();
      }
      return;
    }
    if (typeof origQuick === "function") origQuick(kind);
  };

  const attachMultiAppExport = () => {
    if (!window.JSZip) return;
    document.querySelectorAll('[data-role="assistant"]').forEach((el) => {
      if (el.dataset.danaZipReady === "1") return;
      const blocks = [...el.querySelectorAll("pre code")];
      if (blocks.length < 2) return;
      el.dataset.danaZipReady = "1";

      const bar = document.createElement("div");
      bar.className = "dana-multi-bar";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dana-multi-btn";
      btn.textContent = `📦 دانلود اپ چندفایله (ZIP - ${blocks.length} فایل)`;
      btn.onclick = async () => {
        const zip = new window.JSZip();
        const names = ["index.html", "css/style.css", "js/app.js"];
        blocks.forEach((codeEl, idx) => {
          const fname = names[idx] || `file-${idx + 1}.txt`;
          zip.file(fname, codeEl.innerText || "");
        });
        const blob = await zip.generateAsync({ type: "blob" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "dana-multi-app.zip";
        a.click();
      };
      bar.appendChild(btn);
      el.prepend(bar);
    });
  };

  // 4) ارتقای استودیو موزیک: تولید ملودی واقعی + پشتیبانی MP3 (با fallback به WAV)
  function encodeWavFromBuffer(buffer) {
    const chs = buffer.numberOfChannels;
    const rate = buffer.sampleRate;
    const len = buffer.length;
    const ab = new ArrayBuffer(44 + len * chs * 2);
    const v = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, "RIFF"); v.setUint32(4, 36 + len * chs * 2, true); ws(8, "WAVE");
    ws(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, chs, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * chs * 2, true); v.setUint16(32, chs * 2, true); v.setUint16(34, 16, true);
    ws(36, "data"); v.setUint32(40, len * chs * 2, true);
    let off = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < chs; c++) {
        const s = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i]));
        v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        off += 2;
      }
    }
    return new Blob([ab], { type: "audio/wav" });
  }

  function encodeMp3IfAvailable(buffer) {
    if (!window.lamejs || !window.lamejs.Mp3Encoder) return null;
    try {
      const chs = Math.min(2, buffer.numberOfChannels);
      const rate = buffer.sampleRate;
      const enc = new window.lamejs.Mp3Encoder(chs, rate, 128);
      const to16 = (f32) => {
        const out = new Int16Array(f32.length);
        for (let i = 0; i < f32.length; i++) {
          const s = Math.max(-1, Math.min(1, f32[i]));
          out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        return out;
      };
      const left = to16(buffer.getChannelData(0));
      const right = chs > 1 ? to16(buffer.getChannelData(1)) : left;
      const chunks = [];
      const step = 1152;
      for (let i = 0; i < left.length; i += step) {
        const buf = chs > 1
          ? enc.encodeBuffer(left.subarray(i, i + step), right.subarray(i, i + step))
          : enc.encodeBuffer(left.subarray(i, i + step));
        if (buf.length) chunks.push(buf);
      }
      const end = enc.flush();
      if (end.length) chunks.push(end);
      return new Blob(chunks, { type: "audio/mpeg" });
    } catch {
      return null;
    }
  }

  const musicSec = document.getElementById("tab-music");
  if (musicSec && !document.getElementById("dana-synth-box")) {
    const box = document.createElement("div");
    box.id = "dana-synth-box";
    box.className = "glass rounded-2xl p-4 space-y-3";
    box.innerHTML = `
      <div class="text-sm font-medium text-cyan-300">ساخت موزیک واقعی از متن (MP3 / WAV)</div>
      <input id="music-prompt" placeholder="مثال: آرام، پیانو، لوفای، ۶ ثانیه..." class="w-full bg-black/40 rounded-xl p-2.5 text-xs border border-white/10 outline-none" />
      <button id="dana-gen-music-btn" type="button" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-medium">ساخت ترک و خروجی MP3/WAV</button>
      <div id="dana-synth-out" class="space-y-2"></div>
    `;
    musicSec.appendChild(box);
    document.getElementById("dana-gen-music-btn").onclick = async () => {
      const prompt = (document.getElementById("music-prompt")?.value || "dana ai").trim();
      const out = document.getElementById("dana-synth-out");
      const sr = 44100;
      const dur = 6;
      const off = new OfflineAudioContext(2, sr * dur, sr);
      const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63];
      notes.forEach((freq, i) => {
        const osc = off.createOscillator();
        const gain = off.createGain();
        osc.type = prompt.includes("باس") ? "sawtooth" : "triangle";
        osc.frequency.value = freq;
        const t = i * 0.9;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.18, t + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
        osc.connect(gain);
        gain.connect(off.destination);
        osc.start(t);
        osc.stop(t + 0.9);
      });
      const rendered = await off.startRendering();
      const mp3Blob = encodeMp3IfAvailable(rendered);
      const blob = mp3Blob || encodeWavFromBuffer(rendered);
      const ext = mp3Blob ? "mp3" : "wav";
      const url = URL.createObjectURL(blob);
      if (out) {
        out.innerHTML = `<div class="p-2.5 rounded-xl bg-white/5 border border-white/10 space-y-2 text-xs"><div>${prompt} (${ext.toUpperCase()})</div><audio controls src="${url}" class="w-full"></audio><a href="${url}" download="dana-track.${ext}" class="inline-block px-3 py-1 rounded-lg bg-emerald-600/40 text-emerald-100">دانلود ${ext.toUpperCase()}</a></div>`;
      }
      window.showToast?.(mp3Blob ? "موزیک MP3 ساخته شد." : "مرورگر MP3 داخلی ندارد؛ خروجی WAV ساخته شد.");
    };
  }

  const obs = new MutationObserver(() => {
    upgradeAllImages();
    attachMultiAppExport();
  });
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    upgradeAllImages();
    attachMultiAppExport();
  }
})();

;(() => {
  if (window.__danaStep1MultiPreview) return;
  window.__danaStep1MultiPreview = true;

  const style = document.createElement("style");
  style.id = "dana-step1-style";
  style.textContent = `
    .dana-step1-bar{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;direction:rtl}
    .dana-step1-btn{padding:6px 12px;border-radius:10px;font-size:11px;font-weight:700;background:rgba(13,148,136,.22);color:#99f6e4;border:1px solid rgba(45,212,191,.45);cursor:pointer}
    .dana-step1-btn:hover{background:rgba(13,148,136,.35)}
  `;
  document.head?.appendChild(style);

  function extractFilesFromMessage(el) {
    const blocks = [...el.querySelectorAll("pre code")];
    if (blocks.length < 2) return null;
    const defaults = ["index.html", "css/style.css", "js/app.js"];
    return blocks.map((codeEl, idx) => {
      const headText = codeEl.closest(".dana-code-block")?.querySelector(".dana-code-head span")?.textContent || "";
      const matchName = headText.match(/(index\.html|style\.css|css\/style\.css|app\.js|js\/app\.js|[\w.-]+\.(?:html|css|js|json))/i);
      const name = matchName ? matchName[1] : (defaults[idx] || `file-${idx + 1}.txt`);
      return { name, content: codeEl.innerText || "" };
    });
  }

  function openLiveMultiPreview(files) {
    const modal = document.getElementById("preview-modal");
    const iframe = document.getElementById("preview-iframe");
    if (!modal || !iframe) return;

    const htmlFile = files.find((f) => f.name.endsWith(".html"))?.content || "<div id='app'></div>";
    const cssFile = files.find((f) => f.name.endsWith(".css"))?.content || "";
    const jsFile = files.find((f) => f.name.endsWith(".js"))?.content || "";

    let doc = htmlFile;
    if (cssFile) {
      doc = doc.includes("</head>")
        ? doc.replace("</head>", `<style>${cssFile}</style></head>`)
        : `<style>${cssFile}</style>` + doc;
    }
    if (jsFile) {
      doc = doc.includes("</body>")
        ? doc.replace("</body>", `<script>${jsFile}<\/script></body>`)
        : doc + `<script>${jsFile}<\/script>`;
    }

    iframe.srcdoc = doc;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    modal.style.display = "flex";
  }

  function scanMultiApps() {
    document.querySelectorAll('[data-role="assistant"]').forEach((el) => {
      if (el.dataset.danaStep1Done === "1") return;
      const files = extractFilesFromMessage(el);
      if (!files) return;
      el.dataset.danaStep1Done = "1";

      const bar = document.createElement("div");
      bar.className = "dana-step1-bar";

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "dana-step1-btn";
      previewBtn.textContent = "▶ پیش‌نمایش زنده";
      previewBtn.onclick = () => openLiveMultiPreview(files);
      bar.appendChild(previewBtn);

      if (window.JSZip) {
        const zipBtn = document.createElement("button");
        zipBtn.type = "button";
        zipBtn.className = "dana-step1-btn";
        zipBtn.textContent = `📦 دانلود ZIP (${files.length} فایل)`;
        zipBtn.onclick = async () => {
          const zip = new window.JSZip();
          files.forEach((f) => zip.file(f.name, f.content));
          const blob = await zip.generateAsync({ type: "blob" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "dana-multi-app.zip";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          window.showToast?.("فایل ZIP آماده شد.");
        };
        bar.appendChild(zipBtn);
      }

      el.prepend(bar);
    });
  }

  const obs = new MutationObserver(scanMultiApps);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    scanMultiApps();
  }
})();

;(() => {
  if (window.__danaStep2Watermark) return;
  window.__danaStep2Watermark = true;

  const style = document.createElement("style");
  style.id = "dana-step2-style";
  style.textContent = `
    .dana-wm-frame{position:relative!important;display:block!important;width:100%!important;border-radius:16px!important;overflow:hidden!important;background:#090d16!important}
    .dana-wm-frame img,.dana-wm-frame canvas{display:block!important;width:100%!important;height:auto!important}
    .dana-wm-tag{position:absolute!important;right:8px!important;bottom:8px!important;z-index:30!important;padding:4px 12px!important;border-radius:999px!important;font-size:11px!important;font-weight:800!important;pointer-events:none!important}
    .dana-wm-classic{background:rgba(2,6,23,.94)!important;color:#f8fafc!important;border:1px solid rgba(148,163,184,.55)!important}
    .dana-wm-neon{background:rgba(6,78,59,.92)!important;color:#6ee7b7!important;border:1px solid rgba(52,211,153,.85)!important;box-shadow:0 0 14px rgba(16,185,129,.45)!important}
    .dana-wm-minimal{background:rgba(15,23,42,.72)!important;color:rgba(255,255,255,.92)!important;border:1px solid rgba(255,255,255,.2)!important;backdrop-filter:blur(4px)!important}
    .dana-wm-controls{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;direction:rtl}
    .dana-wm-btn{padding:5px 10px;border-radius:9px;font-size:11px;font-weight:700;background:rgba(30,41,59,.9);color:#e2e8f0;border:1px solid rgba(148,163,184,.3);cursor:pointer}
    .dana-wm-btn.active{border-color:#38bdf8;color:#7dd3fc}
  `;
  document.head?.appendChild(style);

  function applyStyleClass(tag, mode) {
    if (!tag) return;
    tag.classList.remove("dana-wm-classic", "dana-wm-neon", "dana-wm-minimal");
    tag.classList.add("dana-wm-classic");
    if (mode === "neon") {
      tag.classList.remove("dana-wm-classic");
      tag.classList.add("dana-wm-neon");
    } else if (mode === "minimal") {
      tag.classList.remove("dana-wm-classic");
      tag.classList.add("dana-wm-minimal");
    }
  }

  function enhanceImageCard(img) {
    if (!img || img.dataset.danaStep2Done === "1") return;
    const src = img.currentSrc || img.src || "";
    if (!/pollinations\.ai/i.test(src)) return;
    img.dataset.danaStep2Done = "1";

    const parent = img.parentElement;
    if (!parent) return;

    const frame = document.createElement("div");
    frame.className = "dana-wm-frame";
    parent.insertBefore(frame, img);
    frame.appendChild(img);

    const tag = document.createElement("span");
    tag.className = "dana-wm-tag dana-wm-classic";
    tag.textContent = "Dana ai";
    frame.appendChild(tag);

    const controls = document.createElement("div");
    controls.className = "dana-wm-controls";
    const modes = [
      { id: "classic", label: "قاب کلاسیک" },
      { id: "neon", label: "قاب نئون" },
      { id: "minimal", label: "مینیمال" }
    ];
    const btns = [];
    modes.forEach((m, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dana-wm-btn" + (i === 0 ? " active" : "");
      b.textContent = m.label;
      b.onclick = () => {
        btns.forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        applyStyleClass(tag, m.id);
      };
      btns.push(b);
      controls.appendChild(b);
    });
    parent.appendChild(controls);
  }

  const scan = () => {
    document.querySelectorAll("img").forEach(enhanceImageCard);
  };

  const obs = new MutationObserver(scan);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    scan();
  }
})();

;(() => {
  if (window.__danaStep3Core) return;
  window.__danaStep3Core = true;

  // 1) حذف کادر سیاه واترمارک و تبدیل به متن حک‌شده خالص روی تصویر
  const style = document.createElement("style");
  style.id = "dana-step3-style";
  style.textContent = `
    .dana-wm-tag,
    .dana-wm-classic,
    .dana-wm-neon,
    .dana-wm-minimal,
    .dana-img-watermark,
    .dana-wm-badge {
      background: transparent !important;
      background-color: transparent !important;
      border: none !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      padding: 0 4px !important;
      border-radius: 0 !important;
      color: rgba(255, 255, 255, 0.92) !important;
      font-weight: 800 !important;
      letter-spacing: 0.6px !important;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.95), 0 0 10px rgba(0, 0, 0, 0.75) !important;
    }
    .dana-wm-btn.active[data-mode="neon"],
    .dana-wm-tag.dana-wm-neon {
      color: #a7f3d0 !important;
      text-shadow: 0 0 8px rgba(16, 185, 129, 0.95), 0 1px 2px rgba(0, 0, 0, 0.95) !important;
    }
    .dana-wm-btn.active[data-mode="minimal"],
    .dana-wm-tag.dana-wm-minimal {
      color: rgba(248, 250, 252, 0.78) !important;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85) !important;
    }

    /* 2) اتصال فاز نقطه‌چین سه‌رنگ به وضعیت واقعی درخواست */
    .dana-dots[data-dana-phase="build"] { animation-duration: 0.85s !important; filter: hue-rotate(15deg) saturate(1.25); }
    .dana-dots[data-dana-phase="expert"] { animation-duration: 2.2s !important; filter: hue-rotate(-20deg) brightness(1.08); }
    .dana-dots[data-dana-phase="image"] { gap: 11px !important; filter: saturate(1.4); }
    .dana-dots[data-dana-phase="fast"] { animation-duration: 1.25s !important; }
  `;
  document.head?.appendChild(style);

  // علامت‌گذاری دکمه‌های حالت واترمارک برای هماهنگی بدون باکس
  const tagWatermarkButtons = () => {
    document.querySelectorAll(".dana-wm-controls").forEach((ctrl) => {
      const btns = [...ctrl.querySelectorAll(".dana-wm-btn")];
      const modes = ["classic", "neon", "minimal"];
      btns.forEach((b, i) => {
        if (!b.dataset.mode) b.dataset.mode = modes[i] || "classic";
      });
    });
  };

  // 3) تضمین وجود هم‌زمان دکمه‌های «پیش‌نمایش زنده» و «دانلود ZIP»
  function extractBlocks(el) {
    const blocks = [...el.querySelectorAll("pre code")];
    if (blocks.length < 2) return null;
    const defaults = ["index.html", "css/style.css", "js/app.js"];
    return blocks.map((codeEl, idx) => {
      const headText = codeEl.closest(".dana-code-block")?.querySelector(".dana-code-head span")?.textContent || "";
      const match = headText.match(/(index\.html|style\.css|css\/style\.css|app\.js|js\/app\.js|[\w.-]+\.(?:html|css|js|json))/i);
      return { name: match ? match[1] : (defaults[idx] || `file-${idx + 1}.txt`), content: codeEl.innerText || "" };
    });
  }

  function openPreview(files) {
    const modal = document.getElementById("preview-modal");
    const iframe = document.getElementById("preview-iframe");
    if (!modal || !iframe) return;
    const html = files.find((f) => f.name.endsWith(".html"))?.content || "<div id='app'></div>";
    const css = files.find((f) => f.name.endsWith(".css"))?.content || "";
    const js = files.find((f) => f.name.endsWith(".js"))?.content || "";
    let doc = html;
    if (css) doc = doc.includes("</head>") ? doc.replace("</head>", `<style>${css}</style></head>`) : `<style>${css}</style>${doc}`;
    if (js) doc = doc.includes("</body>") ? doc.replace("</body>", `<script>${js}<\/script></body>`) : `${doc}<script>${js}<\/script>`;
    iframe.srcdoc = doc;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    modal.style.display = "flex";
  }

  function ensurePreviewAndZipButtons() {
    document.querySelectorAll('[data-role="assistant"]').forEach((el) => {
      const files = extractBlocks(el);
      if (!files) return;

      let bar = el.querySelector(".dana-step1-bar, .dana-step3-bar");
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "dana-step3-bar flex flex-wrap gap-1.5 my-2";
        el.prepend(bar);
      }

      if (!bar.querySelector('[data-dana-preview="1"]')) {
        const pBtn = document.createElement("button");
        pBtn.type = "button";
        pBtn.dataset.danaPreview = "1";
        pBtn.className = "dana-step1-btn";
        pBtn.textContent = "▶ پیش‌نمایش زنده";
        pBtn.onclick = () => openPreview(files);
        bar.prepend(pBtn);
      }

      if (window.JSZip && !bar.querySelector('[data-dana-zip="1"]') && !bar.textContent.includes("ZIP")) {
        const zBtn = document.createElement("button");
        zBtn.type = "button";
        zBtn.dataset.danaZip = "1";
        zBtn.className = "dana-step1-btn";
        zBtn.textContent = `📦 دانلود ZIP (${files.length} فایل)`;
        zBtn.onclick = async () => {
          const zip = new window.JSZip();
          files.forEach((f) => zip.file(f.name, f.content));
          const blob = await zip.generateAsync({ type: "blob" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "dana-multi-app.zip";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          window.showToast?.("فایل ZIP آماده شد.");
        };
        bar.appendChild(zBtn);
      }
    });
  }

  // همگام‌سازی فاز نقطه‌چین با حالت انتخاب‌شده کاربر
  const syncDotPhase = () => {
    const modeLabel = (document.getElementById("mode-label")?.textContent || "Fast").trim().toLowerCase();
    const activeTab = document.getElementById("tab-image") && !document.getElementById("tab-image").classList.contains("hidden");
    const phase = activeTab ? "image" : modeLabel.includes("build") ? "build" : modeLabel.includes("expert") ? "expert" : "fast";
    document.querySelectorAll(".dana-dots").forEach((d) => {
      d.dataset.danaPhase = phase;
    });
  };

  const runAll = () => {
    tagWatermarkButtons();
    ensurePreviewAndZipButtons();
    syncDotPhase();
  };

  const obs = new MutationObserver(runAll);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    runAll();
  }
  setInterval(syncDotPhase, 1000);
})();

;(() => {
  if (window.__danaStep4Ui) return;
  window.__danaStep4Ui = true;

  // 1) حذف کامل کادر سیاه واترمارک + استایل لایت‌باکس و دکمه قرمز حذف زیر پیام کاربر
  const style = document.createElement("style");
  style.id = "dana-step4-style";
  style.textContent = `
    .dana-wm-tag,
    .dana-wm-classic,
    .dana-wm-neon,
    .dana-wm-minimal,
    .dana-img-watermark,
    .dana-wm-badge,
    [class*="watermark"],
    [data-dana-wm] {
      background: none !important;
      background-color: transparent !important;
      background-image: none !important;
      border: none !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      padding: 0 3px !important;
      border-radius: 0 !important;
      color: rgba(255, 255, 255, 0.94) !important;
      font-weight: 800 !important;
      letter-spacing: 0.6px !important;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.98), 0 0 12px rgba(0, 0, 0, 0.85) !important;
    }

    /* نمایش کامل تصویر با یک کلیک */
    #dana-lightbox {
      position: fixed;
      inset: 0;
      z-index: 100005;
      display: none;
      align-items: center;
      justify-content: center;
      background: rgba(2, 6, 23, 0.92);
      backdrop-filter: blur(8px);
      padding: 16px;
    }
    #dana-lightbox.open { display: flex; }
    #dana-lightbox-inner {
      position: relative;
      max-width: 96vw;
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    #dana-lightbox-img {
      max-width: 100%;
      max-height: 82vh;
      border-radius: 16px;
      object-fit: contain;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.7);
    }
    #dana-lightbox-close {
      position: absolute;
      top: -12px;
      left: -12px;
      width: 36px;
      height: 36px;
      border-radius: 9999px;
      background: rgba(225, 29, 72, 0.95);
      color: #fff;
      border: 1px solid rgba(255, 255, 255, 0.35);
      font-size: 18px;
      font-weight: 700;
      cursor: pointer;
    }

    /* کادر قرمز حذف زیر پیام درخواست‌کننده */
    .dana-user-del-wrap {
      display: flex;
      justify-content: flex-end;
      margin-top: 8px;
    }
    .dana-user-del-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 700;
      color: #fecdd3;
      background: rgba(190, 18, 60, 0.22);
      border: 1.5px solid rgba(244, 63, 94, 0.85);
      cursor: pointer;
    }
    .dana-user-del-btn:hover {
      background: rgba(225, 29, 72, 0.38);
    }
  `;
  document.head?.appendChild(style);

  // ساخت مودال لایت‌باکس در صورت نبود
  function ensureLightbox() {
    if (document.getElementById("dana-lightbox")) return;
    const box = document.createElement("div");
    box.id = "dana-lightbox";
    box.innerHTML = `
      <div id="dana-lightbox-inner">
        <button id="dana-lightbox-close" type="button" aria-label="بستن">×</button>
        <img id="dana-lightbox-img" alt="نمایش کامل تصویر" />
        <a id="dana-lightbox-dl" download="dana-ai-image.png" target="_blank" rel="noopener" class="px-4 py-1.5 rounded-xl bg-emerald-600/30 border border-emerald-400/50 text-emerald-100 text-xs font-semibold">دانلود تصویر کامل</a>
      </div>
    `;
    const close = () => box.classList.remove("open");
    box.addEventListener("click", (e) => {
      if (e.target === box || e.target?.id === "dana-lightbox-close") close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
    document.body?.appendChild(box);
  }

  function openLightbox(src) {
    if (!src) return;
    ensureLightbox();
    const box = document.getElementById("dana-lightbox");
    const img = document.getElementById("dana-lightbox-img");
    const dl = document.getElementById("dana-lightbox-dl");
    if (!box || !img) return;
    img.src = src;
    if (dl) dl.href = src;
    box.classList.add("open");
  }

  // اتصال کلیک تمام‌صفحه به تصاویر تولیدشده
  function bindFullImageClick() {
    document.querySelectorAll("img").forEach((img) => {
      if (img.id === "dana-lightbox-img" || img.dataset.danaLbBound === "1") return;
      const src = img.currentSrc || img.src || "";
      if (!src || img.closest("#empty-hero")) return;
      img.dataset.danaLbBound = "1";
      img.style.cursor = "zoom-in";
      img.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openLightbox(img.currentSrc || img.src);
      });
    });
  }

  // افزودن کادر قرمز حذف زیر پیام درخواست‌کننده
  function attachUserDeleteBox() {
    document.querySelectorAll('[data-role="user"]').forEach((msgEl) => {
      if (msgEl.dataset.danaDelReady === "1") return;
      msgEl.dataset.danaDelReady = "1";

      const wrap = document.createElement("div");
      wrap.className = "dana-user-del-wrap";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dana-user-del-btn";
      btn.innerHTML = '<span>🗑</span><span>حذف</span>';
      btn.onclick = (e) => {
        e.stopPropagation();
        const next = msgEl.nextElementSibling;
        if (next && next.dataset?.role === "assistant") {
          next.remove();
        }
        msgEl.remove();
        window.showToast?.("پیام حذف شد.");
      };

      wrap.appendChild(btn);
      msgEl.appendChild(wrap);
    });
  }

  // پاک‌سازی مجدد پس‌زمینه‌های ناخواسته روی برچسب‌های Dana ai
  function cleanWatermarks() {
    document.querySelectorAll(".dana-wm-tag, .dana-img-watermark, .dana-wm-badge").forEach((el) => {
      el.style.background = "none";
      el.style.backgroundColor = "transparent";
      el.style.border = "none";
      el.style.boxShadow = "none";
    });
  }

  const run = () => {
    ensureLightbox();
    bindFullImageClick();
    attachUserDeleteBox();
    cleanWatermarks();
  };

  const obs = new MutationObserver(run);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    run();
  }
})();

;(() => {
  if (window.__danaStep4FixAndMusic) return;
  window.__danaStep4FixAndMusic = true;

  // 1) حذف قطعی هر کادر/پس‌زمینه روی متن واترمارک Dana ai
  const fixStyle = document.createElement("style");
  fixStyle.id = "dana-wm-unbox-final";
  fixStyle.textContent = `
    .dana-wm-frame span,
    .dana-wm-box span,
    .dana-img-wrap span,
    [class*="watermark"],
    [class*="wm-"] {
      background: none !important;
      background-color: transparent !important;
      background-image: none !important;
      border: 0 !important;
      border-color: transparent !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      padding: 0 !important;
      color: rgba(255, 255, 255, 0.96) !important;
      text-shadow: 0 1px 3px rgba(0,0,0,0.98), 0 0 10px rgba(0,0,0,0.9) !important;
    }
    .dana-user-del-row {
      display: flex !important;
      justify-content: flex-end !important;
      margin-top: 8px !important;
    }
    .dana-user-del-btn {
      display: inline-flex !important;
      align-items: center !important;
      gap: 6px !important;
      padding: 5px 12px !important;
      border-radius: 10px !important;
      font-size: 11px !important;
      font-weight: 700 !important;
      color: #fecdd3 !important;
      background: rgba(190, 18, 60, 0.25) !important;
      border: 1.5px solid #f43f5e !important;
      cursor: pointer !important;
    }
    .dana-preset-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 8px 0;
    }
    .dana-preset-btn {
      padding: 6px 12px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 700;
      background: rgba(56, 189, 248, 0.16);
      color: #e0f2fe;
      border: 1px solid rgba(56, 189, 248, 0.45);
      cursor: pointer;
    }
  `;
  document.head?.appendChild(fixStyle);

  // 2) اطمینان از وجود دکمه قرمز حذف زیر هر پیام کاربر (حتی اگر data-role ست نشده باشد)
  function ensureUserDeleteButtons() {
    const bubbles = document.querySelectorAll('[data-role="user"], .dana-user-bubble');
    bubbles.forEach((el) => {
      if (el.querySelector(".dana-user-del-row")) return;
      const row = document.createElement("div");
      row.className = "dana-user-del-row";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dana-user-del-btn";
      btn.textContent = "🗑 حذف";
      btn.onclick = (e) => {
        e.stopPropagation();
        const next = el.nextElementSibling;
        if (next && !next.matches('[data-role="user"], .dana-user-bubble')) {
          next.remove();
        }
        el.remove();
        window.showToast?.("پیام حذف شد.");
      };
      row.appendChild(btn);
      el.appendChild(row);
    });
  }

  // 3) قدم ۴: Presetهای آماده استودیو موزیک (Lo-Fi, Ambient, Synth Bass)
  function initMusicPresets() {
    const tabMusic = document.getElementById("tab-music");
    if (!tabMusic || document.getElementById("dana-music-presets")) return;

    const presets = [
      { label: "🎹 Lo-Fi", prompt: "آرام، پیانو لوفای، گرم، ۶ ثانیه", rate: "0.92", bass: "6" },
      { label: "🌌 Ambient", prompt: "فضایی، آمبینت، پد نرم، ۶ ثانیه", rate: "0.85", bass: "3" },
      { label: "🔊 Synth Bass", prompt: "باس سینث، ریتمیک، مدرن، ۶ ثانیه", rate: "1.05", bass: "10" }
    ];

    const wrap = document.createElement("div");
    wrap.id = "dana-music-presets";
    wrap.className = "dana-preset-row";

    presets.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dana-preset-btn";
      btn.textContent = p.label;
      btn.onclick = () => {
        const promptInp = document.getElementById("music-prompt");
        const rateInp = document.getElementById("remix-rate");
        const bassInp = document.getElementById("remix-bass");
        if (promptInp) promptInp.value = p.prompt;
        if (rateInp) {
          rateInp.value = p.rate;
          window.lblRate?.();
        }
        if (bassInp) {
          bassInp.value = p.bass;
          window.lblBass?.();
        }
        document.getElementById("dana-gen-music-btn")?.click();
        window.showToast?.("پریست " + p.label + " اعمال شد.");
      };
      wrap.appendChild(btn);
    });

    tabMusic.prepend(wrap);
  }

  const run = () => {
    ensureUserDeleteButtons();
    initMusicPresets();
  };

  const obs = new MutationObserver(run);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    run();
  }
})();
