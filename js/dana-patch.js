(() => {
  "use strict";
  if (window.__danaUnicornPatchLoaded) return;
  window.__danaUnicornPatchLoaded = true;

  const UNICORN_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style="flex:0 0 auto">' +
    '<path fill="currentColor" d="M20.8 4.2l-2.4 2.1c-.9-.9-2.2-1.5-3.7-1.6L16.3 2l-2.6 2.5C10.5 4.8 7.8 6.9 6.6 10l-3.4 4.1 2.7 1.1-.8 4.8h2.6l.7-3.6 2.4.7 1.2 2.9h2.5l-1-3.4c2.8-1.1 4.9-3.5 5.6-6.5l1.6-1.3-.9-1.8 2.6-2.4z"/>' +
    "</svg>";

  const style = document.createElement("style");
  style.id = "dana-unicorn-badge-style";
  style.textContent = `
    .dana-img-watermark, .dana-wm, .dana-wm-tag, [data-dana-wm] { display: none !important; }
    .dana-unicorn-badge {
      position: absolute; right: 10px; bottom: 10px; z-index: 12;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 9px; border-radius: 999px;
      background: rgba(10, 14, 24, 0.72); color: #fff;
      font-size: 12px; font-weight: 600; backdrop-filter: blur(6px);
      pointer-events: none;
    }
    .dana-rate-note {
      margin-top: 8px; padding: 8px 10px; border-radius: 10px;
      background: rgba(245, 158, 11, 0.14); color: #fde68a; font-size: 12px;
    }
  `;
  document.head.appendChild(style);

  const isRateLimitText = (root) => {
    const t = (root && root.innerText) || "";
    return /free limit reached|45 seconds|enter\.pollinations\.ai/i.test(t);
  };

  const buildFallbackUrls = (prompt, seed) => {
    const p = encodeURIComponent(prompt || "high quality artwork");
    const s = seed || Math.floor(Math.random() * 900000 + 100000);
    return [
      `https://image.pollinations.ai/prompt/${p}?width=1024&height=1024&seed=${s}&nologo=true&model=flux`,
      `https://image.pollinations.ai/prompt/${p}?width=1024&height=1024&seed=${s + 17}&nologo=true&model=turbo`
    ];
  };

  const attachBadge = (container) => {
    if (!container || isRateLimitText(container)) return;
    if (getComputedStyle(container).position === "static") {
      container.style.position = "relative";
    }
    let badge = container.querySelector(".dana-unicorn-badge");
    if (!badge) {
      badge = document.createElement("div");
      badge.className = "dana-unicorn-badge";
      badge.innerHTML = `${UNICORN_SVG}<span>Dana ai</span>`;
      container.appendChild(badge);
    }
  };

  const wireImage = (img) => {
    if (!img || img.dataset.danaWired === "1") return;
    img.dataset.danaWired = "1";
    const card = img.closest(".dana-img-card, .dana-img-wrap, .dana-img-frame, #image-preview-box") || img.parentElement;

    const tryNext = () => {
      let list = [];
      try { list = JSON.parse(img.dataset.danaFallbacks || "[]"); } catch (_) { list = []; }
      const idx = Number(img.dataset.danaFbIdx || "0");
      if (idx < list.length) {
        img.dataset.danaFbIdx = String(idx + 1);
        img.src = list[idx];
      } else if (card && !card.querySelector(".dana-rate-note")) {
        const note = document.createElement("div");
        note.className = "dana-rate-note";
        note.textContent = "سرویس رایگان تصویر موقتاً محدود شده است؛ چند ثانیه بعد دوباره تلاش کنید.";
        card.appendChild(note);
      }
    };

    const src = img.currentSrc || img.src || "";
    if (/image\.pollinations\.ai\/prompt\//i.test(src) && !img.dataset.danaFallbacks) {
      const m = src.match(/\/prompt\/([^?]+)/i);
      const prompt = m ? decodeURIComponent(m[1]) : "";
      const seedMatch = src.match(/seed=(\d+)/i);
      const seed = seedMatch ? Number(seedMatch[1]) : Date.now() % 100000;
      img.dataset.danaFallbacks = JSON.stringify(buildFallbackUrls(prompt, seed));
    }

    img.addEventListener("error", tryNext, { passive: true });
    img.addEventListener("load", () => {
      if (img.naturalWidth < 200 || (card && isRateLimitText(card))) {
        card && card.querySelectorAll(".dana-unicorn-badge").forEach((b) => b.remove());
        return;
      }
      if (card) attachBadge(card);
    });
  };

  const scan = (root = document) => {
    root.querySelectorAll("img").forEach(wireImage);
    const lb = document.getElementById("dana-patch-lightbox") || document.getElementById("dana-lightbox");
    if (lb) {
      const lbImg = lb.querySelector("img");
      if (lbImg) attachBadge(lbImg.parentElement || lb);
    }
  };

  document.addEventListener("click", (e) => {
    const img = e.target && e.target.closest ? e.target.closest("img") : null;
    if (!img) return;
    requestAnimationFrame(() => scan(document));
  }, true);

  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      m.addedNodes.forEach((n) => {
        if (n.nodeType === 1) scan(n);
      });
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => scan(document), { once: true });
  } else {
    scan(document);
  }
})();
