(() => {
  "use strict";
  if (window.__danaFixV75Loaded) return;
  window.__danaFixV75Loaded = true;

  const STATES = ["idle", "connecting", "thinking", "streaming", "done", "error"];
  const HIDDEN_LABELS = ["ایجاد تصویر", "اپ بسازید"];
  let debounceTimer = null;
  let scrollTimer = null;

  function ensureDotsElements() {
    document.querySelectorAll(".dana-dots").forEach((box) => {
      if (box.children.length < 3) {
        box.innerHTML = "<span></span><span></span><span></span>";
      }
      if (!box.dataset.state) box.dataset.state = "idle";
    });
  }

  function setDotsState(state) {
    const safe = STATES.includes(state) ? state : "idle";
    ensureDotsElements();
    document.querySelectorAll(".dana-dots").forEach((box) => {
      box.dataset.state = safe;
      box.setAttribute("data-dana-state", safe);
    });
  }

  function unlockControls() {
    document.body.classList.add("dana-ui-patched", "dana-app-ready");
    const header = document.querySelector("header, .dana-header, #app-header");
    if (header) header.classList.add("dana-header-ready");

    const targets = document.querySelectorAll("button, a, [role='button'], input, textarea, select");
    targets.forEach((el) => {
      if (el.closest(".dana-msg-actions")) return;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (HIDDEN_LABELS.includes(txt)) {
        const target = el.closest("button, a, [role='button']") || el;
        target.setAttribute("data-dana-hidden-action", "1");
        return;
      }
      el.removeAttribute("inert");
      el.removeAttribute("aria-disabled");
      if (el.tagName === "BUTTON" && el.id === "send-btn" && !el.dataset.danaBusyLock) {
        el.disabled = false;
      }
      el.style.pointerEvents = "auto";
    });

    const plusBtn = Array.from(document.querySelectorAll("button, a")).find(
      (el) => (el.textContent || "").trim() === "+"
    );
    if (plusBtn) plusBtn.classList.add("dana-fab-safe");
  }

  function ensureScrollDownButton() {
    if (document.getElementById("dana-scroll-down-btn")) return;
    const btn = document.createElement("button");
    btn.id = "dana-scroll-down-btn";
    btn.type = "button";
    btn.title = "اسکرول به پایین";
    btn.setAttribute("aria-label", "اسکرول به پایین");
    btn.textContent = "↓";
    btn.addEventListener("click", () => {
      const container = document.querySelector("#messages, .chat-messages, main") || document.scrollingElement;
      if (container) {
        container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
      }
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    });
    document.body.appendChild(btn);

    const toggle = () => {
      const doc = document.documentElement;
      const dist = doc.scrollHeight - (window.scrollY + window.innerHeight);
      btn.classList.toggle("is-visible", dist > 180);
    };
    window.addEventListener("scroll", () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(toggle, 120);
    }, { passive: true });
    toggle();
  }

  function attachMessageActionBars() {
    const msgs = document.querySelectorAll("[data-role], .message, .chat-message, .msg");
    msgs.forEach((msg) => {
      if (msg.querySelector(".dana-msg-actions")) return;
      const roleAttr = (msg.getAttribute("data-role") || "").toLowerCase();
      const isUser = roleAttr.includes("user") || msg.classList.contains("user") || msg.classList.contains("is-user");

      const bar = document.createElement("div");
      bar.className = "dana-msg-actions";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.textContent = "کپی";
      copyBtn.onclick = () => {
        const text = (msg.innerText || "").replace(/کپی|ریلود|تکرار/g, "").trim();
        navigator.clipboard?.writeText(text).catch(() => {});
      };
      bar.appendChild(copyBtn);

      if (isUser) {
        const repeatBtn = document.createElement("button");
        repeatBtn.type = "button";
        repeatBtn.textContent = "تکرار";
        repeatBtn.onclick = () => {
          const text = (msg.innerText || "").replace(/کپی|ریلود|تکرار/g, "").trim();
          const input = document.querySelector("#prompt-input, textarea, input[type='text']");
          if (input) {
            input.value = text;
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
          if (typeof window.sendMessage === "function") window.sendMessage(text);
        };
        bar.appendChild(repeatBtn);
      } else {
        const reloadBtn = document.createElement("button");
        reloadBtn.type = "button";
        reloadBtn.textContent = "ریلود";
        reloadBtn.onclick = () => {
          if (typeof window.regenerateLastResponse === "function") {
            window.regenerateLastResponse();
          } else if (typeof window.sendMessage === "function") {
            window.sendMessage();
          }
        };
        bar.appendChild(reloadBtn);
      }

      msg.appendChild(bar);
    });
  }

  async function generateDanaImage(prompt, container) {
    setDotsState("connecting");
    const cleanPrompt = encodeURIComponent((prompt || "Persian modern architecture").trim());
    const url = `https://image.pollinations.ai/prompt/${cleanPrompt}?width=1024&height=1024&nologo=true`;

    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");

    const drawWatermark = () => {
      ctx.save();
      ctx.fillStyle = "rgba(2, 6, 23, 0.72)";
      ctx.fillRect(canvas.width - 210, canvas.height - 64, 190, 44);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Dana ai", canvas.width - 115, canvas.height - 42);
      ctx.restore();
    };

    try {
      setDotsState("streaming");
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    } catch (_) {
      const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
      grad.addColorStop(0, "#0f172a");
      grad.addColorStop(0.5, "#0e7490");
      grad.addColorStop(1, "#6d28d9");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 36px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(prompt || "Dana ai Image", 512, 512);
    }

    drawWatermark();
    setDotsState("done");

    const dataUrl = canvas.toDataURL("image/png");
    if (container) {
      const wrap = document.createElement("div");
      wrap.style.cssText = "margin-top:10px;display:flex;flex-direction:column;gap:8px;max-width:420px;";
      const outImg = document.createElement("img");
      outImg.src = dataUrl;
      outImg.alt = "Dana ai";
      outImg.style.cssText = "width:100%;border-radius:12px;border:1px solid rgba(255,255,255,.15);";
      const dl = document.createElement("a");
      dl.href = dataUrl;
      dl.download = "dana-ai-image.png";
      dl.textContent = "دانلود تصویر (Dana ai)";
      dl.style.cssText = "display:inline-block;padding:8px 12px;border-radius:8px;background:#06b6d4;color:#04131a;font-weight:700;text-decoration:none;width:fit-content;";
      wrap.append(outImg, dl);
      container.appendChild(wrap);
    }
    return dataUrl;
  }

  function wrapOptionalGlobals() {
    if (typeof window.showToast === "function" && !window.showToast.__danaWrapped) {
      const origToast = window.showToast;
      const wrappedToast = function (msg, ...rest) {
        if (typeof msg === "string" && /error|خطا|fail/i.test(msg)) setDotsState("error");
        return origToast.apply(this, [msg, ...rest]);
      };
      wrappedToast.__danaWrapped = true;
      window.showToast = wrappedToast;
    }
    if (typeof window.toggleAdmin !== "function" && typeof window.openAdmin === "function") {
      window.toggleAdmin = () => window.openAdmin();
    }
  }

  function runAll() {
    unlockControls();
    ensureDotsElements();
    ensureScrollDownButton();
    attachMessageActionBars();
    wrapOptionalGlobals();
  }

  function scheduleRun() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runAll, 160);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      runAll();
      const mo = new MutationObserver(scheduleRun);
      mo.observe(document.body, { childList: true, subtree: true });
    }, { once: true });
  } else {
    runAll();
    const mo = new MutationObserver(scheduleRun);
    mo.observe(document.body, { childList: true, subtree: true });
  }

  window.danaUnifiedPatchV7 = Object.freeze({
    version: "7.5-full-isolated",
    setDotsState,
    unlockControls,
    generateDanaImage,
    refresh: runAll
  });
})();
(() => {
  if (window.__danaUiBridgeV78) return;
  window.__danaUiBridgeV78 = true;

  function repairChromeUi() {
    const sendBtn = document.getElementById("send-btn");
    if (sendBtn && !sendBtn.dataset.danaBusyLock) {
      sendBtn.disabled = false;
      sendBtn.removeAttribute("aria-disabled");
      sendBtn.style.pointerEvents = "auto";
      sendBtn.style.opacity = "1";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", repairChromeUi, { once: true });
  } else {
    repairChromeUi();
  }
  setTimeout(repairChromeUi, 300);
  setInterval(repairChromeUi, 8000);
})();
// === DANA_SAFE_GLOBALS_V82 ===
(() => {
  const DEFAULT_WORKER = "https://dana-ai.dlrba.workers.dev";
  if (typeof window.sendMessage !== "function") {
    window.sendMessage = async function fallbackSendMessage() {
      const input =
        document.getElementById("prompt-input") ||
        document.querySelector("textarea") ||
        document.querySelector("input");
      const textVal = (input && input.value ? input.value : "").trim();
      if (!textVal) return;

      const box =
        document.getElementById("messages") ||
        document.querySelector("[data-messages]") ||
        document.querySelector("main") ||
        document.body;

      const userDiv = document.createElement("div");
      userDiv.style.cssText =
        "margin:8px;padding:10px 12px;border-radius:12px;background:#164e63;color:#ecfeff;white-space:pre-wrap;";
      userDiv.textContent = textVal;
      box.appendChild(userDiv);
      if (input) input.value = "";

      const botDiv = document.createElement("div");
      botDiv.style.cssText =
        "margin:8px;padding:10px 12px;border-radius:12px;background:#1f2937;color:#f9fafb;white-space:pre-wrap;";
      botDiv.textContent = "در حال دریافت پاسخ...";
      box.appendChild(botDiv);

      try {
        const workerUrl = (localStorage.getItem("dana_worker_url") || DEFAULT_WORKER).replace(/\/+$/, "");
        const res = await fetch(workerUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: textVal, stream: false, lang: "fa" })
        });
        const raw = await res.text();
        botDiv.textContent = res.ok
          ? (raw || "پاسخ خالی")
          : ("خطای سرور (" + res.status + "): " + raw.slice(0, 200));
      } catch (e) {
        botDiv.textContent = "خطای شبکه/اتصال: " + (e && e.message ? e.message : e);
      }
    };
  }
})();
// === DANA_AUTO_HEAL_V83 ===
(() => {
  if (window.__danaAutoHealV83) return;
  window.__danaAutoHealV83 = true;

  const DEFAULT_WORKER = "https://dana-ai.dlrba.workers.dev";

  function showBanner(msg) {
    try {
      let el = document.getElementById("dana-err-banner");
      if (!el) {
        el = document.createElement("div");
        el.id = "dana-err-banner";
        el.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#450a0a;color:#fecaca;border:1px solid #f87171;padding:8px 10px;border-radius:10px;font-size:11px;direction:ltr;text-align:left;max-height:110px;overflow:auto;";
        document.body.appendChild(el);
      }
      el.textContent = String(msg).slice(0, 400);
    } catch (_) {}
  }

  window.addEventListener("error", (e) => {
    showBanner("ERR: " + (e.message || "") + " @ " + (e.filename || "").split("/").pop() + ":" + (e.lineno || 0));
  });
  window.addEventListener("unhandledrejection", (e) => {
    showBanner("PROMISE: " + (e.reason && (e.reason.message || e.reason) || "reject"));
  });

  if (typeof window.switchTab !== "function") {
    window.switchTab = function(tab) {
      document.querySelectorAll("[data-tab-panel], .tab-panel, [id^='panel-']").forEach((p) => {
        p.classList.toggle("hidden", !p.id.endsWith("-" + tab) && p.dataset.tabPanel !== tab);
      });
      document.querySelectorAll("[onclick*='switchTab']").forEach((b) => {
        const active = (b.getAttribute("onclick") || "").includes("'" + tab + "'");
        b.classList.toggle("ring-1", active);
      });
    };
  }

  if (typeof window.openModeSheet !== "function") {
    window.openModeSheet = function() {
      const m = document.getElementById("mode-sheet") || document.querySelector("[data-mode-sheet]");
      if (m) m.classList.remove("hidden");
    };
  }
  if (typeof window.closeModeSheet !== "function") {
    window.closeModeSheet = function() {
      const m = document.getElementById("mode-sheet") || document.querySelector("[data-mode-sheet]");
      if (m) m.classList.add("hidden");
    };
  }
  if (typeof window.togglePrivateMode !== "function") {
    window.togglePrivateMode = function() {
      const cur = localStorage.getItem("dana_private_mode") === "1";
      localStorage.setItem("dana_private_mode", cur ? "0" : "1");
      const lbl = document.getElementById("private-label");
      if (lbl) lbl.textContent = cur ? "خصوصی" : "خصوصی روشن";
    };
  }
  if (typeof window.startNewChat !== "function") {
    window.startNewChat = function() {
      const box = document.getElementById("messages") || document.querySelector("[data-messages], main");
      if (box) box.innerHTML = "";
      const inp = document.getElementById("prompt-input") || document.querySelector("textarea, input[type='text']");
      if (inp) { inp.value = ""; inp.focus(); }
    };
  }
  if (typeof window.applySwUpdate !== "function") {
    window.applySwUpdate = function() {
      if (typeof window.danaCacheRepair === "function") window.danaCacheRepair(true);
      else location.reload();
    };
  }

  if (typeof window.sendMessage !== "function") {
    window.sendMessage = async function() {
      const inp = document.getElementById("prompt-input") || document.querySelector("textarea, input[type='text']");
      const text = (inp && inp.value ? inp.value : "").trim();
      if (!text) return;

      const box = document.getElementById("messages") || document.querySelector("[data-messages], main") || document.body;
      const u = document.createElement("div");
      u.style.cssText = "margin:8px;padding:10px 12px;border-radius:12px;background:#164e63;color:#ecfeff;white-space:pre-wrap;";
      u.textContent = text;
      box.appendChild(u);
      if (inp) inp.value = "";

      const b = document.createElement("div");
      b.style.cssText = "margin:8px;padding:10px 12px;border-radius:12px;background:#1f2937;color:#f9fafb;white-space:pre-wrap;";
      b.textContent = "در حال دریافت پاسخ...";
      box.appendChild(b);

      try {
        const url = (localStorage.getItem("dana_worker_url") || DEFAULT_WORKER).replace(/\/+$/, "");
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: text, stream: false, lang: "fa" })
        });
        const raw = await res.text();
        b.textContent = res.ok ? (raw || "پاسخ خالی") : ("خطای سرور (" + res.status + "): " + raw.slice(0, 200));
      } catch (err) {
        b.textContent = "خطای اتصال: " + (err && err.message ? err.message : err);
      }
    };
  }

  if (typeof window.toggleVoiceInput !== "function") {
    window.toggleVoiceInput = function() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const inp = document.getElementById("prompt-input") || document.querySelector("textarea, input[type='text']");
      if (!SR) { showBanner("مرورگر از تشخیص گفتار پشتیبانی نمی‌کند."); return; }
      const rec = new SR();
      rec.lang = "fa-IR";
      rec.onresult = (ev) => {
        const t = ev.results?.[0]?.[0]?.transcript || "";
        if (inp && t) inp.value = (inp.value ? inp.value + " " : "") + t;
      };
      rec.onerror = (ev) => showBanner("MIC: " + (ev.error || "error"));
      rec.start();
    };
  }

  function unlockControls() {
    const sendBtn = document.getElementById("send-btn");
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.removeAttribute("aria-disabled");
      sendBtn.style.pointerEvents = "auto";
      sendBtn.style.opacity = "1";
    }
    document.querySelectorAll("button[disabled]").forEach((btn) => {
      if (btn.id === "stop-btn") return;
      btn.disabled = false;
      btn.style.pointerEvents = "auto";
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", unlockControls, { once: true });
  } else {
    unlockControls();
  }
  setTimeout(unlockControls, 500);
})();

// === DANA_ROOT_FIX_V84 ===
(() => {
  if (window.__danaRootFixV84) return;
  window.__danaRootFixV84 = true;

  const WORKER_URL = "https://dana-ai.dlrba.workers.dev";

  function banner(msg) {
    try {
      let el = document.getElementById("dana-err-banner");
      if (!el) {
        el = document.createElement("div");
        el.id = "dana-err-banner";
        el.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#450a0a;color:#fecaca;border:1px solid #f87171;padding:8px 10px;border-radius:10px;font-size:11px;direction:ltr;text-align:left;max-height:110px;overflow:auto;";
        document.body.appendChild(el);
      }
      el.textContent = String(msg).slice(0, 400);
    } catch (_) {}
  }

  window.addEventListener("error", (e) => {
    banner("ERR: " + (e.message || "") + " @ " + (e.filename || "").split("/").pop() + ":" + (e.lineno || 0));
  });
  window.addEventListener("unhandledrejection", (e) => {
    banner("PROMISE: " + (e.reason && (e.reason.message || e.reason) || "reject"));
  });

  const stubs = {
    switchTab(tab) {
      document.querySelectorAll("[data-tab-panel], .tab-panel, [id^='panel-']").forEach((p) => {
        const match = p.id.endsWith("-" + tab) || p.dataset.tabPanel === tab;
        p.classList.toggle("hidden", !match);
      });
    },
    openModeSheet() {
      const m = document.getElementById("mode-sheet") || document.querySelector("[data-mode-sheet]");
      if (m) m.classList.remove("hidden");
    },
    closeModeSheet() {
      const m = document.getElementById("mode-sheet") || document.querySelector("[data-mode-sheet]");
      if (m) m.classList.add("hidden");
    },
    togglePrivateMode() {
      const cur = localStorage.getItem("dana_private_mode") === "1";
      localStorage.setItem("dana_private_mode", cur ? "0" : "1");
      const lbl = document.getElementById("private-label");
      if (lbl) lbl.textContent = cur ? "خصوصی" : "خصوصی روشن";
    },
    startNewChat() {
      const box = document.getElementById("messages") || document.querySelector("[data-messages], main");
      if (box) box.innerHTML = "";
      const inp = document.getElementById("chat-input") || document.getElementById("prompt-input") || document.querySelector("textarea");
      if (inp) { inp.value = ""; inp.focus(); }
    },
    applySwUpdate() {
      if (typeof window.danaCacheRepair === "function") window.danaCacheRepair(true);
      else location.reload();
    },
    toggleVoiceInput() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const inp = document.getElementById("chat-input") || document.getElementById("prompt-input") || document.querySelector("textarea");
      if (!SR) { banner("مرورگر از میکروفون پشتیبانی نمی‌کند."); return; }
      const rec = new SR();
      rec.lang = "fa-IR";
      rec.onresult = (ev) => {
        const t = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
        if (inp && t) inp.value = (inp.value ? inp.value + " " : "") + t;
      };
      rec.onerror = (ev) => banner("MIC: " + (ev.error || "error"));
      rec.start();
    },
    async sendMessage() {
      const inp = document.getElementById("chat-input") || document.getElementById("prompt-input") || document.querySelector("textarea");
      const text = (inp && inp.value ? inp.value : "").trim();
      if (!text) return;
      const box = document.getElementById("messages") || document.querySelector("[data-messages], main") || document.body;
      const u = document.createElement("div");
      u.style.cssText = "margin:8px;padding:10px 12px;border-radius:12px;background:#164e63;color:#ecfeff;white-space:pre-wrap;";
      u.textContent = text;
      box.appendChild(u);
      if (inp) inp.value = "";
      const b = document.createElement("div");
      b.style.cssText = "margin:8px;padding:10px 12px;border-radius:12px;background:#1f2937;color:#f9fafb;white-space:pre-wrap;";
      b.textContent = "در حال دریافت پاسخ...";
      box.appendChild(b);
      try {
        const url = (localStorage.getItem("dana_worker_url") || WORKER_URL).replace(/\/+$/, "");
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: text, stream: false, lang: "fa" })
        });
        const raw = await res.text();
        b.textContent = res.ok ? (raw || "پاسخ خالی") : ("خطای سرور (" + res.status + "): " + raw.slice(0, 200));
      } catch (err) {
        b.textContent = "خطای اتصال: " + (err && err.message ? err.message : err);
      }
    }
  };

  for (const [k, fn] of Object.entries(stubs)) {
    if (typeof window[k] !== "function") window[k] = fn;
  }

  function enableButtons() {
    const sendBtn = document.getElementById("send-btn");
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.removeAttribute("aria-disabled");
      sendBtn.style.pointerEvents = "auto";
      sendBtn.style.opacity = "1";
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enableButtons, { once: true });
  } else {
    enableButtons();
  }
})();
