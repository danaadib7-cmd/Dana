;(() => {
  if (window.__danaCleanModule) return;
  window.__danaCleanModule = true;

  const style = document.createElement("style");
  style.id = "dana-clean-module-style";
  style.textContent = `
    .dana-wm-frame, .dana-img-wrap {
      position: relative !important;
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
      overflow: hidden !important;
      border-radius: 16px !important;
      box-sizing: border-box !important;
    }
    .dana-wm-frame img, .dana-img-wrap img, #messages-container img, #tab-image img {
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
      max-height: 58vh !important;
      height: auto !important;
      object-fit: contain !important;
      cursor: zoom-in !important;
      box-sizing: border-box !important;
    }
    .dana-wm-tag, .dana-wm-classic, .dana-wm-neon, .dana-wm-minimal,
    .dana-img-watermark, .dana-wm-badge, [class*="watermark"], [class*="wm-"] {
      position: absolute !important;
      right: 10px !important;
      bottom: 8px !important;
      left: auto !important;
      top: auto !important;
      z-index: 25 !important;
      pointer-events: none !important;
      background: none !important;
      background-color: transparent !important;
      background-image: none !important;
      border: 0 !important;
      outline: 0 !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      padding: 0 !important;
      border-radius: 0 !important;
      color: rgba(255, 255, 255, 0.96) !important;
      font-size: 13px !important;
      font-weight: 900 !important;
      letter-spacing: 0.6px !important;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 1), 0 0 10px rgba(0, 0, 0, 0.95) !important;
    }
    .dana-user-del-wrap, .dana-user-del-row { display: none !important; }
    .dana-del-inline {
      display: inline-flex !important;
      align-items: center !important;
      gap: 4px !important;
      padding: 5px 11px !important;
      border-radius: 10px !important;
      font-size: 11px !important;
      font-weight: 700 !important;
      color: #fecdd3 !important;
      background: rgba(190, 18, 60, 0.28) !important;
      border: 1.5px solid #f43f5e !important;
      cursor: pointer !important;
    }
    #dana-lb-final {
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
      display: none;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 12px;
      background: rgba(2, 6, 23, 0.96);
      padding: 16px;
      box-sizing: border-box !important;
    }
    #dana-lb-final.open { display: flex !important; }
    #dana-lb-final img {
      max-width: 94vw !important;
      max-height: 78vh !important;
      width: auto !important;
      height: auto !important;
      border-radius: 16px !important;
      object-fit: contain !important;
    }
    #dana-lb-close {
      position: fixed !important;
      top: 16px !important;
      left: 16px !important;
      width: 42px !important;
      height: 42px !important;
      border-radius: 9999px !important;
      background: #e11d48 !important;
      color: #fff !important;
      border: 0 !important;
      font-size: 22px !important;
      cursor: pointer !important;
      z-index: 2147483647 !important;
    }
  `;
  
/* dana-wm-inside-frame */
style.textContent += `
  .dana-wm-frame, .dana-img-wrap { position: relative !important; overflow: hidden !important; }
  .dana-wm-frame .dana-wm-tag,
  .dana-wm-frame .dana-wm-classic,
  .dana-wm-frame .dana-wm-neon,
  .dana-wm-frame .dana-wm-minimal,
  .dana-wm-frame .dana-img-watermark,
  .dana-wm-frame .dana-wm-badge,
  .dana-wm-frame [class*="watermark"],
  .dana-wm-frame [class*="wm-"] {
    position: absolute !important;
    right: 12px !important;
    bottom: 10px !important;
    left: auto !important;
    top: auto !important;
    margin: 0 !important;
    background: none !important;
    border: 0 !important;
    box-shadow: none !important;
    pointer-events: none !important;
    z-index: 5 !important;
  }
`;
document.head?.appendChild(style);

  function ensureLb() {
    if (document.getElementById("dana-lb-final")) return;
    const box = document.createElement("div");
    box.id = "dana-lb-final";
    box.innerHTML = `<button id="dana-lb-close" type="button" aria-label="بستن">×</button><img alt="نمایش کامل" />`;
    box.addEventListener("click", (e) => {
      if (e.target === box || e.target.id === "dana-lb-close") box.classList.remove("open");
    });
    document.body?.appendChild(box);
  }

  function syncUi() {
    ensureLb();

    document.querySelectorAll('[data-role="user"], .dana-user-bubble').forEach((msg) => {
      msg.querySelectorAll(".dana-user-del-wrap, .dana-user-del-row").forEach((x) => x.remove());
      const btns = [...msg.querySelectorAll(".dana-del-inline")];
      btns.slice(1).forEach((x) => x.remove());
      if (!btns.length) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dana-del-inline";
        b.textContent = "🗑 حذف";
        b.onclick = (e) => {
          e.stopPropagation();
          const next = msg.nextElementSibling;
          if (next && !next.matches('[data-role="user"], .dana-user-bubble')) next.remove();
          msg.remove();
        };
        const bar = [...msg.querySelectorAll("div")].find(
          (d) => d.children.length >= 2 && /کپی/.test(d.textContent || "")
        );
        (bar || msg).appendChild(b);
      }
    });

    document.querySelectorAll("img").forEach((img) => {
      if (img.closest("#dana-lb-final") || img.closest("#empty-hero")) return;
      if (img.dataset.danaLbReady !== "1") {
        img.dataset.danaLbReady = "1";
        img.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          ensureLb();
          const box = document.getElementById("dana-lb-final");
          const target = box?.querySelector("img");
          if (box && target) {
            target.src = img.currentSrc || img.src;
            box.classList.add("open");
          }
        }, true);
      }
    });

    document.querySelectorAll('.dana-wm-tag, .dana-img-watermark, .dana-wm-badge, [class*="watermark"]').forEach((el) => {
      if (el.classList?.contains("dana-wm-frame")) return;
      el.style.setProperty("background", "none", "important");
      el.style.setProperty("border", "none", "important");
      el.style.setProperty("box-shadow", "none", "important");
      el.style.setProperty("padding", "0", "important");
    });
  }

  const obs = new MutationObserver(syncUi);
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true });
    syncUi();
  }
})();
