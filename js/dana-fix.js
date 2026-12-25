(() => {
  "use strict";

  if (window.__danaFixLoaded) return;
  window.__danaFixLoaded = true;

  const DEFAULT_LABEL = "Dana ai";
  const DEFAULT_BOTTOM_CROP_RATIO = 0.075;
  const MIN_HEIGHT_FOR_CROP = 200;

  function isPollinationsUrl(rawUrl) {
    return /^https?:\/\/image\.pollinations\.ai\//i.test(String(rawUrl || "").trim());
  }

  function cleanImageUrl(rawUrl) {
    const str = String(rawUrl || "").trim();
    if (!isPollinationsUrl(str)) return str;
    try {
      const u = new URL(str);
      u.searchParams.set("nologo", "true");
      if (!u.searchParams.has("private")) u.searchParams.set("private", "true");
      return u.toString();
    } catch {
      return str.indexOf("nologo=") !== -1 ? str : str + (str.indexOf("?") !== -1 ? "&" : "?") + "nologo=true";
    }
  }

  function drawWatermark(source, options) {
    const opts = options && typeof options === "object" ? options : {};
    const label = String(opts.label || DEFAULT_LABEL);
    const position = opts.position === "left" ? "left" : "right";
    const srcW = Number(source.naturalWidth || source.width || 0);
    const srcH = Number(source.naturalHeight || source.height || 0);
    if (!srcW || !srcH) return { canvas: null, dataUrl: null };

    const cropEnabled = opts.cropBottom !== false;
    const requestedRatio = typeof opts.cropBottomRatio === "number"
      ? opts.cropBottomRatio
      : DEFAULT_BOTTOM_CROP_RATIO;
    const safeRatio = cropEnabled && srcH >= MIN_HEIGHT_FOR_CROP
      ? Math.max(0, Math.min(0.12, requestedRatio))
      : 0;

    const cropPx = Math.round(srcH * safeRatio);
    const drawH = Math.max(1, srcH - cropPx);

    const canvas = document.createElement("canvas");
    canvas.width = srcW;
    canvas.height = drawH;

    const ctx = canvas.getContext("2d");
    if (!ctx) return { canvas: null, dataUrl: null };

    ctx.drawImage(source, 0, 0, srcW, drawH, 0, 0, srcW, drawH);

    const fontSize = Math.max(14, Math.round(Math.min(srcW, drawH) * 0.032));
    const padX = Math.round(fontSize * 0.85);
    const padY = Math.round(fontSize * 0.65);

    ctx.save();
    ctx.font = "700 " + fontSize + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.textBaseline = "bottom";
    ctx.textAlign = position === "left" ? "left" : "right";
    ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.66)";
    ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.36));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
    const x = position === "left" ? padX : srcW - padX;
    const y = drawH - padY;
    ctx.fillText(label, x, y);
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

  function removeOverlayWatermarks(img) {
    const frame = img && img.parentElement;
    if (!frame) return;
    frame.querySelectorAll(".dana-img-watermark, .dana-wm, [data-dana-wm]").forEach((el) => el.remove());
  }

  function updateDownloadLink(img, newHref) {
    if (!img || !newHref) return;
    const container =
      img.closest(".dana-img-card, .dana-hydrated-img-card, .space-y-2, #image-preview-box") ||
      (img.parentElement && img.parentElement.parentElement);
    if (!container) return;
    container.querySelectorAll("a[download], a.dana-img-dl, a.dana-img-action-btn").forEach((a) => {
      const href = a.getAttribute("href") || "";
      if (isPollinationsUrl(href) || /^data:image\//i.test(href)) {
        a.href = newHref;
        a.setAttribute("download", "dana-image.png");
      }
    });
  }

  function applyCleanProcessing(img) {
    if (!img || img.tagName !== "IMG") return;
    if (img.dataset.danaFixState === "done" || img.dataset.danaFixState === "processing") return;
    const rawSrc = img.getAttribute("src") || "";
    if (!isPollinationsUrl(rawSrc)) return;

    const cleanedSrc = cleanImageUrl(rawSrc);
    img.dataset.danaWmTarget = "1";
    img.dataset.danaFixState = "processing";

    if (cleanedSrc !== rawSrc) {
      img.removeAttribute("crossorigin");
      img.src = cleanedSrc;
    }

    const probe = new Image();
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      const result = drawWatermark(probe, {
        label: DEFAULT_LABEL,
        cropBottom: true,
        cropBottomRatio: DEFAULT_BOTTOM_CROP_RATIO
      });
      img.dataset.danaFixState = "done";
      if (result && result.dataUrl) {
        img.dataset.danaCanvasWm = "1";
        img.removeAttribute("data-dana-css-crop");
        removeOverlayWatermarks(img);
        img.src = result.dataUrl;
        updateDownloadLink(img, result.dataUrl);
      } else {
        img.setAttribute("data-dana-css-crop", "1");
      }
      if (window.DanaPatchWatermark && typeof window.DanaPatchWatermark.lock === "function") {
        window.DanaPatchWatermark.lock(img);
      }
    };
    probe.onerror = () => {
      img.dataset.danaFixState = "done";
      img.setAttribute("data-dana-css-crop", "1");
      if (window.DanaPatchWatermark && typeof window.DanaPatchWatermark.lock === "function") {
        window.DanaPatchWatermark.lock(img);
      }
    };
    probe.src = cleanedSrc;
  }

  function scanAndFix(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const imgs = scope.querySelectorAll("img");
    for (let i = 0; i < imgs.length; i += 1) {
      applyCleanProcessing(imgs[i]);
    }
  }

  function init() {
    scanAndFix(document);
    if (typeof MutationObserver !== "function" || !document.body) return;
    const observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i += 1) {
        const m = mutations[i];
        if (m.addedNodes && m.addedNodes.length > 0) {
          for (let j = 0; j < m.addedNodes.length; j += 1) {
            const node = m.addedNodes[j];
            if (node && node.nodeType === 1) {
              if (node.tagName === "IMG") applyCleanProcessing(node);
              else scanAndFix(node);
            }
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.drawWatermark = drawWatermark;
  window.DanaFixImage = {
    cleanImageUrl,
    drawWatermark,
    processImage: applyCleanProcessing,
    scan: () => scanAndFix(document)
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
