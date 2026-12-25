(() => {
  "use strict";

  if (window.__danaUnifiedPatchLoaded) return;
  window.__danaUnifiedPatchLoaded = true;

  const WORKER_ORIGIN = "https://dana-ai.dlrba.workers.dev";
  const STYLE_ID = "dana-unified-style";
  const LIGHTBOX_ID = "dana-unified-lightbox";
  const FRAME_CLASS = "dana-img-frame-locked";
  const CARD_CLASS = "dana-unified-img-card";
  const WM_CLASS = "dana-img-watermark";
  const HISTORY_KEY = "dana_chat_history_v1";
  const ADMIN_VERIFIED_KEY = "dana_admin_verified";
  const WORKER_IMG_CAP_KEY = "dana_worker_img_supported";
  const BOTTOM_CROP_RATIO = 0.075;
  const MIN_HEIGHT_FOR_CROP = 200;
  const POLLINATIONS_RE = /https?:\/\/image\.pollinations\.ai\/prompt\/[^\s<>"')]+/i;

  const processedCache = new Map();
  let isPatching = false;
  let lbKeyBound = false;
  let adminFetchWrapped = false;

  function safeGet(storage, key) {
    try { return storage.getItem(key) || ""; } catch { return ""; }
  }

  function safeSet(storage, key, val) {
    try { storage.setItem(key, String(val)); } catch {}
  }

  // =========================================================================
  // 1) Admin Role Detection & Strict App-Builder Gate
  // =========================================================================
  function isAdminUser() {
    try {
      if (safeGet(sessionStorage, ADMIN_VERIFIED_KEY) === "1") return true;
      const isOwner = safeGet(localStorage, "dana_is_owner") === "1";
      const token = safeGet(localStorage, "dana_admin_token").trim();
      if (isOwner && token.length >= 6) return true;
      return false;
    } catch {
      return false;
    }
  }

  function syncAdminAttr() {
    const admin = isAdminUser();
    if (document.documentElement) {
      document.documentElement.setAttribute("data-dana-admin", admin ? "1" : "0");
    }
    return admin;
  }

  function watchWorkerAdminHeader() {
    if (adminFetchWrapped || typeof window.fetch !== "function") return;
    adminFetchWrapped = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (...args) {
      const res = await origFetch(...args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        if (reqUrl.indexOf(WORKER_ORIGIN) === 0 && res && res.headers) {
          const verified = res.headers.get("X-Admin-Verified");
          if (verified === "1" || verified === "0") {
            safeSet(sessionStorage, ADMIN_VERIFIED_KEY, verified);
            syncAdminAttr();
            enforceAppBuilderVisibility(document);
          }
        }
      } catch {}
      return res;
    };
  }

  const BUILDER_LABEL_RE = /(?:ساخت\s*اپلیکیشن|ساخت\s*اپ\b|اپ\s*بساز|اپلیکیشن\s*ساز|app\s*builder|build\s*app)/i;
  const BUILDER_SELECTOR = [
    "[data-app-builder]",
    "[data-dana-admin-only]",
    "#app-builder",
    "#app-builder-modal",
    "#dana-app-builder",
    "#tab-builder",
    "#builder-tab",
    "button[onclick*=\"quickAction('app')\"]",
    "button[onclick*=\"setModel('gemini','gemini-3.8-flash','Build')\"]",
    "[onclick*='AppBuilder']",
    "[onclick*='appBuilder']",
    "[onclick*='buildApp']",
    "a[href*='builder']",
    "a[href*='app-build']"
  ].join(",");

  function isBuilderElement(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (el.matches && el.matches(BUILDER_SELECTOR)) return true;
    } catch {}
    const tag = el.tagName;
    const isControl =
      tag === "BUTTON" ||
      tag === "A" ||
      el.getAttribute("role") === "button" ||
      el.getAttribute("role") === "menuitem" ||
      el.getAttribute("role") === "tab";
    if (!isControl) return false;
    if (el.closest("[data-role='user'], [data-role='assistant'], .assistant-message, .ai-message")) return false;
    const text = [
      el.textContent || "",
      el.getAttribute("title") || "",
      el.getAttribute("aria-label") || "",
      el.getAttribute("onclick") || "",
      el.getAttribute("href") || "",
      el.id || ""
    ].join(" ");
    return BUILDER_LABEL_RE.test(text);
  }

  function enforceAppBuilderVisibility(root) {
    const admin = syncAdminAttr();
    const scope = root && root.querySelectorAll ? root : document;

    const candidates = scope.querySelectorAll(
      "button, a, [role='button'], [role='menuitem'], [role='tab'], section, div[id*='builder'], [data-app-builder], [data-dana-admin-only]"
    );
    for (let i = 0; i < candidates.length; i += 1) {
      const el = candidates[i];
      if (!isBuilderElement(el)) continue;
      if (admin) {
        if (el.dataset.danaBuilderHidden === "1") {
          el.classList.remove("dana-admin-gated");
          el.removeAttribute("aria-hidden");
          el.style.removeProperty("display");
          delete el.dataset.danaBuilderHidden;
        }
      } else {
        el.dataset.danaBuilderHidden = "1";
        el.classList.add("dana-admin-gated");
        el.setAttribute("aria-hidden", "true");
        el.style.setProperty("display", "none", "important");
      }
    }
  }

  function redirectToChat() {
    if (typeof window.switchTab === "function") {
      try { window.switchTab("chat"); } catch {}
    }
    if (/#.*build/i.test(location.hash || "")) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch {}
    }
    showMiniToast("این بخش فقط برای مدیر در دسترس است.");
  }

  function bindAdminLocks() {
    document.addEventListener("click", (e) => {
      if (isAdminUser()) return;
      const target = e.target && e.target.closest
        ? e.target.closest("button, a, [role='button'], [role='menuitem'], [role='tab']")
        : null;
      if (!target) return;
      if (target.dataset.danaBuilderHidden === "1" || isBuilderElement(target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        redirectToChat();
      }
    }, true);

    window.addEventListener("hashchange", () => {
      if (!isAdminUser() && /#.*build/i.test(location.hash || "")) {
        redirectToChat();
      }
    });

    if (!isAdminUser() && /#.*build/i.test(location.hash || "")) {
      redirectToChat();
    }

    if (typeof window.quickAction === "function" && !window.quickAction.__danaAdminGuarded) {
      const origQuickAction = window.quickAction;
      const guarded = function (kind, ...rest) {
        if (String(kind || "").toLowerCase() === "app" && !isAdminUser()) {
          redirectToChat();
          return;
        }
        return origQuickAction.call(this, kind, ...rest);
      };
      guarded.__danaAdminGuarded = true;
      window.quickAction = guarded;
    }

    ["openAppBuilder", "showAppBuilder"].forEach((fnName) => {
      if (typeof window[fnName] === "function" && !window[fnName].__danaAdminGuarded) {
        const orig = window[fnName];
        const guarded = function (...args) {
          if (!isAdminUser()) {
            redirectToChat();
            return;
          }
          return orig.apply(this, args);
        };
        guarded.__danaAdminGuarded = true;
        window[fnName] = guarded;
      }
    });
  }

  // =========================================================================
  // 2) Styles & Mini Toast
  // =========================================================================
  function injectStyles() {
    if (document.getElementById(STYLE_ID) || !document.head) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "html[data-dana-admin='0'] .dana-admin-gated,",
      "html[data-dana-admin='0'] [data-app-builder],",
      "html[data-dana-admin='0'] [data-dana-admin-only],",
      "html[data-dana-admin='0'] #app-builder,",
      "html[data-dana-admin='0'] #app-builder-modal,",
      "html[data-dana-admin='0'] #dana-app-builder,",
      "html[data-dana-admin='0'] #tab-builder,",
      "html[data-dana-admin='0'] button[onclick*=\"quickAction('app')\"],",
      "html[data-dana-admin='0'] button[onclick*=\"setModel('gemini','gemini-3.8-flash','Build')\"] {",
      "  display: none !important;",
      "  visibility: hidden !important;",
      "  pointer-events: none !important;",
      "}",
      "main { padding-bottom: 176px !important; }",
      ".assistant-message:has(img), .ai-message:has(img), [data-role='assistant']:has(img),",
      ".assistant-message .space-y-2, .ai-message .space-y-2, [data-role='assistant'] .space-y-2 {",
      "  white-space: normal !important;",
      "  padding-top: 8px !important;",
      "}",
      ".assistant-message .space-y-2 > br, .ai-message .space-y-2 > br { display: none !important; }",
      "." + CARD_CLASS + ", .dana-img-card {",
      "  white-space: normal !important;",
      "  display: flex !important;",
      "  flex-direction: column !important;",
      "  gap: 8px !important;",
      "  width: 100% !important;",
      "  max-width: 520px !important;",
      "  margin: 0 !important;",
      "}",
      "." + FRAME_CLASS + ", .dana-img-wrap, .dana-img-frame {",
      "  position: relative !important;",
      "  display: block !important;",
      "  width: 100% !important;",
      "  max-width: 520px !important;",
      "  overflow: hidden !important;",
      "  border-radius: 14px !important;",
      "  background: #0f172a !important;",
      "  border: 1px solid rgba(255, 255, 255, 0.12) !important;",
      "  line-height: 0 !important;",
      "  white-space: normal !important;",
      "}",
      "." + FRAME_CLASS + " > img, .dana-img-wrap > img, .dana-img-frame > img {",
      "  display: block !important;",
      "  width: 100% !important;",
      "  height: auto !important;",
      "  max-width: 100% !important;",
      "  max-height: 440px !important;",
      "  object-fit: cover !important;",
      "  cursor: zoom-in !important;",
      "  border: none !important;",
      "  border-radius: 0 !important;",
      "}",
      "img[data-dana-css-crop='1'] {",
      "  margin-bottom: -8% !important;",
      "}",
      "." + WM_CLASS + ", .dana-wm, [data-dana-wm] {",
      "  position: absolute !important;",
      "  left: 10px !important;",
      "  bottom: 8px !important;",
      "  right: auto !important;",
      "  top: auto !important;",
      "  margin: 0 !important;",
      "  padding: 0 !important;",
      "  background: transparent !important;",
      "  border: none !important;",
      "  box-shadow: none !important;",
      "  backdrop-filter: none !important;",
      "  -webkit-backdrop-filter: none !important;",
      "  color: rgba(255, 255, 255, 0.86) !important;",
      "  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif !important;",
      "  font-size: 11px !important;",
      "  font-weight: 700 !important;",
      "  line-height: 1 !important;",
      "  letter-spacing: 0.4px !important;",
      "  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.78), 0 0 2px rgba(0, 0, 0, 0.55) !important;",
      "  pointer-events: none !important;",
      "  user-select: none !important;",
      "  white-space: nowrap !important;",
      "  z-index: 3 !important;",
      "}",
      ".dana-img-card-bar {",
      "  display: flex !important;",
      "  align-items: center !important;",
      "  gap: 8px !important;",
      "  flex-wrap: wrap !important;",
      "  white-space: normal !important;",
      "}",
      ".dana-img-action-btn {",
      "  display: inline-flex !important;",
      "  align-items: center !important;",
      "  gap: 5px !important;",
      "  font-size: 11px !important;",
      "  font-weight: 600 !important;",
      "  padding: 6px 12px !important;",
      "  border-radius: 9999px !important;",
      "  background: rgba(16, 185, 129, 0.16) !important;",
      "  border: 1px solid rgba(52, 211, 153, 0.42) !important;",
      "  color: #a7f3d0 !important;",
      "  text-decoration: none !important;",
      "  cursor: pointer !important;",
      "}",
      ".dana-img-action-btn.secondary {",
      "  background: rgba(56, 189, 248, 0.14) !important;",
      "  border-color: rgba(56, 189, 248, 0.38) !important;",
      "  color: #bae6fd !important;",
      "}",
      ".dana-user-del-btn {",
      "  display: inline-flex !important;",
      "  align-items: center !important;",
      "  gap: 4px !important;",
      "  padding: 5px 11px !important;",
      "  border-radius: 10px !important;",
      "  background: linear-gradient(135deg, #ef4444, #dc2626) !important;",
      "  border: 1px solid rgba(254, 202, 202, 0.45) !important;",
      "  color: #ffffff !important;",
      "  font-size: 11px !important;",
      "  font-weight: 700 !important;",
      "  cursor: pointer !important;",
      "  opacity: 1 !important;",
      "  visibility: visible !important;",
      "}",
      ".dana-user-del-row {",
      "  display: flex !important;",
      "  align-items: center !important;",
      "  gap: 6px !important;",
      "  margin-top: 8px !important;",
      "  flex-wrap: wrap !important;",
      "}",
      "#" + LIGHTBOX_ID + " {",
      "  position: fixed !important;",
      "  inset: 0 !important;",
      "  z-index: 100050 !important;",
      "  display: none;",
      "  flex-direction: column !important;",
      "  align-items: center !important;",
      "  justify-content: center !important;",
      "  gap: 12px !important;",
      "  padding: 16px !important;",
      "  background: rgba(2, 6, 23, 0.94) !important;",
      "  backdrop-filter: blur(8px) !important;",
      "}",
      "#" + LIGHTBOX_ID + ".open { display: flex !important; }",
      ".dana-lb-stage {",
      "  position: relative !important;",
      "  display: inline-block !important;",
      "  max-width: 96vw !important;",
      "  max-height: 82vh !important;",
      "  overflow: hidden !important;",
      "  border-radius: 12px !important;",
      "  line-height: 0 !important;",
      "  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65) !important;",
      "}",
      ".dana-lb-stage > img {",
      "  display: block !important;",
      "  max-width: 96vw !important;",
      "  max-height: 82vh !important;",
      "  width: auto !important;",
      "  height: auto !important;",
      "  object-fit: contain !important;",
      "}",
      ".dana-lb-close-btn {",
      "  position: fixed !important;",
      "  top: 14px !important;",
      "  left: 14px !important;",
      "  width: 38px !important;",
      "  height: 38px !important;",
      "  border-radius: 9999px !important;",
      "  background: rgba(255, 255, 255, 0.14) !important;",
      "  border: 1px solid rgba(255, 255, 255, 0.28) !important;",
      "  color: #f8fafc !important;",
      "  font-size: 20px !important;",
      "  cursor: pointer !important;",
      "  display: flex !important;",
      "  align-items: center !important;",
      "  justify-content: center !important;",
      "}",
      "#composer {",
      "  padding: 8px 10px max(12px, env(safe-area-inset-bottom)) !important;",
      "  background: linear-gradient(to top, #0b0d10 74%, rgba(11, 13, 16, 0.88) 90%, transparent) !important;",
      "}",
      "#composer > .glass, #composer > div.rounded-3xl {",
      "  background: #141923 !important;",
      "  border: 1px solid rgba(148, 163, 184, 0.24) !important;",
      "  border-radius: 24px !important;",
      "  padding: 10px 12px 8px !important;",
      "  display: flex !important;",
      "  flex-direction: column !important;",
      "  gap: 8px !important;",
      "  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5) !important;",
      "}",
      "#chat-input {",
      "  width: 100% !important;",
      "  min-height: 36px !important;",
      "  max-height: 132px !important;",
      "  background: transparent !important;",
      "  border: none !important;",
      "  outline: none !important;",
      "  padding: 4px 6px !important;",
      "  font-size: 14px !important;",
      "  line-height: 1.55 !important;",
      "  color: #f8fafc !important;",
      "  text-align: right !important;",
      "  resize: none !important;",
      "}",
      "#composer > .glass > div:last-child, #composer > div.rounded-3xl > div:last-child {",
      "  display: flex !important;",
      "  align-items: center !important;",
      "  justify-content: space-between !important;",
      "  gap: 6px !important;",
      "  padding-top: 8px !important;",
      "  border-top: 1px solid rgba(148, 163, 184, 0.12) !important;",
      "  flex-wrap: nowrap !important;",
      "}",
      "#danaPlusFab { bottom: 142px !important; right: 12px !important; left: auto !important; z-index: 35 !important; }",
      "#dana-scroll-down { bottom: 142px !important; left: 12px !important; z-index: 35 !important; }",
      ".dana-patch-toast {",
      "  position: fixed !important;",
      "  bottom: 148px !important;",
      "  left: 50% !important;",
      "  transform: translateX(-50%) !important;",
      "  background: rgba(15, 23, 42, 0.96) !important;",
      "  color: #f8fafc !important;",
      "  border: 1px solid rgba(56, 189, 248, 0.45) !important;",
      "  padding: 7px 14px !important;",
      "  border-radius: 9999px !important;",
      "  font-size: 12px !important;",
      "  z-index: 100060 !important;",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function showMiniToast(msg) {
    try {
      const old = document.querySelector(".dana-patch-toast");
      if (old) old.remove();
      const el = document.createElement("div");
      el.className = "dana-patch-toast";
      el.textContent = String(msg || "");
      if (document.body) {
        document.body.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch {} }, 2000);
      }
    } catch {}
  }

  // =========================================================================
  // 3) Multi-Stage Free Image Pipeline (Worker -> Pollinations Flux -> Turbo)
  // =========================================================================
  function isPollinationsUrl(rawUrl) {
    return /^https?:\/\/image\.pollinations\.ai\//i.test(String(rawUrl || "").trim());
  }

  function buildCleanPollinationsUrl(rawUrl, modelOverride) {
    try {
      const u = new URL(rawUrl);
      u.searchParams.set("nologo", "true");
      if (!u.searchParams.has("private")) u.searchParams.set("private", "true");
      if (modelOverride) u.searchParams.set("model", modelOverride);
      return u.toString();
    } catch {
      return rawUrl.indexOf("nologo=") !== -1 ? rawUrl : rawUrl + (rawUrl.indexOf("?") !== -1 ? "&" : "?") + "nologo=true";
    }
  }

  function extractPromptFromPollinationsUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      const seg = u.pathname.replace(/^\/prompt\//i, "");
      return decodeURIComponent(seg || "").trim();
    } catch {
      return "";
    }
  }

  async function tryWorkerImageProxy(rawUrl) {
    if (safeGet(sessionStorage, WORKER_IMG_CAP_KEY) === "0") return null;
    const prompt = extractPromptFromPollinationsUrl(rawUrl);
    if (!prompt) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => { try { ctrl.abort(); } catch {} }, 4000);
    try {
      const res = await fetch(WORKER_ORIGIN + "/image?prompt=" + encodeURIComponent(prompt), {
        method: "GET",
        signal: ctrl.signal
      });
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        safeSet(sessionStorage, WORKER_IMG_CAP_KEY, "0");
        return null;
      }
      if (!res.ok) return null;
      const ct = (res.headers.get("Content-Type") || "").toLowerCase();
      if (ct.indexOf("image/") === 0) {
        const blob = await res.blob();
        if (blob && blob.size > 1000) {
          return { url: URL.createObjectURL(blob), isCleanWorker: true };
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function drawWatermark(source, options) {
    const opts = options && typeof options === "object" ? options : {};
    const label = String(opts.label || "Dana ai");
    const srcW = Number(source.naturalWidth || source.width || 0);
    const srcH = Number(source.naturalHeight || source.height || 0);
    if (!srcW || !srcH) return { canvas: null, dataUrl: null };

    const cropEnabled = opts.cropBottom === true && srcH >= MIN_HEIGHT_FOR_CROP;
    const cropRatio = cropEnabled ? Math.max(0, Math.min(0.12, Number(opts.cropBottomRatio ?? BOTTOM_CROP_RATIO))) : 0;
    const drawH = Math.max(1, srcH - Math.round(srcH * cropRatio));

    const canvas = document.createElement("canvas");
    canvas.width = srcW;
    canvas.height = drawH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { canvas: null, dataUrl: null };

    ctx.drawImage(source, 0, 0, srcW, drawH, 0, 0, srcW, drawH);

    const fontSize = Math.max(14, Math.round(Math.min(srcW, drawH) * 0.032));
    ctx.save();
    ctx.font = "700 " + fontSize + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.68)";
    ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.36));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
    ctx.fillText(label, Math.round(fontSize * 0.85), drawH - Math.round(fontSize * 0.65));
    ctx.restore();

    let dataUrl = null;
    try {
      const out = canvas.toDataURL("image/png");
      if (out && out.indexOf("data:image/png") === 0) dataUrl = out;
    } catch {
      dataUrl = null;
    }
    return { canvas, dataUrl };
  }

  function loadCorsImage(url) {
    return new Promise((resolve) => {
      const probe = new Image();
      probe.crossOrigin = "anonymous";
      const t = setTimeout(() => resolve(null), 12000);
      probe.onload = () => { clearTimeout(t); resolve(probe); };
      probe.onerror = () => { clearTimeout(t); resolve(null); };
      probe.src = url;
    });
  }

  function clearDomWatermarks(frame) {
    if (!frame) return;
    frame.querySelectorAll("." + WM_CLASS + ", .dana-wm, [data-dana-wm]").forEach((el) => el.remove());
  }

  function ensureSingleDomWatermark(frame) {
    if (!frame) return;
    const all = Array.from(frame.querySelectorAll("." + WM_CLASS + ", .dana-wm, [data-dana-wm]"));
    for (let i = 1; i < all.length; i += 1) all[i].remove();
    let wm = all[0];
    if (!wm) {
      wm = document.createElement("span");
      wm.className = WM_CLASS;
      wm.textContent = "Dana ai";
      frame.appendChild(wm);
    } else if (wm.parentElement !== frame) {
      frame.appendChild(wm);
    }
  }

  function updateCardDownloadLinks(img, href) {
    const container = img.closest("." + CARD_CLASS + ", .dana-img-card, .space-y-2, #image-preview-box") || img.parentElement?.parentElement;
    if (!container || !href) return;
    container.querySelectorAll("a[download], a.dana-img-action-btn, a.dana-img-dl").forEach((a) => {
      a.href = href;
      a.setAttribute("download", "dana-image.png");
    });
  }

  async function processImageElement(img) {
    if (!img || img.tagName !== "IMG") return;
    if (img.dataset.danaPipeState === "done" || img.dataset.danaPipeState === "working") return;
    const rawUrl = img.dataset.danaOriginSrc || img.getAttribute("src") || "";
    if (!isPollinationsUrl(rawUrl)) return;

    img.dataset.danaOriginSrc = rawUrl;
    img.dataset.danaPipeState = "working";
    const frame = ensureFrame(img);

    const cached = processedCache.get(rawUrl);
    if (cached) {
      img.src = cached.finalSrc;
      img.dataset.danaFinalSrc = cached.finalSrc;
      img.dataset.danaCanvasWm = cached.isCanvas ? "1" : "0";
      img.dataset.danaCssCrop = cached.needsCssCrop ? "1" : "0";
      img.dataset.danaPipeState = "done";
      if (cached.isCanvas) clearDomWatermarks(frame);
      else ensureSingleDomWatermark(frame);
      updateCardDownloadLinks(img, cached.finalSrc);
      return;
    }

    // Stage 1: Optional Cloudflare Worker /image proxy (no third-party watermark)
    const workerRes = await tryWorkerImageProxy(rawUrl);
    if (workerRes && workerRes.url) {
      const probe = await loadCorsImage(workerRes.url);
      const wmRes = probe ? drawWatermark(probe, { label: "Dana ai", cropBottom: false }) : null;
      const finalSrc = (wmRes && wmRes.dataUrl) || workerRes.url;
      const isCanvas = Boolean(wmRes && wmRes.dataUrl);
      processedCache.set(rawUrl, { finalSrc, isCanvas, needsCssCrop: false });
      img.src = finalSrc;
      img.dataset.danaFinalSrc = finalSrc;
      img.dataset.danaCanvasWm = isCanvas ? "1" : "0";
      img.removeAttribute("data-dana-css-crop");
      img.dataset.danaPipeState = "done";
      if (isCanvas) clearDomWatermarks(frame);
      else ensureSingleDomWatermark(frame);
      updateCardDownloadLinks(img, finalSrc);
      return;
    }

    // Stage 2: Pollinations Flux -> Turbo (canvas crop + baked Dana ai watermark)
    const candidates = [
      buildCleanPollinationsUrl(rawUrl, "flux"),
      buildCleanPollinationsUrl(rawUrl, "turbo")
    ];

    for (let i = 0; i < candidates.length; i += 1) {
      const probe = await loadCorsImage(candidates[i]);
      if (probe) {
        const wmRes = drawWatermark(probe, {
          label: "Dana ai",
          cropBottom: true,
          cropBottomRatio: BOTTOM_CROP_RATIO
        });
        if (wmRes && wmRes.dataUrl) {
          processedCache.set(rawUrl, { finalSrc: wmRes.dataUrl, isCanvas: true, needsCssCrop: false });
          img.src = wmRes.dataUrl;
          img.dataset.danaFinalSrc = wmRes.dataUrl;
          img.dataset.danaCanvasWm = "1";
          img.removeAttribute("data-dana-css-crop");
          img.dataset.danaPipeState = "done";
          clearDomWatermarks(frame);
          updateCardDownloadLinks(img, wmRes.dataUrl);
          return;
        }
      }
    }

    // Stage 3: Fallback direct image with CSS bottom trim + single transparent label
    const fallbackUrl = candidates[0];
    processedCache.set(rawUrl, { finalSrc: fallbackUrl, isCanvas: false, needsCssCrop: true });
    img.removeAttribute("crossorigin");
    img.src = fallbackUrl;
    img.dataset.danaFinalSrc = fallbackUrl;
    img.dataset.danaCanvasWm = "0";
    img.setAttribute("data-dana-css-crop", "1");
    img.dataset.danaPipeState = "done";
    ensureSingleDomWatermark(frame);
  }

  // =========================================================================
  // 4) Unified Lightbox (always mirrors the exact final card image)
  // =========================================================================
  function ensureLightbox() {
    let lb = document.getElementById(LIGHTBOX_ID);
    if (lb) return lb;
    lb = document.createElement("div");
    lb.id = LIGHTBOX_ID;
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "dana-lb-close-btn";
    closeBtn.setAttribute("aria-label", "بستن");
    closeBtn.textContent = "×";
    closeBtn.onclick = closeLightbox;

    const stage = document.createElement("div");
    stage.className = "dana-lb-stage";

    const img = document.createElement("img");
    img.id = "dana-unified-lb-img";
    img.alt = "Dana ai";

    const wm = document.createElement("span");
    wm.id = "dana-unified-lb-wm";
    wm.className = WM_CLASS;
    wm.textContent = "Dana ai";

    stage.append(img, wm);

    const bar = document.createElement("div");
    bar.className = "dana-img-card-bar";

    const dl = document.createElement("a");
    dl.id = "dana-unified-lb-dl";
    dl.className = "dana-img-action-btn";
    dl.download = "dana-image.png";
    dl.target = "_blank";
    dl.rel = "noopener";
    dl.textContent = "دانلود تصویر";

    bar.appendChild(dl);
    lb.append(closeBtn, stage, bar);
    lb.onclick = (e) => { if (e.target === lb) closeLightbox(); };
    document.body.appendChild(lb);

    if (!lbKeyBound) {
      lbKeyBound = true;
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeLightbox();
      });
    }
    return lb;
  }

  function openLightboxFromCard(cardImg) {
    if (!cardImg) return;
    const finalSrc = cardImg.dataset.danaFinalSrc || cardImg.currentSrc || cardImg.src;
    if (!finalSrc) return;
    const isCanvas = cardImg.dataset.danaCanvasWm === "1";
    const needsCssCrop = cardImg.dataset.danaCssCrop === "1";

    const lb = ensureLightbox();
    const img = document.getElementById("dana-unified-lb-img");
    const wm = document.getElementById("dana-unified-lb-wm");
    const dl = document.getElementById("dana-unified-lb-dl");

    if (img) {
      img.src = finalSrc;
      img.alt = cardImg.alt || "Dana ai";
      if (needsCssCrop) img.setAttribute("data-dana-css-crop", "1");
      else img.removeAttribute("data-dana-css-crop");
    }
    if (wm) {
      wm.style.display = isCanvas ? "none" : "block";
    }
    if (dl) dl.href = finalSrc;
    lb.classList.add("open");
  }

  function closeLightbox() {
    const lb = document.getElementById(LIGHTBOX_ID);
    if (lb) lb.classList.remove("open");
  }

  // =========================================================================
  // 5) Image Framing, History Hydration & User Delete Button
  // =========================================================================
  function isTargetImage(img) {
    if (!img || img.tagName !== "IMG") return false;
    if (img.closest("#" + LIGHTBOX_ID) || img.closest("header") || img.closest("#empty-hero")) return false;
    const src = img.dataset.danaOriginSrc || img.getAttribute("src") || "";
    if (!src) return false;
    return isPollinationsUrl(src) || img.dataset.danaCanvasWm === "1" || Boolean(img.closest("." + CARD_CLASS + ", .dana-img-card, #image-gallery"));
  }

  function ensureFrame(img) {
    const parent = img.parentElement;
    if (parent && parent.classList && (
      parent.classList.contains(FRAME_CLASS) ||
      parent.classList.contains("dana-img-wrap") ||
      parent.classList.contains("dana-img-frame")
    )) {
      return parent;
    }
    if (!parent) return null;
    const frame = document.createElement("div");
    frame.className = FRAME_CLASS;
    parent.insertBefore(frame, img);
    frame.appendChild(img);
    return frame;
  }

  function prepareImageCard(img) {
    if (!isTargetImage(img)) return;
    const frame = ensureFrame(img);
    if (!frame) return;

    if (!img.dataset.danaLbBound) {
      img.dataset.danaLbBound = "1";
      img.addEventListener("click", (e) => {
        if (img.closest("a")) return;
        e.preventDefault();
        openLightboxFromCard(img);
      });
    }

    if (img.dataset.danaCanvasWm === "1") clearDomWatermarks(frame);
    else ensureSingleDomWatermark(frame);

    processImageElement(img);
  }

  function extractPollinationsUrl(el) {
    if (!el || el.querySelector("img")) return null;
    const md = el.querySelector(".dana-md");
    let rawCandidate = el.dataset.rawText || (md ? md.textContent : "");
    if (!rawCandidate) {
      const clone = el.cloneNode(true);
      clone.querySelectorAll("button").forEach((b) => b.remove());
      rawCandidate = clone.textContent || "";
    }
    const compact = String(rawCandidate).replace(/\s+/g, "");
    const m = compact.match(POLLINATIONS_RE);
    return m ? m[0] : null;
  }

  function isActionNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.tagName === "BUTTON") return true;
    if (node.matches && node.matches(".dana-msg-actions, .msg-actions, [data-dana-action-bar], .dana-actions")) return true;
    return Boolean(node.querySelector && node.querySelector("button"));
  }

  function hydrateRawImageMessages(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const bots = scope.querySelectorAll("[data-role='assistant'], .assistant-message, .ai-message");
    for (let i = 0; i < bots.length; i += 1) {
      const msgEl = bots[i];
      if (!msgEl || msgEl.dataset.danaHydrated === "1") continue;
      if (msgEl.querySelector("img")) { msgEl.dataset.danaHydrated = "1"; continue; }
      const url = extractPollinationsUrl(msgEl);
      if (!url) continue;

      const card = document.createElement("div");
      card.className = CARD_CLASS;
      const frame = document.createElement("div");
      frame.className = FRAME_CLASS;

      const img = new Image();
      img.loading = "eager";
      img.alt = "Dana ai";
      img.dataset.danaOriginSrc = url;
      img.src = buildCleanPollinationsUrl(url, "flux");

      const wm = document.createElement("span");
      wm.className = WM_CLASS;
      wm.textContent = "Dana ai";

      const bar = document.createElement("div");
      bar.className = "dana-img-card-bar";
      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "dana-img-action-btn secondary";
      viewBtn.textContent = "نمایش کامل";
      viewBtn.onclick = () => openLightboxFromCard(img);

      const dl = document.createElement("a");
      dl.className = "dana-img-action-btn";
      dl.href = img.src;
      dl.download = "dana-image.png";
      dl.target = "_blank";
      dl.rel = "noopener";
      dl.textContent = "دانلود تصویر";

      frame.append(img, wm);
      bar.append(viewBtn, dl);
      card.append(frame, bar);

      msgEl.dataset.danaHydrated = "1";
      msgEl.dataset.rawText = url;

      const body = msgEl.querySelector(":scope > .dana-msg-body") || msgEl.querySelector(".dana-md");
      if (body && !isActionNode(body)) {
        body.innerHTML = "";
        body.appendChild(card);
      } else {
        Array.from(msgEl.childNodes).forEach((ch) => {
          if (ch.nodeType === 3 && String(ch.textContent || "").trim()) ch.remove();
          else if (ch.nodeType === 1 && !isActionNode(ch)) ch.remove();
        });
        msgEl.insertBefore(card, msgEl.firstChild);
      }

      prepareImageCard(img);
    }
  }

  function removeUserMsgFromHistory(rawText) {
    const target = String(rawText || "").trim();
    if (!target) return;
    try {
      const list = JSON.parse(safeGet(localStorage, HISTORY_KEY) || "[]");
      if (!Array.isArray(list)) return;
      let removed = false;
      const next = [];
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const item = list[i];
        const saved = item ? String(item.text || "").trim() : "";
        if (!removed && item && item.role === "user" && (saved === target || saved.indexOf(target) === 0 || target.indexOf(saved) === 0)) {
          removed = true;
          continue;
        }
        next.unshift(item);
      }
      if (removed) safeSet(localStorage, HISTORY_KEY, JSON.stringify(next));
    } catch {}
  }

  function ensureUserDeleteButtons(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const users = scope.querySelectorAll("[data-role='user'], .dana-user-bubble");
    for (let i = 0; i < users.length; i += 1) {
      const msgEl = users[i];
      if (!msgEl) continue;
      let foundDelete = false;
      let copyParent = null;
      const btns = msgEl.querySelectorAll("button");
      for (let j = 0; j < btns.length; j += 1) {
        const b = btns[j];
        const txt = (b.textContent || "").trim();
        const act = (b.dataset.action || "").toLowerCase();
        if (act === "delete" || txt.indexOf("حذف") !== -1 || b.classList.contains("dana-user-del-btn")) {
          b.style.display = "inline-flex";
          b.style.visibility = "visible";
          b.style.opacity = "1";
          foundDelete = true;
        }
        if (txt.indexOf("کپی") !== -1 && b.parentElement && b.parentElement !== msgEl) {
          copyParent = b.parentElement;
        }
      }
      if (foundDelete) continue;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "dana-user-del-btn";
      delBtn.dataset.action = "delete";
      delBtn.textContent = "🗑 حذف";
      delBtn.onclick = (e) => {
        e.stopPropagation();
        const clone = msgEl.cloneNode(true);
        clone.querySelectorAll("button").forEach((b) => b.remove());
        removeUserMsgFromHistory(msgEl.dataset.rawText || clone.textContent || "");
        msgEl.remove();
        showMiniToast("پیام حذف شد.");
      };

      const row = copyParent || msgEl.querySelector(".dana-msg-actions, .msg-actions, .dana-user-del-row");
      if (row) row.appendChild(delBtn);
      else {
        const newRow = document.createElement("div");
        newRow.className = "dana-user-del-row";
        newRow.appendChild(delBtn);
        msgEl.appendChild(newRow);
      }
    }
  }

  function runAll(root) {
    if (isPatching) return;
    isPatching = true;
    try {
      injectStyles();
      ensureLightbox();
      enforceAppBuilderVisibility(root);
      hydrateRawImageMessages(root);
      ensureUserDeleteButtons(root);
      const scope = root && root.querySelectorAll ? root : document;
      const imgs = scope.querySelectorAll("img");
      for (let i = 0; i < imgs.length; i += 1) prepareImageCard(imgs[i]);
    } finally {
      isPatching = false;
    }
  }

  function init() {
    watchWorkerAdminHeader();
    syncAdminAttr();
    bindAdminLocks();
    runAll(document);

    if (typeof MutationObserver !== "function" || !document.body) return;
    let scheduled = false;
    const observer = new MutationObserver((mutations) => {
      if (isPatching || scheduled) return;
      let dirty = false;
      for (let i = 0; i < mutations.length; i += 1) {
        if (mutations[i].addedNodes && mutations[i].addedNodes.length > 0) { dirty = true; break; }
      }
      if (!dirty) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        runAll(document);
      }, 40);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("storage", (e) => {
      if (e.key === "dana_is_owner" || e.key === "dana_admin_token") {
        syncAdminAttr();
        enforceAppBuilderVisibility(document);
      }
    });
  }

  window.isAdminUser = isAdminUser;
  window.drawWatermark = drawWatermark;
  window.DanaPatchWatermark = {
    scan: () => runAll(document),
    openLightbox: openLightboxFromCard,
    closeLightbox,
    isAdminUser
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
