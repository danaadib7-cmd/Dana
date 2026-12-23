(() => {
  "use strict";

  // 1) Guard against duplicate loading
  if (window.__danaFixV7Loaded) return;
  window.__danaFixV7Loaded = true;

  // 2) Safe 6-state dots helper (idempotent)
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

  // 3) Lightweight header & layout guard (doesn't break existing routes)
  function polishHeaderAndLayout() {
    const header = document.querySelector("header, .dana-header, #app-header");
    if (header) {
      header.classList.add("dana-header-ready");
    }
    document.body.classList.add("dana-ui-patched");
  }

  // 4) Safe hook wrappers for optional globals if present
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
    polishHeaderAndLayout();
    wrapOptionalGlobals();
    setDanaDotsState("idle");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  // Expose minimal API for debugging & V7 patch compatibility
  window.danaUnifiedPatchV7 = Object.freeze({
    version: "7.0-isolated",
    setDotsState: setDanaDotsState,
    refresh: init
  });
})();
