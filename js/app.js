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
  let lightboxKeyBound = false;
  let isDeduping = false;

  const $ = (id) => document.getElementById(id);

  function getLS(key) {
    try { return localStorage.getItem(key) || ""; } catch { return ""; }
  }

  function setLS(key, value) {
    try { localStorage.setItem(key, String(value ?? "")); } catch {}
  }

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

  // ---------- Pure non-recursive helpers ----------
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

  function showToast(msg) {
    try {
      const old = document.querySelector(".dana-toast");
      if (old) old.remove();
      const el = document.createElement("div");
      el.className = "dana-toast";
      el.textContent = String(msg ?? "");
      if (document.body) {
        document.body.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch {} }, 2200);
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

  // ---------- Styles ----------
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

      /* Unified Image Card */
      .dana-img-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
        max-width: 520px;
      }
      .dana-img-frame {
        position: relative;
        width: 100%;
        max-height: 440px;
        border-radius: 14px;
        overflow: hidden;
        background: #0f172a;
        border: 1px solid rgba(255, 255, 255, 0.12);
      }
      .dana-img-frame img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
        cursor: zoom-in;
        transition: transform 0.2s ease;
      }
      .dana-img-frame img:hover {
        transform: scale(1.015);
      }
      .dana-img-loader {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        background: rgba(15, 23, 42, 0.78);
        color: #bae6fd;
        font-size: 11px;
        pointer-events: none;
      }
      /* Text-only watermark strictly inside the image card frame — no black box */
      .dana-img-watermark {
        position: absolute;
        right: 10px;
        bottom: 8px;
        background: none !important;
        border: none !important;
        padding: 0 !important;
        box-shadow: none !important;
        backdrop-filter: none !important;
        color: rgba(255, 255, 255, 0.78);
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.4px;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.72), 0 0 2px rgba(0, 0, 0, 0.55);
        pointer-events: none;
        user-select: none;
        z-index: 2;
      }
      .dana-img-footer {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .dana-img-dl {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        padding: 5px 12px;
        border-radius: 9999px;
        background: rgba(16, 185, 129, 0.16);
        border: 1px solid rgba(52, 211, 153, 0.4);
        color: #a7f3d0;
        text-decoration: none;
        cursor: pointer;
      }

      /* Fullscreen Lightbox */
      #dana-lightbox {
        position: fixed;
        inset: 0;
        z-index: 100020;
        display: none;
        align-items: center;
        justify-content: center;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        background: rgba(2, 6, 23, 0.94);
        backdrop-filter: blur(8px);
      }
      #dana-lightbox.hidden { display: none !important; }
      #dana-lightbox img {
        max-width: 96vw;
        max-height: 82vh;
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 12px;
        box-shadow: 0 18px 50px rgba(0, 0, 0, 0.65);
      }
      .dana-lb-close {
        position: fixed;
        top: 14px;
        left: 14px;
        width: 38px;
        height: 38px;
        border-radius: 9999px;
        background: rgba(255, 255, 255, 0.12);
        border: 1px solid rgba(255, 255, 255, 0.25);
        color: #f8fafc;
        font-size: 20px;
        line-height: 1;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .dana-lb-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        max-width: 92vw;
        flex-wrap: wrap;
        justify-content: center;
      }
      .dana-lb-caption {
        font-size: 12px;
        color: rgba(241, 245, 249, 0.85);
        max-width: 65vw;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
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
      .dana-toast { position: fixed; bottom: 88px; left: 50%; transform: translateX(-50%); background: rgba(15, 23, 42, 0.96); color: #f8fafc; border: 1px solid rgba(56, 189, 248, 0.45); padding: 8px 16px; border-radius: 9999px; font-size: 12px; z-index: 100030; box-shadow: 0 10px 25px rgba(0,0,0,0.45); }
    `;
    document.head.appendChild(st);
  }

  // ---------- Modular Lightbox ----------
  function ensureLightbox() {
    let lb = $("dana-lightbox");
    if (lb) return lb;
    lb = document.createElement("div");
    lb.id = "dana-lightbox";
    lb.className = "hidden";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "dana-lb-close";
    closeBtn.setAttribute("aria-label", "بستن");
    closeBtn.textContent = "×";
    closeBtn.onclick = closeLightbox;

    const img = document.createElement("img");
    img.id = "dana-lb-img";
    img.alt = "";

    const bar = document.createElement("div");
    bar.className = "dana-lb-bar";

    const cap = document.createElement("span");
    cap.id = "dana-lb-caption";
    cap.className = "dana-lb-caption";

    const dl = document.createElement("a");
    dl.id = "dana-lb-dl";
    dl.className = "dana-img-dl";
    dl.download = "dana-image.png";
    dl.target = "_blank";
    dl.rel = "noopener";
    dl.textContent = "دانلود تصویر";

    bar.append(cap, dl);
    lb.append(closeBtn, img, bar);
    lb.onclick = (e) => {
      if (e.target === lb) closeLightbox();
    };
    document.body.appendChild(lb);

    if (!lightboxKeyBound) {
      lightboxKeyBound = true;
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeLightbox();
      });
    }
    return lb;
  }

  function openLightbox(src, caption = "") {
    if (!src) return;
    const lb = ensureLightbox();
    const img = $("dana-lb-img");
    const cap = $("dana-lb-caption");
    const dl = $("dana-lb-dl");
    if (img) {
      img.src = src;
      img.alt = String(caption || "Dana ai");
    }
    if (cap) cap.textContent = String(caption || "");
    if (dl) dl.href = src;
    toggleEl(lb, true, "flex");
  }

  function closeLightbox() {
    toggleEl("dana-lightbox", false, "none");
  }

  // ---------- Clean Canvas Watermark (transparent text-only fallback) ----------
  function bakeCanvasWatermark(imgEl, label = "Dana ai") {
    return new Promise((resolve) => {
      try {
        const w = imgEl.naturalWidth;
        const h = imgEl.naturalHeight;
        if (!w || !h) return resolve(null);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(imgEl, 0, 0, w, h);

        const fontSize = Math.max(16, Math.round(Math.min(w, h) * 0.032));
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.35));
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 1;
        ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
        ctx.fillText(label, w - Math.round(fontSize * 0.8), h - Math.round(fontSize * 0.65));

        const dataUrl = canvas.toDataURL("image/png");
        resolve(dataUrl && dataUrl.startsWith("data:image/png") ? dataUrl : null);
      } catch {
        resolve(null);
      }
    });
  }

  // ---------- Unified Image Card (shared by Chat & Image Studio) ----------
  function ratioToCss(ratio) {
    if (ratio === "1:1") return "1 / 1";
    if (ratio === "9:16") return "9 / 16";
    if (ratio === "16:9") return "16 / 9";
    return "4 / 3";
  }

  function createImageCard(url, promptText = "", ratio = "1:1") {
    const card = document.createElement("div");
    card.className = "dana-img-card";

    const frame = document.createElement("div");
    frame.className = "dana-img-frame";
    frame.style.aspectRatio = ratioToCss(ratio);

    const loader = document.createElement("div");
    loader.className = "dana-img-loader";
    loader.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div><div>در حال ساخت تصویر...</div>';

    const img = new Image();
    img.setAttribute("crossorigin", "anonymous");
    img.loading = "eager";
    img.alt = String(promptText || "Dana ai");

    // Text-only watermark strictly inside .dana-img-frame (removed if Canvas bakes it)
    const wm = document.createElement("span");
    wm.className = "dana-img-watermark";
    wm.textContent = "Dana ai";

    const footer = document.createElement("div");
    footer.className = "dana-img-footer";

    const dl = document.createElement("a");
    dl.className = "dana-img-dl";
    dl.href = url;
    dl.download = "dana-image.png";
    dl.target = "_blank";
    dl.rel = "noopener";
    dl.textContent = "دانلود تصویر";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "dana-img-dl";
    openBtn.textContent = "نمایش کامل";

    let activeSrc = url;
    const handleOpen = () => openLightbox(activeSrc, promptText);
    img.onclick = handleOpen;
    openBtn.onclick = handleOpen;

    img.onload = async () => {
      loader.remove();
      if (img.hasAttribute("crossorigin")) {
        const watermarkedDataUrl = await bakeCanvasWatermark(img, "Dana ai");
        if (watermarkedDataUrl) {
          activeSrc = watermarkedDataUrl;
          dl.href = watermarkedDataUrl;
          wm.remove();
          img.onload = null;
          img.src = watermarkedDataUrl;
        }
      }
    };

    img.onerror = () => {
      // Retry once without crossorigin if remote server blocks CORS headers
      if (img.hasAttribute("crossorigin")) {
        img.removeAttribute("crossorigin");
        img.src = url;
        return;
      }
      loader.remove();
      wm.remove();
      const err = document.createElement("div");
      err.className = "p-3 text-xs text-rose-200 flex flex-col gap-1.5 items-center justify-center h-full";
      err.textContent = "بارگذاری تصویر ناموفق بود.";
      const retryLink = document.createElement("a");
      retryLink.href = url;
      retryLink.target = "_blank";
      retryLink.rel = "noopener";
      retryLink.className = "underline text-cyan-300";
      retryLink.textContent = "باز کردن لینک مستقیم";
      err.appendChild(retryLink);
      frame.appendChild(err);
    };

    frame.append(img, wm, loader);
    footer.append(openBtn, dl);
    card.append(frame, footer);
    img.src = url;
    return card;
  }

  // ---------- Idempotent Message Action Attachment (no duplicate delete buttons) ----------
  function dedupeMessageActions(msgEl) {
    if (!msgEl || isDeduping) return;
    isDeduping = true;
    try {
      const bars = msgEl.querySelectorAll(".dana-msg-actions, .msg-actions, [data-dana-action-bar]");
      for (let i = 1; i < bars.length; i += 1) {
        bars[i].remove();
      }

      const body = msgEl.querySelector(":scope > .dana-msg-body");
      let deleteCount = 0;
      const seenLabels = new Set();

      msgEl.querySelectorAll("button").forEach((btn) => {
        if (btn.closest(".dana-img-card") || btn.closest(".dana-code-block") || btn.classList.contains("dana-retry-btn")) {
          return;
        }
        const key = (
          btn.dataset.action ||
          btn.getAttribute("aria-label") ||
          btn.getAttribute("title") ||
          btn.textContent ||
          ""
        ).trim().toLowerCase();
        if (!key) return;

        const isDelete =
          key === "حذف" ||
          key === "delete" ||
          key.includes("حذف پیام") ||
          btn.classList.contains("dana-btn-delete");

        if (isDelete) {
          deleteCount += 1;
          if (deleteCount > 1) btn.remove();
          return;
        }

        if (btn.parentElement && btn.parentElement !== body) {
          const sig = btn.parentElement.className + "::" + key;
          if (seenLabels.has(sig)) btn.remove();
          else seenLabels.add(sig);
        }
      });
    } finally {
      isDeduping = false;
    }
  }

  function attachMessageActionsOnce(msgEl) {
    if (!msgEl) return;
    if (msgEl.dataset.danaActionsAttached === "1") {
      dedupeMessageActions(msgEl);
      return;
    }
    msgEl.dataset.danaActionsAttached = "1";
    if (typeof window.DanaAttachMessageActions === "function") {
      try { window.DanaAttachMessageActions(msgEl); } catch {}
    }
    dedupeMessageActions(msgEl);
  }

  function isImageUrl(text) {
    const t = String(text || "").trim();
    return /^https?:\/\/image\.pollinations\.ai\/prompt\//i.test(t) || /^data:image\//i.test(t);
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

  function setComposerBusy(busy) {
    state.busy = Boolean(busy);
    toggleEl("send-btn", !state.busy, "flex");
    toggleEl("stop-btn", state.busy, "flex");
  }

  function ensureMsgBody(msgEl) {
    let body = msgEl.querySelector(":scope > .dana-msg-body");
    if (!body) {
      body = document.createElement("div");
      body.className = "dana-msg-body";
      msgEl.prepend(body);
    }
    return body;
  }

  function appendMsg(role, text, isLoading = false, attachActions = false, imageMeta = null) {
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

    const body = document.createElement("div");
    body.className = "dana-msg-body";
    d.appendChild(body);

    if (isLoading) {
      body.innerHTML = '<div class="dana-dots"><span></span><span></span><span></span></div>';
    } else if (role === "assistant" && (imageMeta || isImageUrl(text))) {
      body.appendChild(createImageCard(imageMeta?.url || text, imageMeta?.prompt || "", imageMeta?.ratio || "1:1"));
      if (attachActions) attachMessageActionsOnce(d);
    } else if (role === "assistant") {
      body.innerHTML = renderMarkdown(text);
      if (attachActions) attachMessageActionsOnce(d);
    } else {
      body.textContent = String(text ?? "");
      if (attachActions) attachMessageActionsOnce(d);
    }

    box.appendChild(d);
    try { window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); } catch {}
    return d;
  }

  function attachRetryButton(botEl, rawPrompt, message) {
    if (!botEl) return;
    const body = ensureMsgBody(botEl);
    body.innerHTML = "";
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
    body.append(msg, retry);
    botEl.dataset.rawText = String(message ?? "");
    attachMessageActionsOnce(botEl);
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

  function renderHistoryListImpl() {
    const list = $("history-list");
    if (!list) return;
    const q = ($("history-search")?.value || "").trim().toLowerCase();
    list.innerHTML = "";
    const items = state.history
      .filter((item) => item && item.text && (!q || String(item.text).toLowerCase().includes(q)))
      .slice()
      .reverse();

    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "text-white/50 text-center py-6";
      empty.textContent = q ? "موردی پیدا نشد." : "هنوز پیامی ذخیره نشده است.";
      list.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "w-full text-right p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 space-y-1";
      const tag = document.createElement("div");
      tag.className = "text-[10px] " + (item.role === "user" ? "text-violet-300" : "text-cyan-300");
      tag.textContent = item.role === "user" ? "شما" : "Dana ai";
      const preview = document.createElement("div");
      preview.className = "text-xs text-white/85 truncate";
      preview.textContent = isImageUrl(item.text) ? "🖼 تصویر تولیدشده" : String(item.text).slice(0, 120);
      btn.append(tag, preview);
      btn.onclick = () => {
        if (isImageUrl(item.text)) {
          openLightbox(item.text, "Dana ai");
        } else {
          const inp = $("chat-input");
          if (inp) { inp.value = String(item.text); inp.focus(); }
          switchTabImpl("chat");
        }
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
    if (inp) { inp.value = ""; inp.style.height = "auto"; }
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
      if ((input.value || "").trim() === state.ownerPin) {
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

    const prompt = await translatePromptToEnglish(rawPrompt);
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true`;

    const card = createImageCard(url, rawPrompt, ratio);
    if (outEl) outEl.prepend(card);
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
      rec.onstart = () => { setVoiceButtonState(true); showToast("در حال گوش دادن... صحبت کنید."); };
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
        if (code !== "aborted") showToast("خطای میکروفون: " + code);
      };
      rec.onend = () => { setVoiceButtonState(false); recognition = null; };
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
    if (!file) { showToast("ابتدا یک فایل صوتی انتخاب کنید."); return; }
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
    if (!cleaned || !/^[\d+\-*/().]+$/.test(cleaned)) throw new Error("عبارت ریاضی نامعتبر است.");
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
      if (t === "-") { eat(); return -parseFactor(); }
      if (t === "+") { eat(); return parseFactor(); }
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
      if (cmd === "help") printTerm("Commands: help, ls, cat <file>, write <file> <text>, rm <file>, calc <expr>, date, clear, export");
      else if (cmd === "clear") { const scr = $("term-screen"); if (scr) scr.innerHTML = ""; }
      else if (cmd === "date") printTerm(new Date().toString());
      else if (cmd === "ls") { const k = Object.keys(fsData); printTerm(k.length ? k.join("  ") : "(empty)"); }
      else if (cmd === "cat") printTerm(arg1 && arg1 in fsData ? fsData[arg1] : "File not found.");
      else if (cmd === "write") {
        if (!arg1) { printTerm("Usage: write <file> <text>"); return; }
        fsData[arg1] = rest;
        setLS(STORAGE.termFs, JSON.stringify(fsData));
        printTerm("Saved: " + arg1);
      } else if (cmd === "rm") {
        if (arg1 && arg1 in fsData) {
          delete fsData[arg1];
          setLS(STORAGE.termFs, JSON.stringify(fsData));
          printTerm("Removed: " + arg1);
        } else printTerm("File not found.");
      } else if (cmd === "calc") printTerm(String(safeMath(parts.slice(1).join(" "))));
      else if (cmd === "export") printTerm(JSON.stringify(state.history.slice(-10), null, 2));
      else if (state.bridgeUrl) {
        const res = await fetch(state.bridgeUrl + "/exec", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cmd: raw })
        });
        printTerm(await res.text());
      } else printTerm("Unknown command. Type 'help'.");
    } catch (err) {
      printTerm("Error: " + (err?.message || ""), "text-rose-300");
    }
  }

  async function sendMessageImpl() {
    const inp = $("chat-input");
    const raw = (inp?.value || "").trim();
    if ((!raw && !pendingAttachment) || state.busy) return;

    const attachmentCopy = pendingAttachment;
    const prompt 
