(() => {
  const DEFAULT_WORKER_URL = "https://dana-ai.dlrba.workers.dev";
  const STORAGE = {
    workerUrl: "dana_worker_url",
    adminToken: "dana_admin_token",
    ownerPin: "dana_owner_pin",
    isOwner: "dana_is_owner",
    privateMode: "dana_private_mode",
    provider: "dana_provider",
    model: "dana_model",
    mode: "dana_mode",
    history: "dana_chat_history_v1"
  };

  let abortController = null;
  let pendingAttachment = null;
  let brandTapCount = 0;
  let brandTapTimer = null;
  let recognition = null;
  let swRegistration = null;

  const state = {
    workerUrl: getLS(STORAGE.workerUrl) || DEFAULT_WORKER_URL,
    adminToken: getLS(STORAGE.adminToken) || "",
    ownerPin: getLS(STORAGE.ownerPin) || "admin",
    isOwner: getLS(STORAGE.isOwner) === "1",
    privateMode: getLS(STORAGE.privateMode) === "1",
    provider: getLS(STORAGE.provider) || "gemini",
    model: getLS(STORAGE.model) || "gemini-3.8-flash",
    mode: getLS(STORAGE.mode) || "Fast",
    activeTab: "chat",
    busy: false,
    history: loadHistory()
  };

  function getLS(k) {
    try { return localStorage.getItem(k) || ""; } catch { return ""; }
  }
  function setLS(k, v) {
    try { localStorage.setItem(k, v); } catch {}
  }
  const $ = (id) => document.getElementById(id);

  function loadHistory() {
    try {
      const p = JSON.parse(getLS(STORAGE.history) || "[]");
      return Array.isArray(p) ? p : [];
    } catch { return []; }
  }
  function saveHistory() {
    if (!state.privateMode) setLS(STORAGE.history, JSON.stringify(state.history.slice(-40)));
  }

  function applyOwnerUI() {
    const show = state.isOwner;
    document.querySelectorAll(".owner-only").forEach((el) => {
      el.style.display = show ? "flex" : "none";
    });
    const badge = $("owner-badge");
    if (badge) badge.style.display = show ? "inline-flex" : "none";
  }

  function syncSettings() {
    if ($("worker-url")) $("worker-url").value = state.workerUrl;
    if ($("admin-token")) $("admin-token").value = state.adminToken;
  }

  function updateQuota(rem, adm) {
    const el = $("quota-badge");
    if (el) el.textContent = adm === "1" ? "∞ Admin" : (rem || "--");
  }

  function appendMsg(role, text) {
    const hero = $("empty-hero");
    if (hero) hero.style.display = "none";
    const box = $("messages-container");
    if (!box) return null;
    const d = document.createElement("div");
    d.className = "rounded-2xl p-3.5 border border-white/10 text-sm whitespace-pre-wrap " +
      (role === "user" ? "bg-white/5 mr-8" : "bg-[#12161f] ml-4");
    d.textContent = text;
    box.appendChild(d);
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    return d;
  }

  window.switchTab = (tab) => {
    if (["terminal", "settings"].includes(tab) && !state.isOwner) {
      state.isOwner = true;
      setLS(STORAGE.isOwner, "1");
      applyOwnerUI();
    }
    state.activeTab = tab;
    ["chat", "terminal", "image", "music", "settings"].forEach((t) => {
      const sec = $("tab-" + t);
      if (!sec) return;
      const on = t === tab;
      sec.classList.toggle("hidden", !on);
      sec.style.display = on ? (t === "chat" ? "flex" : "block") : "none";
    });
    const comp = $("composer");
    if (comp) comp.style.display = tab === "chat" ? "block" : "none";
    if (tab === "settings") syncSettings();
  };

  window.handleBrandTap = () => {
    brandTapCount += 1;
    clearTimeout(brandTapTimer);
    brandTapTimer = setTimeout(() => { brandTapCount = 0; }, 1400);
    if (brandTapCount >= 3) {
      brandTapCount = 0;
      state.isOwner = true;
      setLS(STORAGE.isOwner, "1");
      applyOwnerUI();
      window.switchTab("settings");
    }
  };

  window.saveOwnerSettings = () => {
    state.workerUrl = ($("worker-url")?.value || DEFAULT_WORKER_URL).trim().replace(/\/+$/, "");
    state.adminToken = ($("admin-token")?.value || "").trim();
    const pin = ($("owner-pin")?.value || "").trim();
    if (pin) state.ownerPin = pin;
    setLS(STORAGE.workerUrl, state.workerUrl);
    setLS(STORAGE.adminToken, state.adminToken);
    setLS(STORAGE.ownerPin, state.ownerPin);
    state.isOwner = true;
    setLS(STORAGE.isOwner, "1");
    applyOwnerUI();
    updateQuota("", state.adminToken ? "1" : "0");
    alert("تنظیمات ذخیره شد.");
  };

  window.logoutOwner = () => {
    state.isOwner = false;
    setLS(STORAGE.isOwner, "0");
    applyOwnerUI();
    window.switchTab("chat");
  };

  window.togglePrivateMode = () => {
    state.privateMode = !state.privateMode;
    setLS(STORAGE.privateMode, state.privateMode ? "1" : "0");
    if ($("private-label")) $("private-label").textContent = state.privateMode ? "خصوصی روشن" : "خصوصی";
  };

  window.openHistoryDrawer = () => {
    const d = $("history-drawer");
    if (d) { d.classList.remove("hidden"); d.style.display = "flex"; window.renderHistoryList(); }
  };
  window.closeHistoryDrawer = () => {
    const d = $("history-drawer");
    if (d) { d.classList.add("hidden"); d.style.display = "none"; }
  };
  window.renderHistoryList = () => {
    const list = $("history-list");
    if (!list) return;
    const q = ($("history-search")?.value || "").trim().toLowerCase();
    const items = state.history.filter((m) => (m.text || "").toLowerCase().includes(q));
    list.innerHTML = items.length
      ? items.slice(-20).reverse().map((m) => `<div class="p-2 rounded bg-white/5">${(m.text || "").slice(0, 80)}</div>`).join("")
      : '<div class="text-white/40 text-center py-4">خالی است</div>';
  };

  window.startNewChat = () => {
    state.history = [];
    saveHistory();
    if ($("messages-container")) $("messages-container").innerHTML = "";
    if ($("empty-hero")) $("empty-hero").style.display = "flex";
    window.switchTab("chat");
  };

  window.openModeSheet = () => {
    const m = $("mode-sheet");
    if (m) { m.classList.remove("hidden"); m.style.display = "flex"; }
  };
  window.closeModeSheet = () => {
    const m = $("mode-sheet");
    if (m) { m.classList.add("hidden"); m.style.display = "none"; }
  };
  window.setModel = (provider, model, mode) => {
    state.provider = provider;
    state.model = model;
    state.mode = mode;
    setLS(STORAGE.provider, provider);
    setLS(STORAGE.model, model);
    setLS(STORAGE.mode, mode);
    if ($("mode-label")) $("mode-label").textContent = mode;
    window.closeModeSheet();
  };

  window.quickAction = (kind) => {
    const inp = $("chat-input");
    if (!inp) return;
    inp.value = kind === "image" ? "یک پرامپت تصویر بنویس: " : "یک اپ تک‌فایله HTML/CSS/JS بساز: ";
    inp.focus();
  };

  window.clearAttachment = () => {
    pendingAttachment = null;
    if ($("file-input")) $("file-input").value = "";
    $("attachment-pill")?.classList.add("hidden");
  };
  window.handleFileUpload = async (e) => {
    const f = e.target?.files?.[0];
    if (!f) return;
    const txt = await f.text().catch(() => "");
    pendingAttachment = { name: f.name, content: txt.slice(0, 12000) };
    if ($("attachment-name")) $("attachment-name").textContent = f.name;
    $("attachment-pill")?.classList.remove("hidden");
  };

  window.toggleVoiceInput = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return alert("پشتیبانی نمی‌شود.");
    if (recognition) { recognition.stop(); recognition = null; return; }
    recognition = new SR();
    recognition.lang = "fa-IR";
    recognition.onresult = (ev) => {
      const t = ev.results?.[0]?.[0]?.transcript || "";
      if ($("chat-input") && t) $("chat-input").value += ($("chat-input").value ? " " : "") + t;
    };
    recognition.start();
  };

  window.stopGeneration = () => abortController?.abort();
  window.closePreviewModal = () => {
    const m = $("preview-modal");
    if (m) { m.classList.add("hidden"); m.style.display = "none"; }
  };

  window.sendMessage = async () => {
    const inp = $("chat-input");
    const raw = (inp?.value || "").trim();
    if ((!raw && !pendingAttachment) || state.busy) return;
    state.busy = true;
    const prompt = pendingAttachment
      ? `${raw}\n\n[ضمیمه: ${pendingAttachment.name}]\n${pendingAttachment.content}`
      : raw;
    appendMsg("user", raw || pendingAttachment.name);
    state.history.push({ role: "user", text: prompt });
    saveHistory();
    window.clearAttachment();
    if (inp) inp.value = "";
    const botEl = appendMsg("assistant", "...");
    $("send-btn")?.classList.add("hidden");
    $("stop-btn")?.classList.remove("hidden");
    abortController = new AbortController();
    const headers = { "Content-Type": "application/json" };
    if (state.adminToken) headers["X-Admin-Token"] = state.adminToken;
    try {
      const res = await fetch(state.workerUrl, {
        method: "POST",
        headers,
        signal: abortController.signal,
        body: JSON.stringify({
          prompt,
          provider: state.provider,
          model: state.model,
          mode: state.mode,
          stream: true,
          lang: "fa"
        })
      });
      updateQuota(res.headers.get("X-Quota-Remaining"), res.headers.get("X-Admin-Verified"));
      if (!res.ok) {
        if (botEl) botEl.textContent = `خطای سرور (${res.status})`;
        return;
      }
      const txt = await res.text();
      if (botEl) botEl.textContent = txt || "پاسخ خالی بود.";
      state.history.push({ role: "assistant", text: txt });
      saveHistory();
    } catch (err) {
      if (botEl) botEl.textContent = "خطای شبکه: " + (err?.message || "Failed to fetch");
    } finally {
      state.busy = false;
      abortController = null;
      $("stop-btn")?.classList.add("hidden");
      $("send-btn")?.classList.remove("hidden");
    }
  };

  window.applySwUpdate = () => swRegistration?.waiting?.postMessage({ type: "SKIP_WAITING" });

  document.addEventListener("DOMContentLoaded", () => {
    try { window.lucide?.createIcons(); } catch {}
    applyOwnerUI();
    syncSettings();
    if ($("mode-label")) $("mode-label").textContent = state.mode;
    updateQuota("", state.adminToken ? "1" : "0");
    window.switchTab("chat");
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").then((r) => { swRegistration = r; }).catch(() => {});
    }
  });
})();
