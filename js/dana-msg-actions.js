(() => {
  const STORAGE_KEY = "dana_saved_messages_v1";
  const HISTORY_KEY = "dana_chat_history_v1";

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
        border-top: 1px solid rgba(255, 255, 255, 0.14);
        position: relative;
        z-index: 20;
      }
      .assistant-message, .ai-message, [data-role='assistant'], [data-role='user'] {
        -webkit-user-select: text !important;
        user-select: text !important;
        -webkit-touch-callout: default !important;
      }
      .dana-act-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        color: #ffffff !important;
        border-radius: 9px !important;
        padding: 5px 10px !important;
        font-size: 11px !important;
        font-weight: 600 !important;
        cursor: pointer;
        line-height: 1.3;
        border: 1px solid rgba(255, 255, 255, 0.22) !important;
      }
      .dana-icon-only {
        padding: 5px 9px !important;
        font-size: 13px !important;
      }
      .dana-btn-copy { background: linear-gradient(135deg, #2563eb, #1d4ed8) !important; }
      .dana-btn-share { background: linear-gradient(135deg, #0d9488, #0f766e) !important; }
      .dana-btn-save { background: linear-gradient(135deg, #d97706, #b45309) !important; }
      .dana-btn-publish { background: linear-gradient(135deg, #7c3aed, #6d28d9) !important; }
      .dana-btn-reload { background: linear-gradient(135deg, #0284c7, #0369a1) !important; }
      .dana-btn-append { background: linear-gradient(135deg, #16a34a, #15803d) !important; }
      .dana-btn-fix { background: linear-gradient(135deg, #e11d48, #be123c) !important; }
      .dana-btn-more { background: linear-gradient(135deg, #334155, #1e293b) !important; }

      .dana-more-menu {
        position: fixed;
        background: #0f172a;
        border: 1px solid #475569;
        border-radius: 12px;
        padding: 6px;
        display: none;
        flex-direction: column;
        gap: 4px;
        min-width: 220px;
        z-index: 100000;
        box-shadow: 0 14px 32px rgba(0, 0, 0, 0.65);
      }
      .dana-more-menu.open { display: flex; }
      .dana-more-menu button {
        background: transparent !important;
        color: #f8fafc !important;
        border: 0 !important;
        text-align: right;
        padding: 9px 12px;
        border-radius: 8px;
        font-size: 12px;
        cursor: pointer;
      }
      .dana-more-menu button:hover { background: #1e293b !important; }
      .dana-danger-item { color: #fca5a5 !important; }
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

  function deleteMessageFromStorage(text) {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      const filtered = raw.filter((item) => String(item?.text || "").trim() !== text.trim());
      localStorage.setItem(HISTORY_KEY, JSON.stringify(filtered));
    } catch {}
  }

  function clearAllHistory() {
    localStorage.removeItem(HISTORY_KEY);
    if (caches && caches.keys) {
      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
    }
    location.reload();
  }

  function closeAllMenus() {
    document.querySelectorAll(".dana-more-menu.open").forEach((m) => m.classList.remove("open"));
  }

  function attachActions(messageEl) {
    if (!(messageEl instanceof HTMLElement)) return;
    if (messageEl.dataset.danaActionsAttached === "1") return;
    if (messageEl.closest("header, nav, #mode-sheet, #history-drawer, #msg-menu, #danaCanvasModal, form")) return;
    if (messageEl.querySelector(".dana-dots")) return;

    const rawText = (messageEl.dataset.rawText || messageEl.innerText || "").trim();
    if (rawText.length < 2) return;

    const isUser = messageEl.dataset.role === "user";

    injectStyles();
    messageEl.querySelectorAll(".dana-msg-actions").forEach((el) => el.remove());
    messageEl.dataset.danaActionsAttached = "1";

    const bar = document.createElement("div");
    bar.className = "dana-msg-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "dana-act-btn dana-btn-copy";
    copyBtn.innerHTML = "📋 <span>کپی</span>";
    copyBtn.onclick = async (e) => {
      e.stopPropagation();
      const ok = await copyText(rawText);
      copyBtn.innerHTML = ok ? "✅ <span>کپی شد</span>" : "⚠️ <span>خطا</span>";
      setTimeout(() => (copyBtn.innerHTML = "📋 <span>کپی</span>"), 1500);
    };

    if (isUser) {
      // فقط زیر پیام کاربر: آیکن ادامه پیام و آیکن ریلود (بدون متن)
      const appendBtn = document.createElement("button");
      appendBtn.type = "button";
      appendBtn.className = "dana-act-btn dana-btn-append dana-icon-only";
      appendBtn.title = "ادامه پیام";
      appendBtn.innerHTML = "➕";
      appendBtn.onclick = (e) => {
        e.stopPropagation();
        const inp = document.getElementById("chat-input") || document.querySelector("textarea");
        if (inp) {
          inp.value = `${rawText} `;
          inp.focus();
        }
      };

      const reloadBtn = document.createElement("button");
      reloadBtn.type = "button";
      reloadBtn.className = "dana-act-btn dana-btn-reload dana-icon-only";
      reloadBtn.title = "ارسال مجدد (ریلود)";
      reloadBtn.innerHTML = "🔄";
      reloadBtn.onclick = (e) => {
        e.stopPropagation();
        const inp = document.getElementById("chat-input") || document.querySelector("textarea");
        if (inp && typeof window.sendMessage === "function") {
          inp.value = rawText;
          window.sendMessage();
        }
      };

      bar.append(copyBtn, appendBtn, reloadBtn);
      messageEl.appendChild(bar);
      return;
    }

    // زیر پاسخ هوش مصنوعی: بدون دکمه‌های ادامه پیام و ریلود
    const fixBtn = document.createElement("button");
    fixBtn.type = "button";
    fixBtn.className = "dana-act-btn dana-btn-fix";
    fixBtn.innerHTML = "🛠️ <span>رفع معایب</span>";
    fixBtn.onclick = (e) => {
      e.stopPropagation();
      const inp = document.getElementById("chat-input") || document.querySelector("textarea");
      if (inp && typeof window.sendMessage === "function") {
        inp.value = `متن یا کد زیر را بررسی و مقایسه کن، تمام معایب و خطاها را خودکار برطرف کن و نسخه نهاییِ بی‌نقص را تحویل بده:\n\n${rawText}`;
        window.sendMessage();
      }
    };

    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.className = "dana-act-btn dana-btn-share";
    shareBtn.innerHTML = "🔗 <span>اشتراک</span>";
    shareBtn.onclick = async (e) => {
      e.stopPropagation();
      if (navigator.share) {
        await navigator.share({ title: "Dana AI", text: rawText }).catch(() => {});
      } else {
        await copyText(rawText);
        shareBtn.innerHTML = "✅ <span>کپی شد</span>";
        setTimeout(() => (shareBtn.innerHTML = "🔗 <span>اشتراک</span>"), 1500);
      }
    };

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "dana-act-btn dana-btn-save";
    saveBtn.innerHTML = "💾 <span>ذخیره</span>";
    saveBtn.onclick = (e) => {
      e.stopPropagation();
      saveMessage(rawText);
      saveBtn.innerHTML = "✅ <span>ذخیره شد</span>";
      setTimeout(() => (saveBtn.innerHTML = "💾 <span>ذخیره</span>"), 1500);
    };

    const publishBtn = document.createElement("button");
    publishBtn.type = "button";
    publishBtn.className = "dana-act-btn dana-btn-publish";
    publishBtn.innerHTML = "🚀 <span>انتشار</span>";
    publishBtn.onclick = async (e) => {
      e.stopPropagation();
      await copyText(rawText);
      if (navigator.share) {
        await navigator.share({ title: "انتشار از Dana AI", text: rawText }).catch(() => {});
      } else {
        publishBtn.innerHTML = "✅ <span>آماده شد</span>";
        setTimeout(() => (publishBtn.innerHTML = "🚀 <span>انتشار</span>"), 1500);
      }
    };

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "dana-act-btn dana-btn-more";
    moreBtn.innerHTML = "⋮";

    const menu = document.createElement("div");
    menu.className = "dana-more-menu";

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.textContent = "📄 دانلود فایل TXT";
    dlBtn.onclick = (e) => {
      e.stopPropagation();
      downloadMessage(rawText);
      closeAllMenus();
    };

    const refreshAppBtn = document.createElement("button");
    refreshAppBtn.type = "button";
    refreshAppBtn.textContent = "🔁 رفرش و بروزرسانی برنامه";
    refreshAppBtn.onclick = (e) => {
      e.stopPropagation();
      if (window.caches && caches.keys) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
      }
      location.reload();
    };

    const savedListBtn = document.createElement("button");
    savedListBtn.type = "button";
    savedListBtn.textContent = "🗂️ تعداد ذخیره‌شده‌ها";
    savedListBtn.onclick = (e) => {
      e.stopPropagation();
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      savedListBtn.textContent = `🗂️ ذخیره‌شده‌ها: ${list.length}`;
      setTimeout(() => (savedListBtn.textContent = "🗂️ تعداد ذخیره‌شده‌ها"), 2000);
    };

    const delOneBtn = document.createElement("button");
    delOneBtn.type = "button";
    delOneBtn.className = "dana-danger-item";
    delOneBtn.textContent = "🗑️ حذف این پیام";
    delOneBtn.onclick = (e) => {
      e.stopPropagation();
      deleteMessageFromStorage(rawText);
      messageEl.remove();
      closeAllMenus();
    };

    const clearAllBtn = document.createElement("button");
    clearAllBtn.type = "button";
    clearAllBtn.className = "dana-danger-item";
    clearAllBtn.textContent = "♻️ پاک‌سازی کل تاریخچه و رفرش";
    clearAllBtn.onclick = (e) => {
      e.stopPropagation();
      clearAllHistory();
    };

    menu.append(dlBtn, refreshAppBtn, savedListBtn, delOneBtn, clearAllBtn);
    document.body.appendChild(menu);

    const toggleMenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const wasOpen = menu.classList.contains("open");
      closeAllMenus();
      if (!wasOpen) {
        const rect = moreBtn.getBoundingClientRect();
        menu.style.left = "16px";
        menu.style.right = "auto";
        menu.style.top = "auto";
        menu.style.bottom = `${Math.max(16, window.innerHeight - rect.top + 8)}px`;
        menu.classList.add("open");
      }
    };

    moreBtn.addEventListener("click", toggleMenu);
    moreBtn.addEventListener("touchend", toggleMenu, { passive: false });

    bar.append(copyBtn, fixBtn, shareBtn, saveBtn, publishBtn, moreBtn);
    messageEl.appendChild(bar);
  }

  function scanMessages() {
    const candidates = document.querySelectorAll(
      ".assistant-message, .ai-message, [data-role='assistant'], [data-role='user']"
    );
    candidates.forEach((el) => attachActions(el));
  }

  document.addEventListener("click", closeAllMenus);
  window.addEventListener("scroll", closeAllMenus, true);

  window.DanaAttachMessageActions = attachActions;
  window.DanaClearHistoryAndReload = clearAllHistory;

  window.addEventListener("DOMContentLoaded", () => {
    injectStyles();
    scanMessages();
    const obs = new MutationObserver((mutations) => {
      const hasNewMsg = mutations.some((m) =>
        Array.from(m.addedNodes || []).some(
          (n) => n instanceof HTMLElement && !n.classList?.contains("dana-msg-actions")
        )
      );
      if (!hasNewMsg) return;
      clearTimeout(window.__danaScanTimer);
      window.__danaScanTimer = setTimeout(scanMessages, 350);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
