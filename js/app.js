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
  let isRecordingVoice = false;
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

      /* رفع شفافیت، z-index و ناخوانایی منوی انتخاب مدل (#mode-sheet) */
      #mode-sheet {
        background: rgba(2, 6, 23, 0.86) !important;
        backdrop-filter: blur(10px) !important;
        -webkit-backdrop-filter: blur(10px) !important;
        z-index: 99998 !important;
      }
      #mode-sheet > div {
        background: #0f172a !important;
        border: 1px solid rgba(148, 163, 184, 0.32) !important;
        box-shadow: 0 -12px 42px rgba(0, 0, 0, 0.82) !important;
      }
      #mode-sheet button {
        background: rgba(30, 41, 59, 0.94) !important;
        color: #f8fafc !important;
        border: 1px solid rgba(148, 163, 184, 0.24) !important;
      }

      /* جلوگیری قطعی از اسکرول افقی، نصف شدن صفحه و بیرون زدن لینک‌های طولانی */
      html, body {
        max-width: 100% !important;
        overflow-x: hidden !important;
      }
      #messages-container,
      [data-role="user"],
      [data-role="assistant"],
      .assistant-message,
      .ai-message,
      .dana-md {
        max-width: 100% !important;
        overflow-wrap: anywhere !important;
        word-break: break-word !important;
        box-sizing: border-box !important;
      }

      /* بالا بردن دکمه + تا روی کادر نوشتن پیام نیفتد */
      #danaPlusFab {
        bottom: 118px !important;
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

      /* استایل رندر زیبای Markdown */
      .dana-md { line-height: 1.8; word-break: break-word; }
      .dana-md h1, .dana-md h2, .dana-md h3 {
        font-weight: 700;
        color: #e0f2fe;
        margin: 10px 0 6px;
      }
      .dana-md h1 { font-size: 1.15rem; }
      .dana-md h2 { font-size: 1.05rem; }
      .dana-md h3 { font-size: 0.98rem; }
      .dana-md strong { color: #f8fafc; font-weight: 700; }
      .dana-md em { color: #cbd5e1; font-style: italic; }
      .dana-md ul { padding-right: 18px; margin: 6px 0; list-style: disc; }
      .dana-md li { margin-bottom: 4px; }
      .dana-md code {
        background: rgba(15, 23, 42, 0.9);
        color: #67e8f9;
        padding: 1px 6px;
        border-radius: 6px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.82rem;
        direction: ltr;
        unicode-bidi: embed;
      }
      .dana-code-block {
        background: #020617;
        border: 1px solid rgba(56, 189, 248, 0.25);
        border-radius: 12px;
        margin: 10px 0;
        overflow: hidden;
        direction: ltr;
        text-align: left;
      }
      .dana-code-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 10px;
        background: rgba(15, 23, 42, 0.95);
        border-bottom: 1px solid rgba(148, 163, 184, 0.16);
        font-size: 11px;
        color: #94a3b8;
      }
      .dana-code-copy {
        background: rgba(56, 189, 248, 0.18);
        color: #e0f2fe;
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 6px;
        padding: 2px 8px;
        font-size: 10px;
        cursor: pointer;
      }
      .dana-code-block pre {
        margin: 0;
        padding: 10px 12px;
        overflow-x: auto;
        font-size: 12px;
        color: #e2e8f0;
      }

      /* کارت‌های پیشنهاد آماده در صفحه شروع چت */
      #dana-starter-chips {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin: 14px auto 0;
        max-width: 460px;
        width: 100%;
      }
      .dana-chip-card {
        background: rgba(15, 23, 42, 0.78);
        border: 1px solid rgba(148, 163, 184, 0.24);
        border-radius: 14px;
        padding: 10px 12px;
        color: #e2e8f0;
        font-size: 12px;
        text-align: right;
        cursor: pointer;
        transition: transform 0.15s ease, border-color 0.15s ease;
      }
      .dana-chip-card:hover {
        border-color: rgba(56, 189, 248, 0.55);
        transform: translateY(-1px);
      }

      /* دکمه تلاش مجدد هنگام خطا یا تایم‌اوت */
      .dana-retry-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        margin-top: 8px;
        padding: 5px 12px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 600;
        background: rgba(244, 63, 94, 0.18);
        color: #fecdd3;
        border: 1px solid rgba(251, 113, 133, 0.4);
        cursor: pointer;
      }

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

  // تبدیل امن متن Markdown به HTML زیبا برای پاسخ‌های هوش مصنوعی
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderMarkdown(rawText) {
    let text = String(rawText || "");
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

  // ساخت ۴ کارت پیشنهاد آماده در صفحه شروع چت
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

  // نمایش دکمه تلاش مجدد روی پیام خطا یا تایم‌اوت
  function attachRetryButton(botEl, rawPrompt, message) {
    if (!botEl) return;
    botEl.dataset.danaActionsAttached = "";
    botEl.innerHTML = "";
    const msg = document.createElement("div");
    msg.textContent = message;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "dana-retry-btn";
    retry.textContent = "🔄 تلاش مجدد";
    retry.onclick = () => {
      const inp = $("chat-input");
      if (inp && typeof window.sendMessage === "function") {
        inp.value = rawPrompt;
        botEl.remove();
        window.sendMessage();
      }
    };
    botEl.append(msg, retry);
    botEl.dataset.rawText = message;
    window.DanaAttachMessageActions?.(botEl);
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
    } else if (role === "assistant") {
      d.innerHTML = renderMarkdown(text);
      if (attachActions && typeof window.DanaAttachMessageActions === "function") {
        window.DanaAttachMessageActions(d);
      }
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

  // ترجمه خودکار پرامپت فارسی به انگلیسی برای ساخت تصویر دقیق‌تر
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
      const out = (await res.text() || "").trim().replace(/^["']|["']$/g, "");
      return out.length > 2 ? out : text;
    } catch {
      return text;
    }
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
      if (sec) sec.classList.toggle("hidden", t !== tab);
    });
  };

  function setVoiceButtonState(recording) {
    isRecordingVoice = Boolean(recording);
    const btn = document.querySelector('button[onclick*="toggleVoiceInput"]');
    if (!btn) return;
    btn.classList.toggle("ring-2", isRecordingVoice);
    btn.classList.toggle("ring-rose-400", isRecordingVoice);
    btn.classList.toggle("text-rose-300", isRecordingVoice);
    btn.setAttribute("title", isRecordingVoice ? "توقف ضبط صدا" : "تایپ صوتی");
  }

  async function ensureMicrophonePermission() {
    if (!window.isSecureContext) {
      showToast("میکروفون فقط در اتصال امن HTTPS کار می‌کند.");
      return false;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      return true;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      stream.getTracks().forEach((track) => {
        try { track.stop(); } catch {}
      });
      return true;
    } catch (err) {
      const code = err?.name || "";
      if (code === "NotAllowedError" || code === "PermissionDeniedError") {
        showToast("دسترسی میکروفون رد شد. از تنظیمات مرورگر یا برنامه اجازه دهید.");
      } else if (code === "NotFoundError") {
        showToast("میکروفونی روی دستگاه پیدا نشد.");
      } else {
        showToast("خطا در دسترسی به میکروفون: " + (err?.message || code || "نامشخص"));
      }
      return false;
    }
  }

  window.toggleVoiceInput = async () => {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      showToast("تشخیص صدا در این محیط پشتیبانی نمی‌شود؛ در کروم یا وب‌ویو به‌روز امتحان کنید.");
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
        let finalTranscript = "";
        let interimTranscript = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          const text = item?.[0]?.transcript || "";
          if (item?.isFinal) finalTranscript += text;
          else interimTranscript += text;
        }
        const combined = (finalTranscript || interimTranscript).trim();
        if (inp && combined) {
          inp.value = baseValue ? `${baseValue} ${combined}` : combined;
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || "unknown";
        setVoiceButtonState(false);
        recognition = null;
        if (code === "aborted") {
          return;
        }
        if (code === "not-allowed" || code === "service-not-allowed") {
          showToast("اجازه میکروفون داده نشد. مجوز سایت/اپ را فعال کنید.");
        } else if (code === "audio-capture") {
          showToast("خطای سخت‌افزاری در ضبط صدا.");
        } else if (code === "network") {
          showToast("خطای شبکه در تشخیص گفتار (VPN یا اینترنت را بررسی کنید).");
        } else if (code === "no-speech") {
          showToast("صدایی شنیده نشد؛ دوباره تلاش کنید.");
        } else {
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
  };

  window.stopGeneration = () => abortController?.abort();
  window.closePreviewModal = () => { const m = $("preview-modal"); if (m) { m.classList.add("hidden"); m.style.display = "none"; } };

  window.generateImage = async () => {
    const promptEl = $("image-prompt") || $("chat-input");
    const ratioEl = $("image-ratio");
    const outEl = $("image-result") || $("tab-image");
    const rawPrompt = (promptEl?.value || "").trim();
    if (!rawPrompt) { showToast("ابتدا توضیح تصویر را بنویس."); return; }
    const ratio = ratioEl?.value || "16:9";
    const [w, h] = ratio === "1:1" ? [1024, 1024] : ratio === "9:16" ? [768, 1344] : [1280, 720];
    let box = $("image-preview-box");
    if (!box && outEl) {
      box = document.createElement("div");
      box.id = "image-preview-box";
      box.className = "mt-4 space-y-2";
      outEl.appendChild(box);
    }
    if (box) {
      box.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div>';
    }
    const prompt = await translatePromptToEnglish(rawPrompt);
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true`;
    if (box) {
      const img = new Image();
      img.src = url;
      img.alt = rawPrompt;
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
      const enPrompt = await translatePromptToEnglish(imagePrompt);
      const seed = Math.floor(Math.random() * 999999);
      const finalImgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(enPrompt)}?width=1024&height=1024&seed=${seed}&nologo=true`;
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
        attachRetryButton(botEl, raw, `خطای سرور (${res.status}): ${txt.slice(0, 200)}`);
        return;
      }

      if (botEl) {
        botEl.dataset.danaActionsAttached = "";
        botEl.innerHTML = renderMarkdown(txt || "پاسخ خالی بود.");
        botEl.dataset.rawText = txt || "پاسخ خالی بود.";
        window.DanaAttachMessageActions?.(botEl);
      }
      state.history.push({ role: "assistant", text: txt });
      saveHistory();
    } catch (err) {
      const errMsg = err?.name === "AbortError"
        ? "زمان پاسخ‌گویی تمام شد (تایم‌اوت). دوباره تلاش کنید."
        : "خطای شبکه (CORS/Worker/VPN): " + (err?.message || "Failed to fetch");
      attachRetryButton(botEl, raw, errMsg);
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
    initStarterChips();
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
(function danaPatchHeaderTypingAndLive() {
  const STYLE_ID = 'dana-ui-hotfix-v3';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      header, .app-header, #top-bar, [data-header] {
        position: relative;
        z-index: 9999 !important;
        pointer-events: auto !important;
      }
      header *, .app-header *, #top-bar * {
        pointer-events: auto !important;
      }
      #dana-typing-dots {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 10px 14px;
        margin: 8px 0;
        border-radius: 14px;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.25);
      }
      #dana-typing-dots span {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #38bdf8;
        animation: danaDotPulse 1.2s infinite ease-in-out;
      }
      #dana-typing-dots span:nth-child(2) { animation-delay: 0.2s; }
      #dana-typing-dots span:nth-child(3) { animation-delay: 0.4s; }
      @keyframes danaDotPulse {
        0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
        40% { transform: scale(1.15); opacity: 1; }
      }
      #danaLiveBtn {
        width: 40px;
        height: 40px;
        border-radius: 999px;
        border: none;
        background: linear-gradient(135deg, #2563eb, #06b6d4);
        color: #fff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        box-shadow: 0 6px 18px rgba(37, 99, 235, 0.35);
      }
      #danaLiveBtn.is-live {
        outline: 2px solid #38bdf8;
        animation: danaDotPulse 1.4s infinite;
      }
    `;
    document.head.appendChild(style);
  }

  // تضمین باز شدن منو/ادمین حتی اگر listener قبلی از دست رفته باشد
  document.addEventListener('click', (e) => {
    const target = e.target.closest('button, a, [role="button"]');
    if (!target) return;
    const label = (target.textContent || '').trim();
    if (/admin|ادمین/i.test(label) && typeof window.openAdmin === 'function') {
      window.openAdmin();
    }
  }, true);

  // کنترل نقطه‌چین زیر پیام هنگام انتظار برای پاسخ
  const container =
    document.getElementById('messages-container') ||
    document.querySelector('[data-messages]') ||
    document.querySelector('main');

  function showTypingDots() {
    if (!container || document.getElementById('dana-typing-dots')) return;
    const el = document.createElement('div');
    el.id = 'dana-typing-dots';
    el.setAttribute('aria-label', 'در حال پاسخگویی');
    el.innerHTML = '<span></span><span></span><span></span>';
    container.appendChild(el);
    container.scrollTop = container.scrollHeight;
  }

  function hideTypingDots() {
    document.getElementById('dana-typing-dots')?.remove();
  }

  window.danaTyping = { show: showTypingDots, hide: hideTypingDots };

  if (container && !container._danaTypingObserved) {
    container._danaTypingObserved = true;
    const obs = new MutationObserver(() => {
      const last = container.lastElementChild;
      if (last && last.id !== 'dana-typing-dots' && last.dataset?.role === 'assistant') {
        hideTypingDots();
      }
    });
    obs.observe(container, { childList: true });
  }

  // افزودن دکمه آبی Live کنار کادر ورودی
  const input =
    document.querySelector('textarea') ||
    document.querySelector('input[type="text"]');
  const bar = input?.closest('form') || input?.parentElement;
  if (bar && !document.getElementById('danaLiveBtn')) {
    const liveBtn = document.createElement('button');
    liveBtn.id = 'danaLiveBtn';
    liveBtn.type = 'button';
    liveBtn.title = 'گفت‌وگوی زنده / خواندن پاسخ';
    liveBtn.innerHTML = '◉';
    let liveActive = false;

    liveBtn.addEventListener('click', () => {
      liveActive = !liveActive;
      liveBtn.classList.toggle('is-live', liveActive);
      if (liveActive) {
        const lastReply = [...document.querySelectorAll('[data-role="assistant"], .dana-md')].pop();
        const text = (lastReply?.innerText || '').trim();
        if (text && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text.slice(0, 500));
          utter.lang = 'fa-IR';
          utter.onend = () => {
            liveActive = false;
            liveBtn.classList.remove('is-live');
          };
          window.speechSynthesis.speak(utter);
        } else if (typeof window.toggleVoiceInput === 'function') {
          window.toggleVoiceInput();
        }
      } else if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    });

    bar.appendChild(liveBtn);
  }
})();
(function danaTypingStateMachine() {
  const STYLE_ID = 'dana-typing-states-v1';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #dana-typing-box {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        margin: 8px 0;
        border-radius: 16px;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.25);
        color: #e2e8f0;
        font-size: 13px;
        max-width: 92%;
      }
      #dana-typing-box .dana-dots {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      #dana-typing-box .dana-dots i {
        display: block;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #38bdf8;
        animation: danaWave 1.2s infinite ease-in-out;
      }
      #dana-typing-box .dana-dots i:nth-child(2) { animation-delay: 0.18s; }
      #dana-typing-box .dana-dots i:nth-child(3) { animation-delay: 0.36s; }

      #dana-typing-box[data-state="translating"] .dana-dots i,
      #dana-typing-box[data-state="searching"] .dana-dots i { background: #a78bfa; }
      #dana-typing-box[data-state="streaming"] { padding: 6px 10px; opacity: 0.88; }
      #dana-typing-box[data-state="streaming"] .dana-dots i { width: 5px; height: 5px; background: #34d399; }
      #dana-typing-box[data-state="slow"] { border-color: rgba(251, 191, 36, 0.5); }
      #dana-typing-box[data-state="slow"] .dana-dots i { background: #fbbf24; animation-duration: 1.9s; }
      #dana-typing-box[data-state="error"] { border-color: rgba(248, 113, 113, 0.6); }
      #dana-typing-box[data-state="error"] .dana-dots i { animation: none; background: #f87171; }

      #dana-typing-retry {
        border: none;
        border-radius: 10px;
        padding: 4px 10px;
        background: #2563eb;
        color: #fff;
        font-size: 12px;
        cursor: pointer;
      }

      @keyframes danaWave {
        0%, 80%, 100% { transform: translateY(0) scale(0.75); opacity: 0.45; }
        40% { transform: translateY(-4px) scale(1.15); opacity: 1; }
      }
    `;
    document.head.appendChild(style);
  }

  const LABELS = {
    connecting: 'در حال اتصال…',
    thinking: 'در حال تفکر…',
    translating: 'در حال ترجمه پرامپت…',
    searching: 'در حال بررسی…',
    streaming: 'در حال نوشتن…',
    slow: 'کمی بیشتر از حد معمول طول کشید…',
    error: 'پاسخ ناموفق بود'
  };

  let slowTimer = null;
  let onRetryCallback = null;

  function getContainer() {
    return (
      document.getElementById('messages-container') ||
      document.querySelector('[data-messages]') ||
      document.querySelector('main')
    );
  }

  function ensureBox() {
    const container = getContainer();
    if (!container) return null;
    let box = document.getElementById('dana-typing-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'dana-typing-box';
      box.innerHTML = `
        <span class="dana-dots"><i></i><i></i><i></i></span>
        <span class="dana-label"></span>
        <button id="dana-typing-retry" type="button" style="display:none;">تلاش مجدد</button>
      `;
      box.querySelector('#dana-typing-retry').addEventListener('click', () => {
        if (typeof onRetryCallback === 'function') onRetryCallback();
      });
      container.appendChild(box);
    }
    if (container.lastElementChild !== box) {
      container.appendChild(box);
    }
    container.scrollTop = container.scrollHeight;
    return box;
  }

  function clearTimers() {
    if (slowTimer) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
  }

  function setState(state, opts = {}) {
    if (state === 'done' || state === 'hide') {
      hide();
      return;
    }
    const box = ensureBox();
    if (!box) return;

    clearTimers();
    box.dataset.state = state;

    const labelEl = box.querySelector('.dana-label');
    const retryBtn = box.querySelector('#dana-typing-retry');
    labelEl.textContent = opts.label || LABELS[state] || LABELS.thinking;

    if (typeof opts.onRetry === 'function') {
      onRetryCallback = opts.onRetry;
    }
    const showRetry = state === 'error' && typeof onRetryCallback === 'function';
    retryBtn.style.display = showRetry ? 'inline-block' : 'none';

    if (state === 'connecting' || state === 'thinking' || state === 'searching' || state === 'translating') {
      slowTimer = setTimeout(() => {
        if (document.getElementById('dana-typing-box')) {
          setState('slow', { label: opts.slowLabel || LABELS.slow });
        }
      }, opts.slowAfterMs || 8000);
    }
  }

  function hide() {
    clearTimers();
    document.getElementById('dana-typing-box')?.remove();
  }

  window.danaTyping = {
    show: (opts) => setState('thinking', opts),
    setState,
    hide
  };
})();
