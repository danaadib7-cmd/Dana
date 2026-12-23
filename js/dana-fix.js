(() => {
  "use strict";
  if (window.__danaFixV73Loaded) return;
  window.__danaFixV73Loaded = true;

  const STATES = ["idle", "connecting", "thinking", "streaming", "done", "error"];
  const HIDDEN_LABELS = ["ایجاد تصویر", "اپ بسازید"];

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
    const targets = document.querySelectorAll("button, a, [role='button'], input, textarea, select");
    targets.forEach((el) => {
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (HIDDEN_LABELS.includes(txt)) {
        el.setAttribute("data-dana-hidden-action", "1");
        return;
      }
      el.removeAttribute("inert");
      el.removeAttribute("aria-disabled");
      if (el.tagName === "BUTTON" && el.dataset.danaManualDisabled !== "1") {
        if (el.id === "send-btn" && !el.dataset.danaBusyLock) el.disabled = false;
      }
      el.style.pointerEvents = "auto";
    });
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
    window.addEventListener("scroll", toggle, { passive: true });
    setInterval(toggle, 600);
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

  // Real image generation with Dana ai watermark via free Pollinations + Canvas fallback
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

  function init() {
    unlockControls();
    ensureDotsElements();
    ensureScrollDownButton();
    attachMessageActionBars();
  }

  const mo = new MutationObserver(() => {
    unlockControls();
    ensureDotsElements();
    attachMessageActionBars();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      init();
      mo.observe(document.body, { childList: true, subtree: true });
    }, { once: true });
  } else {
    init();
    mo.observe(document.body, { childList: true, subtree: true });
  }

  window.danaUnifiedPatchV7 = Object.freeze({
    version: "7.3-isolated",
    setDotsState,
    unlockControls,
    generateDanaImage,
    refresh: init
  });
})();
