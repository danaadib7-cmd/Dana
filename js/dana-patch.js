/*!
 * Dana ai — Unified Patch (js/dana-patch.js)
 * Single drop-in patch compatible with existing js/app.js & sendMessage (NO js/dana-fix.js required).
 * - Unified "Dana ai" badge + inline SVG unicorn icon strictly inside bottom-right of image frame
 * - Free-limit / rate-limit detection (no badge on errors, clean Persian error + retry card)
 * - Worker-first image pipeline (https://dana-ai.dlrba.workers.dev/image) + free Pollinations fallback
 * - Subtle 7.5% bottom crop on Pollinations images (preserves aspect ratio, zero fillRect box)
 * - Fullscreen lightbox parity (exact final image, zero duplicate watermark)
 * - Raw https://image.pollinations.ai/prompt/... URL hydration after page refresh
 * - Preserves red "حذف" button on user messages + deletes from localStorage["dana_chat_history_v1"]
 * - Repairs corrupted "فذح" label on #menu-delete -> "حذف" at runtime
 * - Admin-only lock for "ساخت اپلیکیشن" / App Builder across welcome chips, menus, tabs & routes
 * - Visual polish: removes blank gap above images, unified composer, #danaPlusFab & main padding
 */
(() => {
  "use strict";

  if (window.__danaUnifiedPatchLoaded) return;
  window.__danaUnifiedPatchLoaded = true;

  const DEFAULT_WORKER_URL = "https://dana-ai.dlrba.workers.dev";
  const HISTORY_KEY = "dana_chat_history_v1";
  const WORKER_URL_KEY = "dana_worker_url";
  const ADMIN_FLAG_KEY = "dana_is_owner";
  const ADMIN_TOKEN_KEY = "dana_admin_token";
  const WORKER_IMG_SKIP_KEY = "dana_worker_img_skip_until";
  const WORKER_IMG_SKIP_MS = 5 * 60 * 1000;
  const BOTTOM_CROP_RATIO = 0.11; // 7.5% bottom crop for pollinations source
  const FETCH_TIMEOUT_MS = 25000;
  const MIN_VALID_DIM = 160;

  const UNICORN_SVG =
    '<svg class="dana-unicorn-svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12.2 4.2 15.8 2l-1.9 4.1"/>' +
    '<path d="M13.9 6.1c1.7.5 3.1 1.7 3.8 3.4l1.1 2.7c.4 1-.1 2.2-1.1 2.6l-1.7.7c-1 .4-1.8-.3-1.9-1.3-.1-.9-.7-1.6-1.6-1.8l-1.1-.2"/>' +
    '<path d="M11.6 5.6C8.8 5.9 6.4 8 5.7 11.1c-.5 2.1-.6 4.7-.4 7.3"/>' +
    '<path d="M12.3 12.1c.2 2.2-.3 4.3-1.4 6.2"/>' +
    '<path d="M8.5 7.4C7 6.8 5.8 7.5 5 8.8"/>' +
    '<path d="M6.4 10.6c-1 .6-1.5 1.7-1.4 2.9"/>' +
    '<circle cx="14.2" cy="9.5" r="0.7" fill="currentColor" stroke="none"/>' +
    "</svg>";

  const RATE_LIMIT_RE =
    /(free\s+limit\s+reached|rate[\s_-]*limit(?:ed)?|too\s+many\s+requests|45\s*seconds?|wait\s+\d+\s*(?:sec(?:ond)?s?|s\b)|try\s+again\s+in\s+\d+|quota\s+exceeded|daily\s+limit|limit\s+reached|upgrade\s+to\s+(?:pro|plus|continue))/i;

  const POLLINATIONS_URL_RE =
    /https?:\/\/image\.pollinations\.ai\/prompt\/[^\s<>"')]+/i;

  const BUILDER_TEXT_RE =
    /(ساخت\s*اپلیکیشن|اپ\s*بسازید|اپلیکیشن\s*ساز|ساخت\s*اپ\s*جدید|app\s*builder|create\s*app\s*mode)/i;

  const BUILDER_ROUTE_RE = /(?:^|#|\/|\?)(?:app-?builder|builder|dana-builder)(?:$|\/|\?|&)/i;

  const processedUrls = new WeakMap();
  const activeObjectUrls = new Set();
  const inFlightCards = new Set();
  let isMutatingDOM = false;
  let observerTimer = null;

  /* -----------------------------------------------------------
   * Safe Helpers
   * --------------------------------------------------------- */
  function safeGetLS(key) {
    try { return window.localStorage.getItem(key) || ""; } catch (_) { return ""; }
  }

  function safeSetLS(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_) {}
  }

  function safeGetSS(key) {
    try { return window.sessionStorage.getItem(key) || ""; } catch (_) { return ""; }
  }

  function safeSetSS(key, val) {
    try { window.sessionStorage.setItem(key, val); } catch (_) {}
  }

  function getWorkerBaseUrl() {
    const saved = safeGetLS(WORKER_URL_KEY).trim().replace(/\/+$/, "");
    if (saved && /^https:\/\/[^/\s]+/i.test(saved)) return saved;
    return DEFAULT_WORKER_URL;
  }

  function sanitizeImgUrl(url) {
    const s = String(url || "").trim();
    if (!s) return "";
    if (/^(?:https?:\/\/|blob:|data:image\/(?:png|jpe?g|webp|gif);base64,)/i.test(s)) return s;
    return "";
  }

  function extractPollinationsUrl(rawText) {
    const collapsed = String(rawText || "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\r?\n\s*/g, "");
    const m = collapsed.match(POLLINATIONS_URL_RE);
    if (!m) return "";
    return m[0].replace(/[.,;؛،!؟)\]}]+$/, "");
  }

  function parsePromptFromPollinationsUrl(url) {
    try {
      const u = new URL(url);
      const idx = u.pathname.indexOf("/prompt/");
      const rawPrompt = idx >= 0 ? u.pathname.slice(idx + 8) : "";
      const prompt = decodeURIComponent(rawPrompt).trim() || "scenic landscape";
      const width = clampDim(u.searchParams.get("width") || 1024);
      const height = clampDim(u.searchParams.get("height") || 1024);
      const seed = parseInt(u.searchParams.get("seed") || "", 10) || Math.floor(Math.random() * 999999);
      return { prompt, width, height, seed };
    } catch (_) {
      return { prompt: "scenic landscape", width: 1024, height: 1024, seed: Math.floor(Math.random() * 999999) };
    }
  }

  function clampDim(val) {
    const n = parseInt(val, 10);
    if (!Number.isFinite(n)) return 1024;
    return Math.max(256, Math.min(1536, n));
  }

  function isRateLimitText(text) {
    return RATE_LIMIT_RE.test(String(text || ""));
  }

  function extractRetrySeconds(text) {
    const m = String(text || "").match(/(\d{1,4})\s*(?:seconds?|sec\b|s\b|ثانیه)/i);
    return m ? parseInt(m[1], 10) : 0;
  }

  function toast(msg) {
    try {
      let old = document.querySelector(".dana-patch-toast");
      if (old) old.remove();
      const el = document.createElement("div");
      el.className = "dana-patch-toast";
      el.textContent = String(msg || "");
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 2400);
    } catch (_) {}
  }

  /* -----------------------------------------------------------
   * Admin Verification (UI lock + Worker header sync)
   * Note: Client-side hiding improves UX; real enforcement is on the Worker via ADMIN_TOKEN.
   * --------------------------------------------------------- */
  function isAdminUser() {
    if (window.__danaServerAdminVerified === true) return true;
    const isOwner = safeGetLS(ADMIN_FLAG_KEY) === "1";
    const token = safeGetLS(ADMIN_TOKEN_KEY).trim();
    return Boolean(isOwner && token.length >= 6);
  }
  window.danaIsAdminUser = isAdminUser;

  function syncAdminAttr() {
    const admin = isAdminUser();
    document.documentElement.setAttribute("data-dana-admin", admin ? "1" : "0");
    return admin;
  }

  function installFetchHeaderObserver() {
    if (window.__danaFetchObserverInstalled || typeof window.fetch !== "function") return;
    window.__danaFetchObserverInstalled = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (...args) {
      const res = await origFetch(...args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        const workerBase = getWorkerBaseUrl();
        if (reqUrl && reqUrl.startsWith(workerBase) && res && res.headers) {
          const verified = res.headers.get("X-Admin-Verified");
          if (verified === "1") {
            window.__danaServerAdminVerified = true;
            syncAdminAttr();
            enforceAdminLock();
          } else if (verified === "0" && window.__danaServerAdminVerified === true) {
            window.__danaServerAdminVerified = false;
            syncAdminAttr();
            enforceAdminLock();
          }
        }
      } catch (_) {}
      return res;
    };
  }

  /* -----------------------------------------------------------
   * Styles (injected once, no external CSS file needed)
   * --------------------------------------------------------- */
  function injectStyles() {
    if (document.getElementById("dana-unified-patch-style")) return;
    const st = document.createElement("style");
    st.id = "dana-unified-patch-style";
    st.textContent = `
      /* --- Admin-only lock for App Builder --- */
      html[data-dana-admin="0"] #quick-chips button[onclick*="quickAction('app')"],
      html[data-dana-admin="0"] #quick-chips button[onclick*='quickAction("app")'],
      html[data-dana-admin="0"] #mode-sheet button[onclick*="'Build'"],
      html[data-dana-admin="0"] #mode-sheet button[onclick*='"Build"'],
      html[data-dana-admin="0"] [data-tab="builder"],
      html[data-dana-admin="0"] [data-tab="app-builder"],
      html[data-dana-admin="0"] #tab-builder,
      html[data-dana-admin="0"] #tab-app-builder,
      html[data-dana-admin="0"] #dana-app-builder,
      html[data-dana-admin="0"] #app-builder-modal,
      html[data-dana-admin="0"] #app-builder-panel,
      html[data-dana-admin="0"] .dana-app-builder,
      html[data-dana-admin="0"] .app-builder-only,
      html[data-dana-admin="0"] [data-dana-builder-hidden="1"] {
        display: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }

      /* --- Remove legacy watermark pills to prevent duplicates --- */
      .dana-img-watermark,
      [data-dana-legacy-wm="1"] {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }

      /* --- Remove tall blank dark gap above images inside whitespace-pre-wrap bubbles --- */
      .assistant-message:has(img),
      .assistant-message:has(.dana-img-frame-locked),
      .assistant-message:has(.dana-img-error-card),
      [data-role="assistant"]:has(img),
      [data-role="assistant"]:has(.dana-img-frame-locked),
      [data-role="assistant"]:has(.dana-img-error-card) {
        white-space: normal !important;
      }
      #messages-container .space-y-2 {
        white-space: normal !important;
      }
      .dana-img-status {
        margin: 0 0 6px 0 !important;
        padding: 0 !important;
        line-height: 1.4 !important;
      }

      /* --- Locked image container & unified Dana ai + Unicorn SVG badge (bottom-right) --- */
      .dana-img-frame-locked {
        position: relative !important;
        display: block !important;
        width: 100% !important;
        max-width: 100% !important;
        border-radius: 16px !important;
        overflow: hidden !important;
        background: #0f172a !important;
        line-height: 0 !important;
        margin: 0 !important;
        isolation: isolate !important;
      }
      .dana-img-frame-locked > img {
        display: block !important;
        width: 100% !important;
        height: auto !important;
        max-height: 70vh !important;
        object-fit: contain !important;
        border-radius: 16px !important;
        cursor: zoom-in !important;
        user-select: none !important;
        -webkit-user-drag: none !important;
      }
      .dana-unicorn-badge {
        position: absolute !important;
        right: 10px !important;
        bottom: 9px !important;
        left: auto !important;
        top: auto !important;
        z-index: 4 !important;
        display: inline-flex !important;
        align-items: center !important;
        gap: 4px !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
        background: transparent !important;
        color: rgba(255, 255, 255, 0.96) !important;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        letter-spacing: 0.25px !important;
        line-height: 1 !important;
        direction: ltr !important;
        white-space: nowrap !important;
        pointer-events: none !important;
        user-select: none !important;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9), 0 0 10px rgba(0, 0, 0, 0.65) !important;
      }
      .dana-unicorn-badge .dana-unicorn-svg {
        display: block !important;
        width: 14px !important;
        height: 14px !important;
        color: #e9d5ff !important;
        filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.92)) !important;
        flex-shrink: 0 !important;
      }

      /* --- Clean image loading & error states (no badge) --- */
      .dana-img-loading-card {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        min-height: 180px;
        padding: 20px;
        border-radius: 16px;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(56, 189, 248, 0.22);
        color: #cbd5e1;
        font-size: 12px;
        line-height: 1.6;
        white-space: normal;
      }
      .dana-img-error-card {
        padding: 14px 16px;
        border-radius: 16px;
        background: rgba(69, 10, 10, 0.36);
        border: 1px solid rgba(251, 113, 133, 0.42);
        color: #fecdd3;
        font-size: 12px;
        line-height: 1.7;
        white-space: normal;
        display: flex;
        flex-direction: column;
        gap: 8px;
        align-items: flex-start;
      }
      .dana-img-retry-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 9999px;
        background: rgba(244, 63, 94, 0.22);
        border: 1px solid rgba(251, 113, 133, 0.48);
        color: #ffe4e6;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .dana-img-download-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-top: 8px;
        padding: 6px 12px;
        border-radius: 10px;
        background: rgba(16, 185, 129, 0.18);
        border: 1px solid rgba(52, 211, 153, 0.4);
        color: #a7f3d0;
        font-size: 12px;
        text-decoration: none;
        line-height: 1.4;
      }

      /* --- Fullscreen Lightbox (exact final image, single badge) --- */
      #dana-lightbox-modal {
        position: fixed;
        inset: 0;
        z-index: 2147483000;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(2, 6, 23, 0.94);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
      }
      #dana-lightbox-modal.open {
        display: flex;
      }
      .dana-lb-stage {
        position: relative;
        display: inline-block;
        max-width: 96vw;
        max-height: 86vh;
        border-radius: 16px;
        overflow: hidden;
        line-height: 0;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.85);
      }
      .dana-lb-stage > img {
        display: block;
        max-width: 96vw;
        max-height: 86vh;
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 16px;
      }
      .dana-lb-toolbar {
        position: fixed;
        top: 14px;
        left: 14px;
        right: 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        z-index: 2147483001;
        pointer-events: none;
      }
      .dana-lb-toolbar button,
      .dana-lb-toolbar a {
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 14px;
        border-radius: 9999px;
        background: rgba(15, 23, 42, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.24);
        color: #f8fafc;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        text-decoration: none;
      }

      /* --- Red Delete button on user messages --- */
      .dana-user-del-btn {
        display: inline-flex !important;
        align-items: center !important;
        gap: 4px !important;
        padding: 3px 9px !important;
        border-radius: 9999px !important;
        background: rgba(244, 63, 94, 0.16) !important;
        border: 1px solid rgba(251, 113, 133, 0.42) !important;
        color: #fda4af !important;
        font-size: 11px !important;
        font-weight: 600 !important;
        cursor: pointer !important;
        line-height: 1.3 !important;
        white-space: nowrap !important;
      }
      .dana-user-del-btn:hover {
        background: rgba(244, 63, 94, 0.3) !important;
        color: #fff1f2 !important;
      }

      /* --- Bottom spacing, FAB clearance & unified composer --- */
      main {
        padding-bottom: 176px !important;
      }
      #danaPlusFab {
        bottom: 142px !important;
        right: 12px !important;
      }
      #composer > .glass,
      #composer > div.rounded-3xl {
        background: rgba(15, 23, 42, 0.92) !important;
        border: 1px solid rgba(148, 163, 184, 0.28) !important;
        border-radius: 24px !important;
        padding: 8px 10px !important;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.48) !important;
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        gap: 6px !important;
      }
      #chat-input {
        background: transparent !important;
        border: 0 !important;
        box-shadow: none !important;
        outline: none !important;
        border-radius: 0 !important;
        padding: 6px 8px !important;
        width: 100% !important;
        color: #f8fafc !important;
      }

      .dana-patch-toast {
        position: fixed;
        bottom: 110px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483002;
        background: rgba(15, 23, 42, 0.96);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.45);
        padding: 8px 16px;
        border-radius: 9999px;
        font-size: 12px;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
        pointer-events: none;
      }
    `;
    document.head.appendChild(st);
  }

  /* -----------------------------------------------------------
   * Badge & Lightbox helpers
   * --------------------------------------------------------- */
  function createUnicornBadge() {
    const badge = document.createElement("span");
    badge.className = "dana-unicorn-badge";
    badge.setAttribute("data-dana-badge", "1");
    badge.setAttribute("aria-label", "Dana ai");
    badge.innerHTML = UNICORN_SVG + "<span>Dana ai</span>";
    return badge;
  }

  function ensureSingleBadge(frame) {
    if (!frame) return;
    const existing = frame.querySelectorAll(".dana-unicorn-badge");
    for (let i = 1; i < existing.length; i += 1) existing[i].remove();
    if (!existing.length) {
      frame.appendChild(createUnicornBadge());
    }
    const parent = frame.parentElement;
    [frame, parent].forEach((node) => {
      if (!node) return;
      node.querySelectorAll(".dana-img-watermark").forEach((wm) => wm.remove());
    });
  }

  function ensureLightbox() {
    let modal = document.getElementById("dana-lightbox-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "dana-lightbox-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    const bar = document.createElement("div");
    bar.className = "dana-lb-toolbar";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "✕ بستن";
    closeBtn.addEventListener("click", closeLightbox);

    const dl = document.createElement("a");
    dl.className = "dana-lb-download";
    dl.download = "dana-image.jpg";
    dl.target = "_blank";
    dl.rel = "noopener noreferrer";
    dl.textContent = "دانلود تصویر";

    bar.append(closeBtn, dl);

    const stage = document.createElement("div");
    stage.className = "dana-lb-stage";

    const lbImg = document.createElement("img");
    lbImg.alt = "Dana ai image";
    stage.appendChild(lbImg);
    stage.appendChild(createUnicornBadge());

    modal.append(bar, stage);
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closeLightbox();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && modal.classList.contains("open")) closeLightbox();
    });

    document.body.appendChild(modal);
    return modal;
  }

  function openLightbox(imgUrl, altText) {
    const safeUrl = sanitizeImgUrl(imgUrl);
    if (!safeUrl) return;
    const modal = ensureLightbox();
    const lbImg = modal.querySelector(".dana-lb-stage > img");
    const dl = modal.querySelector(".dana-lb-download");
    const stage = modal.querySelector(".dana-lb-stage");
    if (lbImg) {
      lbImg.src = safeUrl;
      lbImg.alt = String(altText || "Dana ai image");
    }
    if (dl) {
      dl.href = safeUrl;
      dl.download = safeUrl.startsWith("data:") || safeUrl.startsWith("blob:")
        ? "dana-image.jpg"
        : "dana-image.png";
    }
    if (stage) ensureSingleBadge(stage);
    modal.classList.add("open");
  }

  function closeLightbox() {
    const modal = document.getElementById("dana-lightbox-modal");
    if (modal) modal.classList.remove("open");
  }
  window.danaOpenLightbox = openLightbox;
  window.danaCloseLightbox = closeLightbox;

  /* -----------------------------------------------------------
   * Image Fetch Pipeline (Worker-first -> Pollinations fallback -> Crop)
   * --------------------------------------------------------- */
  function cropBottomToDataUrl(imgEl, ratio) {
    return new Promise((resolve) => {
      try {
        const w = imgEl.naturalWidth || 0;
        const h = imgEl.naturalHeight || 0;
        if (w < MIN_VALID_DIM || h < MIN_VALID_DIM) {
          resolve("");
          return;
        }
        const cropH = Math.max(MIN_VALID_DIM, Math.round(h * (1 - ratio)));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = cropH;
        const ctx = canvas.getContext("2d");
        if (!ctx) { resolve(""); return; }
        ctx.drawImage(imgEl, 0, 0, w, cropH, 0, 0, w, cropH);
        const out = canvas.toDataURL("image/jpeg", 0.92);
        resolve(out && out.startsWith("data:image/") ? out : "");
      } catch (_) {
        resolve("");
      }
    });
  }

  function loadImageViaElement(url, useCors) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (useCors) {
        img.crossOrigin = "anonymous";
      } else {
        img.removeAttribute("crossorigin");
      }
      const timer = setTimeout(() => {
        img.onload = null;
        img.onerror = null;
        reject(new Error("timeout"));
      }, FETCH_TIMEOUT_MS);
      img.onload = () => {
        clearTimeout(timer);
        if ((img.naturalWidth || 0) < MIN_VALID_DIM || (img.naturalHeight || 0) < MIN_VALID_DIM) {
          reject(new Error("invalid_dimensions"));
          return;
        }
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error("load_failed"));
      };
      img.src = url;
    });
  }

  async function inspectErrorResponse(res) {
    let text = "";
    try { text = (await res.text()).slice(0, 800); } catch (_) {}
    let jsonMsg = "";
    try {
      const parsed = JSON.parse(text);
      jsonMsg = parsed.message || parsed.error || "";
      if (parsed.code === "RATE_LIMITED" || res.status === 429) {
        return {
          rateLimited: true,
          retryAfter: parseInt(parsed.retryAfter || res.headers.get("Retry-After") || "0", 10) || extractRetrySeconds(jsonMsg || text),
          message: jsonMsg || "محدودیت موقت سرویس رایگان تصویر فعال شده است."
        };
      }
    } catch (_) {}
    const combined = jsonMsg || text;
    if (res.status === 429 || isRateLimitText(combined)) {
      return {
        rateLimited: true,
        retryAfter: parseInt(res.headers.get("Retry-After") || "0", 10) || extractRetrySeconds(combined),
        message: combined
      };
    }
    return {
      rateLimited: false,
      retryAfter: 0,
      message: combined
    };
  }

  async function fetchBlobImage(url, extraHeaders) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: extraHeaders || {},
        signal: ctrl.signal
      });
      const ct = (res.headers.get("Content-Type") || "").toLowerCase();
      const source = (res.headers.get("X-Image-Source") || "").toLowerCase();

      if (!res.ok) {
        const info = await inspectErrorResponse(res);
        return { ok: false, status: res.status, source, ...info };
      }

      if (!ct.startsWith("image/")) {
        const info = await inspectErrorResponse(res);
        return { ok: false, status: res.status, source, ...info };
      }

      const blob = await res.blob();
      if (!blob || blob.size < 1024) {
        let peek = "";
        try { peek = (await blob.text()).slice(0, 400); } catch (_) {}
        return {
          ok: false,
          status: res.status,
          source,
          rateLimited: isRateLimitText(peek),
          retryAfter: extractRetrySeconds(peek),
          message: peek || "پاسخ تصویر معتبر نیست."
        };
      }

      const objUrl = URL.createObjectURL(blob);
      activeObjectUrls.add(objUrl);
      return { ok: true, objectUrl: objUrl, source, contentType: ct };
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveBestImage(rawSourceUrl) {
    const meta = parsePromptFromPollinationsUrl(rawSourceUrl);
    const workerBase = getWorkerBaseUrl();
    const skipUntil = parseInt(safeGetSS(WORKER_IMG_SKIP_KEY) || "0", 10);
    const canTryWorker = Date.now() > skipUntil;

    if (canTryWorker) {
      const workerImgUrl =
        `${workerBase}/image?prompt=${encodeURIComponent(meta.prompt)}` +
        `&width=${meta.width}&height=${meta.height}&seed=${meta.seed}`;
      const headers = {};
      const tok = safeGetLS(ADMIN_TOKEN_KEY).trim();
      if (tok) headers["X-Admin-Token"] = tok;
      try {
        const wr = await fetchBlobImage(workerImgUrl, headers);
        if (wr.ok) {
          const needsCrop = !wr.source || !wr.source.includes("cloudflare");
          const imgEl = await loadImageViaElement(wr.objectUrl, true);
          let finalSrc = wr.objectUrl;
          if (needsCrop) {
            const cropped = await cropBottomToDataUrl(imgEl, BOTTOM_CROP_RATIO);
            if (cropped) finalSrc = cropped;
          }
          return { ok: true, finalSrc, source: wr.source || "worker", cropped: needsCrop && finalSrc.startsWith("data:") };
        }
        if (wr.rateLimited) {
          return {
            ok: false,
            rateLimited: true,
            retryAfter: wr.retryAfter || 45,
            message: wr.message
          };
        }
        if (wr.status === 404 || wr.status === 405 || wr.status === 501) {
          safeSetSS(WORKER_IMG_SKIP_KEY, String(Date.now() + WORKER_IMG_SKIP_MS));
        }
      } catch (_) {}
    }

    const candidates = [
      `https://image.pollinations.ai/prompt/${encodeURIComponent(meta.prompt)}?width=${meta.width}&height=${meta.height}&seed=${meta.seed}&model=flux&nologo=true`,
      `https://image.pollinations.ai/prompt/${encodeURIComponent(meta.prompt)}?width=${meta.width}&height=${meta.height}&seed=${meta.seed}&model=turbo&nologo=true`
    ];

    for (const candidateUrl of candidates) {
      try {
        const pr = await fetchBlobImage(candidateUrl, {});
        if (pr.ok) {
          const imgEl = await loadImageViaElement(pr.objectUrl, true);
          const cropped = await cropBottomToDataUrl(imgEl, BOTTOM_CROP_RATIO);
          return {
            ok: true,
            finalSrc: cropped || pr.objectUrl,
            source: "pollinations",
            cropped: Boolean(cropped)
          };
        }
        if (pr.rateLimited) {
          return {
            ok: false,
            rateLimited: true,
            retryAfter: pr.retryAfter || 45,
            message: pr.message
          };
        }
      } catch (_) {}
    }

    const fallbackUrl = candidates[0];
    try {
      await loadImageViaElement(fallbackUrl, false);
      return { ok: true, finalSrc: fallbackUrl, source: "pollinations-direct", cropped: false };
    } catch (_) {
      return {
        ok: false,
        rateLimited: false,
        retryAfter: 0,
        message: "ساخت یا بارگذاری تصویر در حال حاضر ناموفق بود. لطفاً دوباره تلاش کنید."
      };
    }
  }

  /* -----------------------------------------------------------
   * Render / Upgrade Image Card (Strictly single SVG badge inside frame)
   * --------------------------------------------------------- */
  function buildErrorCard(errInfo, onRetry) {
    const card = document.createElement("div");
    card.className = "dana-img-error-card";

    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.textContent = errInfo && errInfo.rateLimited
      ? "محدودیت موقت سرویس رایگان تصویر"
      : "ساخت تصویر ناموفق بود";

    const body = document.createElement("div");
    if (errInfo && errInfo.rateLimited) {
      const secs = errInfo.retryAfter > 0 ? errInfo.retryAfter : 45;
      body.textContent = `سهمیه رایگان سرویس تصویر موقتاً پر شده است. لطفاً حدود ${secs} ثانیه دیگر دوباره تلاش کنید.`;
    } else {
      body.textContent = "پاسخ معتبری از سرویس تصویر دریافت نشد. لطفاً لحظاتی بعد دوباره امتحان کنید.";
    }

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "dana-img-retry-btn";
    retryBtn.textContent = "🔄 تلاش مجدد";
    retryBtn.addEventListener("click", () => {
      if (typeof onRetry === "function") onRetry();
    });

    card.append(title, body, retryBtn);
    return card;
  }

  function mountLockedImageCard(container, rawUrl, altText) {
    if (!container || inFlightCards.has(container)) return;
    inFlightCards.add(container);

    const loading = document.createElement("div");
    loading.className = "dana-img-loading-card";
    loading.textContent = "در حال آماده‌سازی تصویر...";

    isMutatingDOM = true;
    try {
      container.innerHTML = "";
      container.appendChild(loading);
    } finally {
      isMutatingDOM = false;
    }

    resolveBestImage(rawUrl)
      .then((result) => {
        isMutatingDOM = true;
        try {
          container.innerHTML = "";
          if (!result.ok) {
            container.appendChild(buildErrorCard(result, () => mountLockedImageCard(container, rawUrl, altText)));
            return;
          }
          const frame = document.createElement("div");
          frame.className = "dana-img-frame-locked";

          const img = document.createElement("img");
          img.removeAttribute("crossorigin");
          img.src = sanitizeImgUrl(result.finalSrc);
          img.alt = String(altText || "Dana ai image");
          img.dataset.danaFinalSrc = img.src;
          img.dataset.danaEnhanced = "1";
          img.dataset.danaSource = result.source || "";
          img.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openLightbox(img.dataset.danaFinalSrc || img.currentSrc || img.src, img.alt);
          });
          processedUrls.set(img, rawUrl);

          frame.appendChild(img);
          frame.appendChild(createUnicornBadge());

          const dl = document.createElement("a");
          dl.className = "dana-img-download-btn";
          dl.href = img.src;
          dl.download = img.src.startsWith("data:") || img.src.startsWith("blob:")
            ? "dana-image.jpg"
            : "dana-image.png";
          dl.target = "_blank";
          dl.rel = "noopener noreferrer";
          dl.textContent = "دانلود تصویر";

          container.append(frame, dl);
        } finally {
          isMutatingDOM = false;
        }
      })
      .finally(() => {
        inFlightCards.delete(container);
      });
  }

  function enhanceLiveImageWraps() {
    const imgs = document.querySelectorAll("#messages-container img, #image-gallery img, #image-preview-box img");
    imgs.forEach((img) => {
      if (img.dataset.danaEnhanced === "1") {
        const frame = img.closest(".dana-img-frame-locked");
        if (frame) ensureSingleBadge(frame);
        return;
      }

      const rawSrc = (img.getAttribute("src") || "").trim();
      const safeSrc = sanitizeImgUrl(rawSrc);
      if (!safeSrc) return;
      if (img.closest("header, nav, #empty-hero, #composer, .dana-lb-stage")) return;

      const bubble = img.closest("[data-role='assistant'], .assistant-message, .ai-message");
      if (bubble && isRateLimitText(bubble.textContent)) {
        const slot = img.closest(".dana-img-wrap, .dana-img-frame-locked") || img;
        isMutatingDOM = true;
        try {
          slot.replaceWith(buildErrorCard({ rateLimited: true, retryAfter: 45 }, () => {
            const box = document.createElement("div");
            box.className = "dana-img-card-shell";
            mountLockedImageCard(box, safeSrc, img.alt);
            bubble.prepend(box);
          }));
        } finally {
          isMutatingDOM = false;
        }
        return;
      }

      const wrap = img.closest(".dana-img-wrap");
      const statusEl = bubble ? bubble.querySelector(".dana-img-status") : null;
      if (statusEl) statusEl.remove();

      const shell = document.createElement("div");
      shell.className = "dana-img-card-shell";

      if (wrap && wrap.parentElement) {
        wrap.parentElement.querySelectorAll("a[download]").forEach((a) => {
          if (!a.classList.contains("dana-img-download-btn")) a.remove();
        });
      }

      const targetToReplace = wrap || img;
      if (targetToReplace.parentElement) {
        isMutatingDOM = true;
        try {
          targetToReplace.replaceWith(shell);
        } finally {
          isMutatingDOM = false;
        }
        mountLockedImageCard(shell, safeSrc, img.alt || "Dana ai image");
      }
    });
  }

  /* -----------------------------------------------------------
   * Hydrate raw Pollinations URL text after refresh (keeps action bars intact)
   * --------------------------------------------------------- */
  function hydrateHistoryImageUrls() {
    const bubbles = document.querySelectorAll(
      '#messages-container [data-role="assistant"], #messages-container .assistant-message, #messages-container .ai-message'
    );
    bubbles.forEach((bubble) => {
      if (bubble.dataset.danaUrlHydrated === "1") return;
      if (bubble.querySelector(".dana-img-card-shell, .dana-img-frame-locked, img")) {
        bubble.dataset.danaUrlHydrated = "1";
        return;
      }

      const mdEl = bubble.querySelector(".dana-md");
      const rawCandidate = (mdEl ? mdEl.textContent : bubble.dataset.rawText || bubble.textContent) || "";
      if (isRateLimitText(rawCandidate) && rawCandidate.length < 300) {
        bubble.dataset.danaUrlHydrated = "1";
        const shell = document.createElement("div");
        shell.className = "dana-img-card-shell";
        shell.appendChild(buildErrorCard({ rateLimited: true, retryAfter: extractRetrySeconds(rawCandidate) || 45 }, () => {
          toast("لطفاً دوباره درخواست تصویر را ارسال کنید.");
        }));
        isMutatingDOM = true;
        try {
          if (mdEl) mdEl.replaceWith(shell);
          else bubble.prepend(shell);
        } finally {
          isMutatingDOM = false;
        }
        return;
      }

      const imgUrl = extractPollinationsUrl(rawCandidate);
      if (!imgUrl) return;

      bubble.dataset.danaUrlHydrated = "1";
      const shell = document.createElement("div");
      shell.className = "dana-img-card-shell";

      isMutatingDOM = true;
      try {
        if (mdEl) {
          mdEl.replaceWith(shell);
        } else {
          Array.from(bubble.childNodes).forEach((child) => {
            if (child.nodeType === 3) {
              child.remove();
            } else if (
              child.nodeType === 1 &&
              !child.querySelector("button") &&
              child.tagName !== "BUTTON" &&
              !child.className.toString().includes("action")
            ) {
              child.remove();
            }
          });
          bubble.prepend(shell);
        }
      } finally {
        isMutatingDOM = false;
      }

      mountLockedImageCard(shell, imgUrl, "Dana ai image");
    });
  }

  /* -----------------------------------------------------------
   * Preserve red "حذف" button on user messages + fix #menu-delete ("فذح" -> "حذف")
   * --------------------------------------------------------- */
  function fixCorruptedMenuDeleteText() {
    const delBtn = document.getElementById("menu-delete");
    if (!delBtn) return;
    const txt = (delBtn.textContent || "").trim();
    if (txt === "فذح" || txt.includes("فذح")) {
      delBtn.textContent = "حذف";
    }
  }

  function removeMessageFromHistory(role, rawText) {
    try {
      const raw = safeGetLS(HISTORY_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      const target = String(rawText || "").trim();
      let idx = -1;
      for (let i = arr.length - 1; i >= 0; i -= 1) {
        const it = arr[i];
        if (it && it.role === role && String(it.text || "").trim() === target) {
          idx = i;
          break;
        }
      }
      if (idx >= 0) {
        arr.splice(idx, 1);
        safeSetLS(HISTORY_KEY, JSON.stringify(arr));
      }
    } catch (_) {}
  }

  function ensureUserDeleteButtons() {
    const userBubbles = document.querySelectorAll('#messages-container [data-role="user"], #messages-container .dana-user-bubble');
    userBubbles.forEach((bubble) => {
      if (bubble.querySelector(".dana-user-del-btn")) return;

      const existingDel = Array.from(bubble.querySelectorAll("button")).find((b) => {
        const t = (b.textContent || "").trim();
        const title = (b.getAttribute("title") || "").trim();
        return t === "حذف" || t.includes("حذف") || title.includes("حذف");
      });
      if (existingDel) {
        existingDel.classList.add("dana-user-del-btn");
        return;
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "dana-user-del-btn";
      delBtn.title = "حذف پیام";
      delBtn.textContent = "🗑 حذف";
      delBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const rawText = bubble.dataset.rawText || bubble.textContent || "";
        removeMessageFromHistory("user", rawText);
        bubble.remove();
        const container = document.getElementById("messages-container");
        const hero = document.getElementById("empty-hero");
        if (container && hero && container.children.length === 0) {
          hero.style.display = "";
        }
        toast("پیام حذف شد.");
      });

      const actionBar = Array.from(bubble.children).find((el) => {
        return el.nodeType === 1 && el.querySelectorAll("button").length >= 1;
      });
      isMutatingDOM = true;
      try {
        if (actionBar) {
          actionBar.appendChild(delBtn);
        } else {
          const row = document.createElement("div");
          row.className = "flex items-center justify-end gap-1.5 mt-2";
          row.style.whiteSpace = "normal";
          row.appendChild(delBtn);
          bubble.appendChild(row);
        }
      } finally {
        isMutatingDOM = false;
      }
    });
  }

  /* -----------------------------------------------------------
   * Admin-only Lock for "ساخت اپلیکیشن" / App Builder
   * --------------------------------------------------------- */
  function isBuilderElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest("#messages-container")) return false;
    if (el.closest("#dana-lightbox-modal")) return false;

    const id = (el.id || "").toLowerCase();
    const cls = (typeof el.className === "string" ? el.className : "").toLowerCase();
    const onclick = (el.getAttribute("onclick") || "").toLowerCase();
    const href = (el.getAttribute("href") || "").toLowerCase();
    const tab = (el.getAttribute("data-tab") || "").toLowerCase();
    const text = (el.textContent || "").trim();

    if (
      id.includes("app-builder") ||
      id.includes("dana-builder") ||
      id === "tab-builder" ||
      id === "tab-app-builder" ||
      cls.includes("app-builder") ||
      cls.includes("dana-app-builder") ||
      tab === "builder" ||
      tab === "app-builder"
    ) {
      return true;
    }
    if (
      onclick.includes("quickaction('app')") ||
      onclick.includes('quickaction("app")') ||
      onclick.includes("appbuilder") ||
      onclick.includes("openbuilder") ||
      (onclick.includes("setmodel") && onclick.includes("'build'")) ||
      (onclick.includes("setmodel") && onclick.includes('"build"'))
    ) {
      return true;
    }
    if (href && BUILDER_ROUTE_RE.test(href)) return true;

    const tag = el.tagName;
    if (
      (tag === "BUTTON" || tag === "A" || el.getAttribute("role") === "button" || el.closest("#dana-starter-chips, #quick-chips, #mode-sheet")) &&
      text.length < 90 &&
      BUILDER_TEXT_RE.test(text)
    ) {
      return true;
    }
    return false;
  }

  function enforceAdminLock() {
    const admin = syncAdminAttr();
    const candidates = document.querySelectorAll(
      "#dana-starter-chips button, #quick-chips button, #mode-sheet button, header button, nav button, [data-tab], [id*='builder'], [class*='builder'], a[href*='builder'], button"
    );
    candidates.forEach((el) => {
      if (isBuilderElement(el)) {
        if (admin) {
          el.removeAttribute("data-dana-builder-hidden");
        } else {
          el.setAttribute("data-dana-builder-hidden", "1");
        }
      }
    });
  }

  function installAdminRouteAndFunctionLocks() {
    const blockNotice = () => toast("بخش ساخت اپلیکیشن فقط برای مدیر فعال است.");

    const wrapQuickAction = () => {
      const orig = window.quickAction;
      if (typeof orig === "function" && !orig.__danaLocked) {
        const wrapped = function (kind, ...rest) {
          if (String(kind || "").toLowerCase() === "app" && !isAdminUser()) {
            blockNotice();
            return;
          }
          return orig.call(this, kind, ...rest);
        };
        wrapped.__danaLocked = true;
        window.quickAction = wrapped;
      }
    };

    const wrapSetModel = () => {
      const orig = window.setModel;
      if (typeof orig === "function" && !orig.__danaLocked) {
        const wrapped = function (provider, model, label, ...rest) {
          if (String(label || "").toLowerCase() === "build" && !isAdminUser()) {
            blockNotice();
            return;
          }
          return orig.call(this, provider, model, label, ...rest);
        };
        wrapped.__danaLocked = true;
        window.setModel = wrapped;
      }
    };

    const wrapSwitchTab = () => {
      const orig = window.switchTab;
      if (typeof orig === "function" && !orig.__danaLocked) {
        const wrapped = function (tab, ...rest) {
          const t = String(tab || "").toLowerCase();
          if ((t === "builder" || t === "app-builder" || t === "dana-app-builder") && !isAdminUser()) {
            blockNotice();
            return;
          }
          return orig.call(this, tab, ...rest);
        };
        wrapped.__danaLocked = true;
        window.switchTab = wrapped;
      }
    };

    ["openAppBuilder", "danaOpenAppBuilder", "initAppBuilder"].forEach((fnName) => {
      const orig = window[fnName];
      if (typeof orig === "function" && !orig.__danaLocked) {
        const wrapped = function (...args) {
          if (!isAdminUser()) {
            blockNotice();
            return;
          }
          return orig.apply(this, args);
        };
        wrapped.__danaLocked = true;
        window[fnName] = wrapped;
      }
    });

    wrapQuickAction();
    wrapSetModel();
    wrapSwitchTab();

    const guardHash = () => {
      if (!isAdminUser() && BUILDER_ROUTE_RE.test(location.hash || "")) {
        try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
        blockNotice();
      }
    };
    window.addEventListener("hashchange", guardHash);
    guardHash();

    document.addEventListener(
      "click",
      (ev) => {
        if (isAdminUser()) return;
        const target = ev.target && ev.target.closest ? ev.target.closest("button, a, [role='button'], [data-tab]") : null;
        if (target && isBuilderElement(target)) {
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
          blockNotice();
        }
      },
      true
    );
  }

  /* -----------------------------------------------------------
   * Global click delegation for any image card -> Lightbox
   * --------------------------------------------------------- */
  function installLightboxDelegation() {
    document.addEventListener("click", (ev) => {
      const img = ev.target && ev.target.closest
        ? ev.target.closest("#messages-container img, #image-gallery img, #image-preview-box img")
        : null;
      if (!img) return;
      if (img.closest("header, nav, #empty-hero, #composer, #dana-lightbox-modal")) return;
      const src = img.dataset.danaFinalSrc || img.currentSrc || img.getAttribute("src") || "";
      if (!sanitizeImgUrl(src)) return;
      ev.preventDefault();
      ev.stopPropagation();
      openLightbox(src, img.alt || "Dana ai image");
    });
  }

  /* -----------------------------------------------------------
   * Orchestrator & MutationObserver
   * --------------------------------------------------------- */
  function runAllPasses() {
    if (isMutatingDOM) return;
    fixCorruptedMenuDeleteText();
    enforceAdminLock();
    hydrateHistoryImageUrls();
    enhanceLiveImageWraps();
    ensureUserDeleteButtons();
  }

  function schedulePass() {
    if (observerTimer) clearTimeout(observerTimer);
    observerTimer = setTimeout(() => {
      observerTimer = null;
      runAllPasses();
    }, 80);
  }

  function boot() {
    injectStyles();
    syncAdminAttr();
    installFetchHeaderObserver();
    installAdminRouteAndFunctionLocks();
    installLightboxDelegation();
    runAllPasses();

    const observer = new MutationObserver(() => {
      if (isMutatingDOM) return;
      schedulePass();
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener("beforeunload", () => {
      activeObjectUrls.forEach((u) => {
        try { URL.revokeObjectURL(u); } catch (_) {}
      });
      activeObjectUrls.clear();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
(function () {
  if (document.getElementById("dana-poster-studio-btn")) return;

  function injectPosterStudioButton() {
    if (document.getElementById("dana-poster-studio-btn")) return;

    // پیدا کردن منوی ابزارها از روی متن گزینه‌های موجود
    const allButtons = Array.from(document.querySelectorAll("button, a, div"));
    const anchor = allButtons.find((el) =>
      el.children.length > 0 &&
      (el.textContent.includes("ایجاد تصویر واقعی") || el.textContent.includes("ساخت اپ (Canvas"))
    );
    if (!anchor || !anchor.parentElement) return;

    const btn = document.createElement("a");
    btn.id = "dana-poster-studio-btn";
    btn.href = "./poster-studio.html";
    btn.style.cssText = [
      "display:flex",
      "align-items:center",
      "justify-content:space-between",
      "width:100%",
      "padding:14px 16px",
      "margin-top:8px",
      "border-radius:14px",
      "background:linear-gradient(135deg,rgba(245,158,11,0.18),rgba(13,148,136,0.18))",
      "border:1px solid rgba(245,158,11,0.45)",
      "color:#fde68a",
      "text-decoration:none",
      "font-weight:700",
      "font-size:14px",
      "box-sizing:border-box",
      "cursor:pointer"
    ].join(";");

    btn.innerHTML =
      '<span style="opacity:0.8;font-size:16px;">←</span>' +
      '<div style="text-align:right;">' +
      '<div>🎨 استودیو پوسترساز و روتوش سلفی</div>' +
      '<div style="font-size:11px;font-weight:400;color:#cbd5e1;margin-top:2px;">پشتیبانی از فارسی، کوردی، عربی و انگلیسی</div>' +
      "</div>";

    anchor.parentElement.insertBefore(btn, anchor.nextSibling);
  }

  injectPosterStudioButton();
  const obs = new MutationObserver(injectPosterStudioButton);
  obs.observe(document.body, { childList: true, subtree: true });
})();

// افزودن خودکار دکمه پوسترساز و به‌روزرسانی گزینه ساخت اپ
(function () {
  function patchDanaMenu() {
    // ۱. افزودن دکمه استودیو پوسترساز
    if (!document.getElementById("dana-poster-studio-btn")) {
      const nodes = Array.from(document.querySelectorAll("button, a, div"));
      const anchor = nodes.find((el) =>
        el.children.length > 0 &&
        el.textContent &&
        (el.textContent.includes("ایجاد تصویر واقعی") || el.textContent.includes("ساخت اپ"))
      );
      if (anchor && anchor.parentElement) {
        const btn = document.createElement("a");
        btn.id = "dana-poster-studio-btn";
        btn.href = "./poster-studio.html";
        btn.style.cssText =
          "display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;margin-top:8px;border-radius:14px;background:linear-gradient(135deg,rgba(245,158,11,0.18),rgba(13,148,136,0.18));border:1px solid rgba(245,158,11,0.45);color:#fde68a;text-decoration:none;font-weight:700;font-size:14px;box-sizing:border-box;cursor:pointer;";
        btn.innerHTML =
          '<span style="opacity:0.8;font-size:16px;">←</span>' +
          '<div style="text-align:right;"><div>🎨 استودیو پوسترساز و روتوش سلفی</div><div style="font-size:11px;font-weight:400;color:#cbd5e1;margin-top:2px;">ویژه مدیر — فارسی، کوردی، عربی و انگلیسی</div></div>';
        anchor.parentElement.insertBefore(btn, anchor.nextSibling);
      }
    }

    // ۲. تغییر عنوان ساخت اپ به چندفایله (ویژه مدیر)
    document.querySelectorAll("div, span, button").forEach((el) => {
      if (el.childNodes.length === 1 && el.textContent.includes("تک‌فایله")) {
        el.textContent = el.textContent.replace("تک‌فایله", "چندفایله (ویژه مدیر)");
      }
    });
  }

  patchDanaMenu();
  new MutationObserver(patchDanaMenu).observe(document.body, { childList: true, subtree: true });
})();

// ===== Dana AI: Poster Studio Button + Multi-File App Builder =====
(function () {
  function injectTools() {
    const nodes = Array.from(document.querySelectorAll("button, a, div"));
    const anchor = nodes.find((el) =>
      el.children.length > 0 &&
      el.textContent &&
      (el.textContent.includes("ایجاد تصویر واقعی") || el.textContent.includes("ساخت اپ (Canvas"))
    );
    if (!anchor || !anchor.parentElement) return;

    // 1. دکمه استودیو پوسترساز
    if (!document.getElementById("dana-poster-studio-btn")) {
      const btn = document.createElement("a");
      btn.id = "dana-poster-studio-btn";
      btn.href = "./poster-studio.html";
      btn.style.cssText =
        "display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;margin-top:8px;border-radius:14px;background:linear-gradient(135deg,rgba(245,158,11,0.18),rgba(13,148,136,0.18));border:1px solid rgba(245,158,11,0.45);color:#fde68a;text-decoration:none;font-weight:700;font-size:14px;box-sizing:border-box;cursor:pointer;";
      btn.innerHTML =
        '<span style="opacity:0.8;font-size:16px;">←</span>' +
        '<div style="text-align:right;"><div>🎨 استودیو پوسترساز و روتوش سلفی</div><div style="font-size:11px;font-weight:400;color:#cbd5e1;margin-top:2px;">فارسی، کوردی، عربی، انگلیسی</div></div>';
      anchor.parentElement.insertBefore(btn, anchor.nextSibling);
    }

    // 2. تغییر برچسب ساخت اپ به چندفایله
    document.querySelectorAll("div, span, button").forEach((el) => {
      if (el.childNodes.length === 1 && el.textContent.includes("تک‌فایله")) {
        el.textContent = el.textContent.replace("تک‌فایله", "چندفایله (HTML/CSS/JS — ویژه مدیر)");
      }
    });
  }

  injectTools();
  new MutationObserver(injectTools).observe(document.body, { childList: true, subtree: true });
})();

// ===== Dana AI: Poster Studio + Multi-File App Builder Buttons =====
(function () {
  function injectDanaStudioButtons() {
    const allButtons = Array.from(document.querySelectorAll("button, a, div"));
    const anchor = allButtons.find((el) =>
      el.children.length > 0 &&
      el.textContent &&
      (el.textContent.includes("ایجاد تصویر واقعی") || el.textContent.includes("ساخت اپ (Canvas"))
    );
    if (!anchor || !anchor.parentElement) return;

    if (!document.getElementById("dana-poster-studio-btn")) {
      const btn = document.createElement("a");
      btn.id = "dana-poster-studio-btn";
      btn.href = "./poster-studio.html";
      btn.style.cssText = "display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;margin-top:8px;border-radius:14px;background:linear-gradient(135deg,rgba(245,158,11,0.18),rgba(13,148,136,0.18));border:1px solid rgba(245,158,11,0.45);color:#fde68a;text-decoration:none;font-weight:700;font-size:14px;box-sizing:border-box;cursor:pointer;";
      btn.innerHTML = '<span style="opacity:0.8;font-size:16px;">←</span><div style="text-align:right;"><div>🎨 استودیو پوسترساز و روتوش سلفی</div><div style="font-size:11px;font-weight:400;color:#cbd5e1;margin-top:2px;">پشتیبانی از فارسی، کوردی، عربی و انگلیسی</div></div>';
      anchor.parentElement.insertBefore(btn, anchor.nextSibling);
    }

    if (!document.getElementById("dana-multifile-builder-btn")) {
      const appBtn = document.createElement("a");
      appBtn.id = "dana-multifile-builder-btn";
      appBtn.href = "./app-builder.html";
      appBtn.style.cssText = "display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;margin-top:8px;border-radius:14px;background:linear-gradient(135deg,rgba(56,189,248,0.18),rgba(99,102,241,0.18));border:1px solid rgba(56,189,248,0.45);color:#bae6fd;text-decoration:none;font-weight:700;font-size:14px;box-sizing:border-box;cursor:pointer;";
      appBtn.innerHTML = '<span style="opacity:0.8;font-size:16px;">←</span><div style="text-align:right;"><div>📦 ساخت اپ چندفایله (ویژه مدیر)</div><div style="font-size:11px;font-weight:400;color:#cbd5e1;margin-top:2px;">ویرایشگر HTML / CSS / JS + پیش‌نمایش زنده و دانلود ZIP</div></div>';
      anchor.parentElement.insertBefore(appBtn, anchor.nextSibling);
    }
  }
  injectDanaStudioButtons();
  new MutationObserver(injectDanaStudioButtons).observe(document.body, { childList: true, subtree: true });
})();

// ===== Dana AI: Quick Dock + Multi-File Label Patch =====
(function () {
  function mountDanaQuickDock() {
    if (!document.getElementById("dana-quick-dock")) {
      const dock = document.createElement("div");
      dock.id = "dana-quick-dock";
      dock.style.cssText = "position:fixed;bottom:18px;left:14px;z-index:99999;display:flex;flex-direction:column;gap:8px;direction:rtl;";

      const poster = document.createElement("a");
      poster.href = "./poster-studio.html";
      poster.textContent = "🎨 پوسترساز";
      poster.style.cssText = "padding:10px 14px;border-radius:12px;background:#f59e0b;color:#0f172a;font-weight:800;font-size:12px;text-decoration:none;box-shadow:0 6px 18px rgba(0,0,0,0.4);text-align:center;";

      const builder = document.createElement("a");
      builder.href = "./app-builder.html";
      builder.textContent = "📦 اپ چندفایله";
      builder.style.cssText = "padding:10px 14px;border-radius:12px;background:#38bdf8;color:#0f172a;font-weight:800;font-size:12px;text-decoration:none;box-shadow:0 6px 18px rgba(0,0,0,0.4);text-align:center;";

      dock.appendChild(poster);
      dock.appendChild(builder);
      document.body.appendChild(dock);
    }

    // تغییر متن «تک‌فایله» به «چندفایله» در کادرها و ورودی‌ها
    document.querySelectorAll("div, span, button, p, label").forEach((el) => {
      if (el.childNodes.length === 1 && el.textContent && el.textContent.includes("تک‌فایله")) {
        el.textContent = el.textContent.replace(/تک‌فایله/g, "چندفایله (ویژه مدیر)");
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountDanaQuickDock);
  } else {
    mountDanaQuickDock();
  }
  new MutationObserver(mountDanaQuickDock).observe(document.body, { childList: true, subtree: true });
})();
