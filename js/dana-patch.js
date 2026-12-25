(() => {
  "use strict";

  if (window.__danaPatchLoaded) return;
  window.__danaPatchLoaded = true;

  const STYLE_ID = "dana-patch-watermark-style";
  const WM_CLASS = "dana-img-watermark";
  const FRAME_CLASS = "dana-img-frame-locked";
  let isPatching = false;

  function injectStyles() {
    if (document.getElementById(STYLE_ID) || !document.head) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "." + FRAME_CLASS + ", .dana-img-wrap, .dana-img-frame {",
      "  position: relative !important;",
      "  display: inline-block !important;",
      "  max-width: 100% !important;",
      "  overflow: hidden !important;",
      "  line-height: 0 !important;",
      "  vertical-align: middle !important;",
      "}",
      "." + FRAME_CLASS + " > img, .dana-img-wrap > img, .dana-img-frame > img {",
      "  display: block !important;",
      "  width: 100% !important;",
      "  height: auto !important;",
      "  max-width: 100% !important;",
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
      "  color: rgba(255, 255, 255, 0.82) !important;",
      "  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif !important;",
      "  font-size: 11px !important;",
      "  font-weight: 700 !important;",
      "  line-height: 1 !important;",
      "  letter-spacing: 0.4px !important;",
      "  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.72), 0 0 2px rgba(0, 0, 0, 0.52) !important;",
      "  pointer-events: none !important;",
      "  user-select: none !important;",
      "  -webkit-user-select: none !important;",
      "  white-space: nowrap !important;",
      "  z-index: 3 !important;",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function isTargetImage(img) {
    if (!img || img.tagName !== "IMG") return false;
    if (img.closest("#dana-lightbox") || img.closest("header") || img.closest("#empty-hero")) return false;
    const src = img.getAttribute("src") || img.currentSrc || "";
    if (!src) return false;
    if (/^https?:\/\/image\.pollinations\.ai\//i.test(src)) return true;
    if (img.dataset.danaWmTarget === "1" || img.dataset.danaCanvasWm === "1") return true;
    if (img.closest(".dana-img-wrap, .dana-img-frame, .dana-img-card, #image-gallery, #image-preview-box")) return true;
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
    const br = window.getComputedStyle ? window.getComputedStyle(img).borderRadius : "";
    if (br && br !== "0px") frame.style.borderRadius = br;
    parent.insertBefore(frame, img);
    frame.appendChild(img);
    return frame;
  }

  function lockWatermarkInsideImage(img) {
    if (!isTargetImage(img)) return;
    const frame = ensureFrame(img);
    if (!frame) return;

    const card = img.closest(".dana-img-card, .space-y-2, #image-preview-box") || frame.parentElement;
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

    for (let i = 1; i < insideWms.length; i += 1) {
      insideWms[i].remove();
    }

    let wm = insideWms[0];
    if (!wm) {
      wm = document.createElement("span");
      wm.className = WM_CLASS;
      wm.textContent = "Dana ai";
      frame.appendChild(wm);
    } else {
      wm.className = WM_CLASS;
      if (!wm.textContent || !wm.textContent.trim()) {
        wm.textContent = "Dana ai";
      }
      if (wm.parentElement !== frame) {
        frame.appendChild(wm);
      }
    }
  }

  function scanImages(root) {
    if (isPatching) return;
    isPatching = true;
    try {
      injectStyles();
      const scope = root && root.querySelectorAll ? root : document;
      const imgs = scope.querySelectorAll("img");
      for (let i = 0; i < imgs.length; i += 1) {
        lockWatermarkInsideImage(imgs[i]);
      }
      if (root && root.tagName === "IMG") {
        lockWatermarkInsideImage(root);
      }
    } finally {
      isPatching = false;
    }
  }

  function init() {
    scanImages(document);
    if (typeof MutationObserver !== "function" || !document.body) return;
    const observer = new MutationObserver((mutations) => {
      if (isPatching) return;
      let shouldScan = false;
      for (let i = 0; i < mutations.length; i += 1) {
        const m = mutations[i];
        if (m.type === "attributes" || (m.addedNodes && m.addedNodes.length > 0)) {
          shouldScan = true;
          break;
        }
      }
      if (shouldScan) scanImages(document);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "data-dana-canvas-wm"]
    });
  }

  window.DanaPatchWatermark = {
    scan: () => scanImages(document),
    lock: lockWatermarkInsideImage
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
