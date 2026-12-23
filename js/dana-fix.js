(() => {
  "use strict";

  if (window.__danaFixV7Loaded) return;
  window.__danaFixV7Loaded = true;

  const DANA_DOTS_STATES = [
    "idle",
    "connecting",
    "thinking",
    "streaming",
    "done",
    "error"
  ];

  function setDanaDotsState(stateName) {
    const state = DANA_DOTS_STATES.includes(stateName) ? stateName : "idle";
    document.querySelectorAll(".dana-dots").forEach((el) => {
      el.dataset.state = state;
      el.setAttribute("data-dana-state", state);
    });
  }

  // 1) Remove "ایجاد تصویر" and "اپ بسازید" chips/buttons from screen safely
  function hideBlockedQuickActions() {
    const targets = ["ایجاد تصویر", "اپ بسازید"];
    const candidates = document.querySelectorAll("button, a, [role='button'], .dana-chip-card, .chip");
    candidates.forEach((el) => {
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (targets.includes(txt)) {
        el.dataset.danaHiddenAction = "1";
        el.style.setProperty("display", "none", "important");
        el.setAttribute("aria-hidden", "true");
      }
    });
  }

  // 2) Ensure app shell, buttons, tabs, and icons are interactive on load
  function activateAppControls() {
    document.body.classList.add("dana-ui-patched", "dana-app-ready");

    const header = document.querySelector("header, .dana-header, #app-header");
    if (header) header.classList.add("dana-header-ready");

    // Unlock any accidentally disabled core controls
    const selectors = [
      "#send-btn",
      "button[onclick*='sendMessage']",
      "button[onclick*='toggleVoiceInput']",
      "button[onclick*='switchTab']",
      "nav button",
      "header button"
    ];
    document.querySelectorAll(selectors.join(",")).forEach((btn) => {
      if (btn.dataset.danaHiddenAction === "1") return;
      if (btn.id === "send-btn" && btn.disabled && !btn.dataset.danaBusyLock) {
        btn.disabled = false;
      }
      btn.style.pointerEvents = "auto";
      btn.removeAttribute("inert");
    });

    // Fix floating "+" overlap if overlapping bottom controls
    const plusBtn = Array.from(document.querySelectorAll("button, a")).find(
      (el) => (el.textContent || "").trim() === "+"
    );
    if (plusBtn) {
      plusBtn.classList.add("dana-fab-safe");
    }
  }

  // 3) Safe wrappers for optional globals
  function wrapOptionalGlobals() {
    if (typeof window.showToast === "function" && !window.showToast.__danaWrapped) {
      const origToast = window.showToast;
      const wrappedToast = function (msg, ...rest) {
        if (typeof msg === "string" && /error|خطا|fail/i.test(msg)) {
          setDanaDotsState("error");
        }
        return origToast.apply(this, [msg, ...rest]);
      };
      wrappedToast.__danaWrapped = true;
      window.showToast = wrappedToast;
    }

    if (typeof window.toggleAdmin !== "function" && typeof window.openAdmin === "function") {
      window.toggleAdmin = () => window.openAdmin();
    }
  }

  function init() {
    activateAppControls();
    hideBlockedQuickActions();
    wrapOptionalGlobals();
    setDanaDotsState("idle");
  }

  // Watch dynamic DOM renders (hero chips / re-renders)
  const observer = new MutationObserver(() => {
    activateAppControls();
    hideBlockedQuickActions();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      init();
      observer.observe(document.body, { childList: true, subtree: true });
    }, { once: true });
  } else {
    init();
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.danaUnifiedPatchV7 = Object.freeze({
    version: "7.1-isolated",
    setDotsState: setDanaDotsState,
    refresh: init,
    hideBlockedQuickActions
  });
})();
