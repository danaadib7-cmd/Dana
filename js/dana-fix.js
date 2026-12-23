(() => {
  "use strict";
  if (window.__danaFixLightLoaded) return;
  window.__danaFixLightLoaded = true;

  const HIDDEN_LABELS = ["ایجاد تصویر", "اپ بسازید"];
  let timer = null;

  function applyLightFixes() {
    document.body.classList.add("dana-ui-patched");
    document.querySelectorAll("button, a, [role='button']").forEach((el) => {
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (HIDDEN_LABELS.includes(txt)) {
        el.setAttribute("data-dana-hidden-action", "1");
      }
      el.removeAttribute("inert");
      el.style.pointerEvents = "auto";
    });
    const sendBtn = document.querySelector("#send-btn, button[onclick*='sendMessage']");
    if (sendBtn && !sendBtn.dataset.danaBusyLock) {
      sendBtn.disabled = false;
      sendBtn.style.opacity = "1";
    }
  }

  function scheduleFix() {
    clearTimeout(timer);
    timer = setTimeout(applyLightFixes, 120);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyLightFixes, { once: true });
  } else {
    applyLightFixes();
  }

  const mo = new MutationObserver(scheduleFix);
  mo.observe(document.documentElement, { childList: true, subtree: true });

  window.danaUnifiedPatchV7 = Object.freeze({ version: "7.4-light", refresh: applyLightFixes });
})();
