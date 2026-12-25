(() => {
  "use strict";

  if (window.__danaPatchLoaded) return;
  window.__danaPatchLoaded = true;

  const STYLE_ID = "dana-patch-unified-style";
  const WM_CLASS = "dana-img-watermark";
  const FRAME_CLASS = "dana-img-frame-locked";
  const CARD_CLASS = "dana-hydrated-img-card";
  const LIGHTBOX_ID = "dana-patch-lightbox";
  const HISTORY_KEY = "dana_chat_history_v1";
  const POLLINATIONS_URL_RE = /https?:\/\/image\.pollinations\.ai\/prompt\/[^\s<>"')]+/i;
  let isPatching = false;
  let lbKeyBound = false;

  function injectStyles() {
    if (document.getElementById(STYLE_ID) || !document.head) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "main { padding-bottom: 172px !important; }",
      ".assistant-message, .ai-message, [data-role='assistant'] { overflow-wrap: anywhere !important; }",
      ".assistant-message .dana-img-wrap, .ai-message .dana-img-wrap, .dana-hydrated-img-card, .dana-img-card {",
      "  white-space: normal !important;",
      "  display: flex !important;",
      "  flex-direction: column !important;",
      "  gap: 8px !important;",
      "  width: 100% !important;",
      "  max-width: 520px !important;",
      "  margin-top: 2px !important;",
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
      "  right: 10px !important;",
      "  bottom: 8px !important;",
      "  left: auto !important;",
      "  top: auto !important;",
      "  margin: 0 !important;",
      "  padding: 0 !important;",
      "  background: transparent !important;",
      "  background-color: transparent !important;",
      "  border: none !important;",
      "  outline: none !important;",
      "  border-radius: 0 !important;",
      "  box-shadow: none !important;",
      "  backdrop-filter: none !important;",
      "  -webkit-backdrop-filter: none !important;",
      "  color: rgba(255, 255, 255, 0.84) !important;",
      "  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif !important;",
      "  font-size: 11px !important;",
      "  font-weight: 700 !important;",
      "  line-height: 1 !important;",
      "  letter-spacing: 0.4px !important;",
      "  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.78), 0 0 2px rgba(0, 0, 0, 0.55) !important;",
      "  pointer-events: none !important;",
      "  user-select: none !important;",
      "  -webkit-user-select: none !important;",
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
      "  line-height: 1.2 !important;",
      "}",
      ".dana-img-action-btn.secondary {",
      "  background: rgba(56, 189, 248, 0.14) !important;",
      "  border-color: rgba(56, 189, 248, 0.38) !important;",
      "  color: #bae6fd !important;",
      "}",
      ".dana-user-del-btn {",
      "  display: inline-flex !important;",
      "  align-items: center !important;",
      "  justify-content: center !important;",
      "  gap: 4px !important;",
      "  padding: 5px 11px !important;",
      "  border-radius: 10px !important;",
      "  background: linear-gradient(135deg, #ef4444, #dc2626) !important;",
      "  border: 1px solid rgba(254, 202, 202, 0.45) !important;",
      "  color: #ffffff !important;",
      "  font-size: 11px !important;",
      "  font-weight: 700 !important;",
      "  line-height: 1.2 !important;",
      "  cursor: pointer !important;",
      "  opacity: 1 !important;",
      "  visibility: visible !important;",
      "  box-shadow: 0 3px 10px rgba(220, 38, 38, 0.3) !important;",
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
      "  -webkit-backdrop-filter: blur(8px) !important;",
      "}",
      "#" + LIGHTBOX_ID + ".open { display: flex !important; }",
      "#" + LIGHTBOX_ID + " img {",
      "  max-width: 96vw !important;",
      "  max-height: 82vh !important;",
      "  width: auto !important;",
      "  height: auto !important;",
      "  object-fit: contain !important;",
      "  border-radius: 12px !important;",
      "  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65) !important;",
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
      "  line-height: 1 !important;",
      "  cursor: pointer !important;",
      "  display: flex !important;",
      "  align-items: center !important;",
      "  justify-content: center !important;",
      "}",
      "#composer {",
      "  padding: 8px 10px max(12px, env(safe-area-inset-bottom)) !important;",
      "  background: linear-gradient(to top, #0b0d10 72%, rgba(11, 13, 16, 0.86) 88%, transparent) !important;",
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
      "  backdrop-filter: blur(12px) !important;",
      "  -webkit-backdrop-filter: blur(12px) !important;",
      "}",
      "#chat-input {",
      "  width: 100% !important;",
      "  min-height: 36px !important;",
      "  max-height: 132px !important;",
      "  background: transparent !important;",
      "  border: none !important;",
      "  box-shadow: none !important;",
      "  outline: none !important;",
      "  padding: 4px 6px !important;",
      "  margin: 0 !important;",
      "  font-size: 14px !important;",
      "  line-height: 1.55 !important;",
      "  color: #f8fafc !important;",
      "  text-align: right !important;",
      "  resize: none !important;",
      "}",
      "#chat-input::placeholder { color: rgba(203, 213, 225, 0.58) !important; }",
      "#composer > .glass > div:last-child, #composer > div.rounded-3xl > div:last-child {",
      "  display: flex !important;",
      "  align-items: center !important;",
      "  justify-content: space-between !important;",
      "  gap: 6px !important;",
      "  padding: 8px 2px 0 !important;",
      "  margin: 0 !important;",
      "  border-top: 1px solid rgba(148, 163, 184, 0.12) !important;",
      "  flex-wrap: nowrap !important;",
      "}",
      "#composer label[title*='ضمیمه'], #composer button[onclick*='toggleVoiceInput'] {",
      "  width: 34px !important;",
      "  height: 34px !important;",
      "  min-width: 34px !important;",
      "  padding: 0 !important;",
      "  display: inline-flex !important;",
      "  align-items: center !important;",
      "  justify-content: center !important;",
      "  border-radius: 9999px !important;",
      "  background: rgba(255, 255, 255, 0.06) !important;",
      "  border: 1px solid rgba(255, 255, 255, 0.12) !important;",
      "  color: #e2e8f0 !important;",
      "}",
      "#mode-pill {",
      "  height: 34px !important;",
      "  padding: 0 11px !important;",
      "  border-radius: 9999px !important;",
      "  background: rgba(255, 255, 255, 0.06) !important;",
      "  border: 1px solid rgba(255, 255, 255, 0.14) !important;",
      "  color: #f8fafc !important;",
      "  font-size: 12px !important;",
      "  white-space: nowrap !important;",
      "}",
      "#send-btn, #stop-btn {",
      "  height: 34px !important;",
      "  padding: 0 14px !important;",
      "  border-radius: 9999px !important;",
      "  white-space: nowrap !important;",
      "  flex-shrink: 0 !important;",
      "}",
      "#danaPlusFab {",
      "  bottom: 138px !important;",
      "  right: 12px !important;",
      "  left: auto !important;",
      "  width: 44px !important;",
      "  height: 44px !important;",
      "  z-index: 35 !important;",
      "}",
      "#dana-scroll-down {",
      "  bottom: 138px !important;",
      "  left: 12px !important;",
      "  z-index: 35 !important;",
      "}",
      ".dana-patch-toast {",
      "  position: fixed !important;",
      "  bottom: 144px !important;",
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
        setTimeout(() => { try { el.remove(); } catch {} }, 1800);
      }
    } catch {}
  }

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

    const img = document.createElement("img");
    img.id = "dana-patch-lb-img";
    img.alt = "Dana ai";

    const bar = document.createElement("div");
    bar.className = "dana-img-card-bar";

    const dl = document.createElement("a");
    dl.id = "dana-patch-lb-dl";
    dl.className = "dana-img-action-btn";
    dl.download = "dana-image.png";
    dl.target = "_blank";
    dl.rel = "noopener";
    dl.textContent = "دانلود تصویر";

    bar.appendChild(dl);
    lb.append(closeBtn, img, bar);
    lb.onclick = (e) => {
      if (e.target === lb) closeLightbox();
    };
    document.body.appendChild(lb);

    if (!lbKeyBound) {
      lbKeyBound = true;
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeLightbox();
      });
    }
    return lb;
  }

  function openLightbox(src, altText) {
    if (!src) return;
    const lb = ensureLightbox();
    const img = document.getElementById("dana-patch-lb-img");
    const dl = document.getElementById("dana-patch-lb-dl");
    if (img) {
      img.src = src;
      img.alt = String(altText || "Dana ai");
    }
    if (dl) dl.href = src;
    lb.classList.add("open");
  }

  function closeLightbox() {
    const lb = document.getElementById(LIGHTBOX_ID);
    if (lb) lb.classList.remove("open");
  }

  function removeMessageFromHistory(rawText) {
    const target = String(rawText || "").trim();
    if (!target) return;
    try {
      const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(list)) return;
      let removed = false;
      const next = [];
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const item = list[i];
        if (!removed && item && item.role === "user" && String(item.text || "").trim().indexOf(target) === 0) {
          removed = true;
          continue;
        }
        next.unshift(item);
      }
      if (removed) localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {}
  }

  function hasDeleteButton(msgEl) {
    const btns = msgEl.querySelectorAll("button");
    for (let i = 0; i < btns.length; i += 1) {
      const b = btns[i];
      const txt = (b.textContent || "").trim();
      const title = (b.getAttribute("title") || b.getAttribute("aria-label") || "").trim();
      const act = (b.dataset.action || "").toLowerCase();
      if (
        act === "delete" ||
        txt === "حذف" ||
        txt.indexOf("حذف") !== -1 ||
        title.indexOf("حذف") !== -1 ||
        b.classList.contains("dana-user-del-btn") ||
        b.classList.contains("dana-btn-delete")
      ) {
        b.style.display = "inline-flex";
        b.style.visibility = "visible";
        b.style.opacity = "1";
        return true;
      }
    }
    return false;
  }

  function findActionRow(msgEl) {
    const selectors = [
      ".dana-msg-actions",
      ".msg-actions",
      "[data-dana-action-bar]",
      ".dana-actions",
      ".dana-user-del-row"
    ];
    for (let i = 0; i < selectors.length; i += 1) {
      const found = msgEl.querySelector(selectors[i]);
      if (found) return found;
    }
    const btns = msgEl.querySelectorAll("button");
    for (let i = 0; i < btns.length; i += 1) {
      const t = (btns[i].textContent || "").trim();
      if (t.indexOf("کپی") !== -1 && btns[i].parentElement && btns[i].parentElement !== msgEl) {
        return btns[i].parentElement;
      }
    }
    return null;
  }

  function ensureUserDeleteButtons(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const users = scope.querySelectorAll("[data-role='user'], .dana-user-bubble");
    for (let i = 0; i < users.length; i += 1) {
      const msgEl = users[i];
      if (!msgEl || hasDeleteButton(msgEl)) continue;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "dana-user-del-btn";
      delBtn.dataset.action = "delete";
      delBtn.setAttribute("title", "حذف پیام");
      delBtn.textContent = "🗑 حذف";
      delBtn.onclick = (e) => {
        e.stopPropagation();
        const raw = msgEl.dataset.rawText || msgEl.textContent || "";
        removeMessageFromHistory(raw);
        msgEl.remove();
        showMiniToast("پیام حذف شد.");
      };

      const row = findActionRow(msgEl);
      if (row) {
        row.appendChild(delBtn);
      } else {
        const newRow = document.createElement("div");
        newRow.className = "dana-user-del-row";
        newRow.appendChild(delBtn);
        msgEl.appendChild(newRow);
      }
    }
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
    const directMatch = compact.match(POLLINATIONS_URL_RE);
    if (directMatch) return directMatch[0];
    const looseMatch = String(rawCandidate).match(POLLINATIONS_URL_RE);
    return looseMatch ? looseMatch[0] : null;
  }

  function cleanImageRequestUrl(url) {
    try {
      const u = new URL(url);
      u.searchParams.set("nologo", "true");
      if (!u.searchParams.has("private")) u.searchParams.set("private", "true");
      return u.toString();
    } catch {
      return url.indexOf("nologo=") !== -1 ? url : url + (url.indexOf("?") !== -1 ? "&" : "?") + "nologo=true";
    }
  }

  function buildImageCard(url) {
    const cleanUrl = cleanImageRequestUrl(url);
    const card = document.createElement("div");
    card.className = CARD_CLASS;

    const frame = document.createElement("div");
    frame.className = FRAME_CLASS;

    const img = new Image();
    img.loading = "eager";
    img.alt = "Dana ai";
    img.src = cleanUrl;
    img.dataset.danaWmTarget = "1";

    const wm = document.createElement("span");
    wm.className = WM_CLASS;
    wm.textContent = "Dana ai";

    const bar = document.createElement("div");
    bar.className = "dana-img-card-bar";

    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "dana-img-action-btn secondary";
    viewBtn.textContent = "نمایش کامل";

    const dlLink = document.createElement("a");
    dlLink.className = "dana-img-action-btn";
    dlLink.href = cleanUrl;
    dlLink.download = "dana-image.png";
    dlLink.target = "_blank";
    dlLink.rel = "noopener";
    dlLink.textContent = "دانلود تصویر";

    const openHandler = () => openLightbox(img.src || cleanUrl, "Dana ai");
    img.onclick = openHandler;
    viewBtn.onclick = openHandler;

    frame.append(img, wm);
    bar.append(viewBtn, dlLink);
    card.append(frame, bar);
    return { card, img };
  }

  function isActionNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.tagName === "BUTTON") return true;
    if (node.matches && node.matches(".dana-msg-actions, .msg-actions, [data-dana-action-bar], .dana-actions")) return true;
    if (node.querySelector && node.querySelector("button")) return true;
    return false;
  }

  function hydrateRawImageMessages(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const bots = scope.querySelectorAll("[data-role='assistant'], .assistant-message, .ai-message");
    for (let i = 0; i < bots.length; i += 1) {
      const msgEl = bots[i];
      if (!msgEl || msgEl.dataset.danaHydratedImg === "1") continue;
      if (msgEl.querySelector("img")) {
        msgEl.dataset.danaHydratedImg = "1";
        continue;
      }
      const url = extractPollinationsUrl(msgEl);
      if (!url) continue;

      const body = msgEl.querySelector(":scope > .dana-msg-body") || msgEl.querySelector(".dana-md");
      const { card, img } = buildImageCard(url);
      msgEl.dataset.danaHydratedImg = "1";
      msgEl.dataset.rawText = url;

      if (body && !isActionNode(body)) {
        body.innerHTML = "";
        body.appendChild(card);
      } else {
        Array.from(msgEl.childNodes).forEach((ch) => {
          if (ch.nodeType === 3) {
            if (String(ch.textContent || "").trim()) ch.remove();
          } else if (ch.nodeType === 1 && !isActionNode(ch)) {
            ch.remove();
          }
        });
        msgEl.insertBefore(card, msgEl.firstChild);
      }

      if (window.DanaFixImage && typeof window.DanaFixImage.processImage === "function") {
        window.DanaFixImage.processImage(img);
      }
    }
  }

  function isTargetImage(img) {
    if (!img || img.tagName !== "IMG") return false;
    if (img.closest("#" + LIGHTBOX_ID) || img.closest("#dana-lightbox") || img.closest("header") || img.closest("#empty-hero")) return false;
    const src = img.getAttribute("src") || img.currentSrc || "";
    if (!src) return false;
    if (/^https?:\/\/image\.pollinations\.ai\//i.test(src)) return true;
    if (img.dataset.danaWmTarget === "1" || img.dataset.danaCanvasWm === "1") return true;
    if (img.closest(".dana-img-wrap, .dana-img-frame, .dana-img-card, ." + CARD_CLASS + ", #image-gallery, #image-preview-box")) return true;
    return false;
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

  function trimLeadingEmptyNodes(img) {
    const wrap = img.closest("." + FRAME_CLASS + ", .dana-img-wrap, .dana-img-frame, .dana-img-card");
    const bot = img.closest("[data-role='assistant'], .assistant-message, .ai-message");
    if (!bot || !wrap) return;
    Array.from(bot.childNodes).forEach((node) => {
      if (node.nodeType === 3 && !String(node.textContent || "").trim()) node.remove();
    });
  }

  function lockWatermarkInsideImage(img) {
    if (!isTargetImage(img)) return;
    const frame = ensureFrame(img);
    if (!frame) return;
    trimLeadingEmptyNodes(img);

    if (!img.dataset.danaLbBound) {
      img.dataset.danaLbBound = "1";
      img.addEventListener("click", (e) => {
        if (img.closest("a")) return;
        e.preventDefault();
        openLightbox(img.src, img.alt || "Dana ai");
      });
    }

    const card = img.closest(".dana-img-card, ." + CARD_CLASS + ", .space-y-2, #image-preview-box") || frame.parentElement;
    const externalWms = card
      ? Array.from(card.querySelectorAll("." + WM_CLASS + ", .dana-wm, [data-dana-wm]"))
          .filter((el) => el.parentElement !== frame && !el.closest("." + FRAME_CLASS + ", .dana-img-wrap, .dana-img-frame"))
      : [];

    externalWms.forEach((el) => {
      if (img.dataset.danaCanvasWm === "1") el.remove();
      else frame.appendChild(el);
    });

    const insideWms = Array.from(frame.querySelectorAll("." + WM_CLASS + ", .dana-wm, [data-dana-wm]"));
    if (img.dataset.danaCanvasWm === "1") {
      insideWms.forEach((el) => el.remove());
      return;
    }

    for (let i = 1; i < insideWms.length; i += 1) insideWms[i].remove();

    let wm = insideWms[0];
    if (!wm) {
      wm = document.createElement("span");
      wm.className = WM_CLASS;
      wm.textContent = "Dana ai";
      frame.appendChild(wm);
    } else {
      wm.className = WM_CLASS;
      if (!wm.textContent || !wm.textContent.trim()) wm.textContent = "Dana ai";
      if (wm.parentElement !== frame) frame.appendChild(wm);
    }
  }

  function polishComposer() {
    const inp = document.getElementById("chat-input");
    if (!inp || inp.dataset.danaComposerPolished === "1") return;
    inp.dataset.danaComposerPolished = "1";
    inp.addEventListener("input", () => {
      inp.style.height = "auto";
      inp.style.height = Math.min(inp.scrollHeight, 132) + "px";
    });
  }

  function runAll(root) {
    if (isPatching) return;
    isPatching = true;
    try {
      injectStyles();
      ensureLightbox();
      polishComposer();
      hydrateRawImageMessages(root);
      ensureUserDeleteButtons(root);
      const scope = root && root.querySelectorAll ? root : document;
      const imgs = scope.querySelectorAll("img");
      for (let i = 0; i < imgs.length; i += 1) {
        lockWatermarkInsideImage(imgs[i]);
      }
      if (root && root.tagName === "IMG") lockWatermarkInsideImage(root);
    } finally {
      isPatching = false;
    }
  }

  function init() {
    runAll(document);
    if (typeof MutationObserver !== "function" || !document.body) return;
    let scheduled = false;
    const observer = new MutationObserver((mutations) => {
      if (isPatching || scheduled) return;
      let dirty = false;
      for (let i = 0; i < mutations.length; i += 1) {
        const m = mutations[i];
        if (m.type === "attributes" || (m.addedNodes && m.addedNodes.length > 0)) {
          dirty = true;
          break;
        }
      }
      if (!dirty) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        runAll(document);
      }, 30);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "data-dana-canvas-wm", "data-dana-css-crop"]
    });
  }

  window.DanaPatchWatermark = {
    scan: () => runAll(document),
    lock: lockWatermarkInsideImage,
    openLightbox,
    closeLightbox
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();


/* dana-lightbox-hq-sync */
(() => {
  const hideStaleLightboxBadges = (root) => {
    if (!root) return;
    root.querySelectorAll(".dana-img-watermark, .dana-wm, .dana-wm-tag, [data-dana-wm]").forEach((el) => {
      el.style.setProperty("display", "none", "important");
    });
  };
  const syncLightboxImg = () => {
    const lb = document.getElementById("dana-patch-lightbox") || document.getElementById("dana-lightbox");
    if (!lb) return;
    hideStaleLightboxBadges(lb);
    const lbImg = lb.querySelector("img");
    if (!lbImg) return;
    lbImg.decoding = "sync";
    lbImg.loading = "eager";
    lbImg.style.setProperty("image-rendering", "high-quality", "important");
    lbImg.style.setProperty("max-width", "100%", "important");
    lbImg.style.setProperty("max-height", "86vh", "important");
    lbImg.style.setProperty("object-fit", "contain", "important");
  };
  document.addEventListener("click", (e) => {
    const cardImg = e.target && e.target.closest ? e.target.closest("img") : null;
    if (!cardImg) return;
    const src = cardImg.currentSrc || cardImg.src || "";
    if (!src) return;
    requestAnimationFrame(() => {
      const lb = document.getElementById("dana-patch-lightbox") || document.getElementById("dana-lightbox");
      const lbImg = lb && lb.querySelector("img");
      if (lbImg && src.startsWith("data:image/")) {
        lbImg.src = src;
      }
      syncLightboxImg();
    });
  }, true);
})();
