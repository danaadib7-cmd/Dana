(() => {
  const STORAGE_KEY = "dana_saved_messages_v1";

  function injectStyles() {
    if (document.getElementById("danaMsgActionsStyle")) return;
    const style = document.createElement("style");
    style.id = "danaMsgActionsStyle";
    style.textContent = `
      .dana-msg-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px solid rgba(255, 255, 255, 0.12);
        position: relative;
        z-index: 10;
      }
      .dana-act-btn {
        background: rgba(30, 41, 59, 0.95) !important;
        color: #f1f5f9 !important;
        border: 1px solid rgba(148, 163, 184, 0.4) !important;
        border-radius: 8px !important;
        padding: 4px 10px !important;
        font-size: 11px !important;
        cursor: pointer;
        line-height: 1.4;
      }
      .dana-more-menu {
        position: absolute;
        bottom: 115%;
        right: 0;
        background: #0f172a;
        border: 1px solid #334155;
        border-radius: 10px;
        padding: 6px;
        display: none;
        flex-direction: column;
        gap: 4px;
        min-width: 170px;
        z-index: 9999;
        box-shadow: 0 10px 25px rgba(0, 0, 0, 0.5);
      }
      .dana-more-menu.open {
        display: flex;
      }
      .dana-more-menu button {
        background: transparent !important;
        color: #f8fafc !important;
        border: 0 !important;
        text-align: right;
        padding: 7px 10px;
        border-radius: 6px;
        font-size: 12px;
        cursor: pointer;
      }
      .dana-more-menu button:hover {
        background: #1e293b !important;
      }
    `;
    document.head.appendChild(style);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  }

  function saveMessage(text) {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    list.unshift({ id: Date.now(), text, savedAt: new Date().toISOString() });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 100)));
  }

  function downloadMessage(text) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dana-reply-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function attachActions(messageEl) {
    if (!(messageEl instanceof HTMLElement)) return;
    if (messageEl.querySelector(".dana-msg-actions")) return;
    if (messageEl.closest("header, nav, #mode-sheet, #history-drawer, #msg-menu, #danaCanvasModal, form")) return;

    const rawText = (messageEl.dataset.rawText || messageEl.innerText || "").trim();
    if (rawText.length < 2) return;

    injectStyles();

    const bar = document.createElement("div");
    bar.className = "dana-msg-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "dana-act-btn";
    copyBtn.textContent = "کپی";
    copyBtn.onclick = async (e) => {
      e.stopPropagation();
      const ok = await copyText(rawText);
      copyBtn.textContent = ok ? "کپی شد ✓" : "خطا";
      setTimeout(() => (copyBtn.textContent = "کپی"), 1500);
    };

    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.className = "dana-act-btn";
    shareBtn.textContent = "اشتراک‌گذاری";
    shareBtn.onclick = async (e) => {
      e.stopPropagation();
      if (navigator.share) {
        await navigator.share({ title: "Dana AI", text: rawText }).catch(() => {});
      } else {
        await copyText(rawText);
        shareBtn.textContent = "کپی شد ✓";
        setTimeout(() => (shareBtn.textContent = "اشتراک‌گذاری"), 1500);
      }
    };

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "dana-act-btn";
    saveBtn.textContent = "ذخیره";
    saveBtn.onclick = (e) => {
      e.stopPropagation();
      saveMessage(rawText);
      saveBtn.textContent = "ذخیره شد ✓";
      setTimeout(() => (saveBtn.textContent = "ذخیره"), 1500);
    };

    const publishBtn = document.createElement("button");
    publishBtn.type = "button";
    publishBtn.className = "dana-act-btn";
    publishBtn.textContent = "انتشار";
    publishBtn.onclick = async (e) => {
      e.stopPropagation();
      await copyText(rawText);
      if (navigator.share) {
        await navigator.share({ title: "انتشار از Dana AI", text: rawText }).catch(() => {});
      } else {
        publishBtn.textContent = "کپی شد ✓";
        setTimeout(() => (publishBtn.textContent = "انتشار"), 1500);
      }
    };

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "dana-act-btn";
    moreBtn.textContent = "⋮";

    const menu = document.createElement("div");
    menu.className = "dana-more-menu";

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.textContent = "دانلود فایل TXT";
    dlBtn.onclick = (e) => {
      e.stopPropagation();
      downloadMessage(rawText);
      menu.classList.remove("open");
    };

    const savedListBtn = document.createElement("button");
    savedListBtn.type = "button";
    savedListBtn.textContent = "تعداد ذخیره‌شده‌ها";
    savedListBtn.onclick = (e) => {
      e.stopPropagation();
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      savedListBtn.textContent = `ذخیره‌شده‌ها: ${list.length}`;
      setTimeout(() => (savedListBtn.textContent = "تعداد ذخیره‌شده‌ها"), 2000);
    };

    menu.append(dlBtn, savedListBtn);

    moreBtn.onclick = (e) => {
      e.stopPropagation();
      document.querySelectorAll(".dana-more-menu.open").forEach((m) => {
        if (m !== menu) m.classList.remove("open");
      });
      menu.classList.toggle("open");
    };

    bar.append(copyBtn, shareBtn, saveBtn, publishBtn, moreBtn, menu);
    messageEl.appendChild(bar);
  }

  function scanMessages() {
    const candidates = document.querySelectorAll(
      ".assistant-message, .ai-message, [data-role='assistant']"
    );
    candidates.forEach((el) => attachActions(el));
  }

  document.addEventListener("click", () => {
    document.querySelectorAll(".dana-more-menu.open").forEach((m) => m.classList.remove("open"));
  });

  window.DanaAttachMessageActions = attachActions;
  window.addEventListener("DOMContentLoaded", () => {
    injectStyles();
    scanMessages();
    const obs = new MutationObserver(() => {
      clearTimeout(window.__danaScanTimer);
      window.__danaScanTimer = setTimeout(scanMessages, 250);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
