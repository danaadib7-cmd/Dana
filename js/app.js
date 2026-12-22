// تنظیمات اصلی برنامه Dana AI
// اگر آدرس Cloudflare Worker خودت چیز دیگری است، فقط این خط را عوض کن
const DEFAULT_WORKER_URL = "https://dana-ai-worker.danaadib7.workers.dev";
const STORAGE_KEYS = {
  workerUrl: "dana_worker_url",
  adminToken: "dana_admin_token",
  history: "dana_chat_history_v1",
  model: "dana_selected_model",
  provider: "dana_selected_provider"
};

let currentModel = localStorage.getItem(STORAGE_KEYS.model) || "gemini-3.8-flash";
let currentProvider = localStorage.getItem(STORAGE_KEYS.provider) || "gemini";
let chatHistory = [];

// دریافت آدرس Worker از localStorage یا مقدار پیش‌فرض
function getWorkerUrl() {
  return (localStorage.getItem(STORAGE_KEYS.workerUrl) || DEFAULT_WORKER_URL).trim();
}

// دریافت توکن ادمین (در صورت وجود)
function getAdminToken() {
  return (localStorage.getItem(STORAGE_KEYS.adminToken) || "").trim();
}

// پیدا کردن کانتینر پیام‌ها در index.html
function getChatContainer() {
  return (
    document.getElementById("chat-messages") ||
    document.getElementById("messages") ||
    document.getElementById("chat-container") ||
    document.querySelector(".messages") ||
    document.querySelector(".chat-container") ||
    document.querySelector("main") ||
    document.body
  );
}

// پیدا کردن ورودی متن پیام در index.html
function getChatInput() {
  return (
    document.getElementById("chat-input") ||
    document.getElementById("user-input") ||
    document.getElementById("prompt-input") ||
    document.querySelector("textarea") ||
    document.querySelector("input[type='text']")
  );
}

// اسکرول خودکار به پایین چت
function scrollToBottom() {
  const box = getChatContainer();
  if (box) {
    box.scrollTop = box.scrollHeight;
  }
}

// ساخت حباب پیام در صفحه
function addMessage(role, text, save = true) {
  const container = getChatContainer();
  const el = document.createElement("div");

  el.className = `msg message bubble ${role === "user" ? "user-message" : "assistant-message ai-message"}`;
  el.dataset.role = role;
  el.dataset.rawText = String(text || "");

  el.style.whiteSpace = "pre-wrap";
  el.style.padding = "12px 14px";
  el.style.margin = "10px 0";
  el.style.borderRadius = "14px";
  el.style.maxWidth = "92%";
  el.style.lineHeight = "1.7";

  if (role === "user") {
    el.style.alignSelf = "flex-start";
    el.style.marginRight = "auto";
    el.style.background = "#1e293b";
    el.style.border = "1px solid rgba(148, 163, 184, 0.35)";
  } else {
    el.style.alignSelf = "flex-end";
    el.style.marginLeft = "auto";
    el.style.background = "#14181f";
    el.style.border = "1px solid rgba(255, 255, 255, 0.14)";
  }

  const content = document.createElement("div");
  content.className = "msg-text";
  content.textContent = String(text || "");
  el.appendChild(content);

  container.appendChild(el);
  scrollToBottom();

  // اتصال دکمه‌های کپی، اشتراک‌گذاری، ذخیره، انتشار و سه‌نقطه
  if (role === "assistant" && typeof window.DanaAttachMessageActions === "function") {
    window.DanaAttachMessageActions(el);
  }

  if (save) {
    chatHistory.push({ role, type: "text", text: String(text || ""), time: Date.now() });
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(chatHistory.slice(-100)));
    } catch {
      // اگر حافظه پر بود خطا ندهد
    }
  }

  return el;
}

// ساخت حباب نمایش تصویر تولیدشده
function addImageMessage(imageUrl, promptText, save = true) {
  const container = getChatContainer();
  const el = document.createElement("div");
  el.className = "msg message bubble assistant-message ai-message";
  el.dataset.role = "assistant";
  el.dataset.rawText = promptText || "تصویر تولیدشده توسط Dana AI";

  el.style.padding = "12px";
  el.style.margin = "10px 0";
  el.style.borderRadius = "14px";
  el.style.maxWidth = "92%";
  el.style.background = "#14181f";
  el.style.border = "1px solid rgba(255, 255, 255, 0.14)";

  const img = document.createElement("img");
  img.src = imageUrl;
  img.alt = promptText || "Generated Image";
  img.style.width = "100%";
  img.style.maxWidth = "512px";
  img.style.borderRadius = "10px";
  img.style.display = "block";

  const caption = document.createElement("div");
  caption.textContent = promptText || "";
  caption.style.fontSize = "12px";
  caption.style.opacity = "0.8";
  caption.style.marginTop = "8px";

  const dl = document.createElement("a");
  dl.href = imageUrl;
  dl.download = `dana-image-${Date.now()}.png`;
  dl.textContent = "دانلود تصویر";
  dl.style.display = "inline-block";
  dl.style.marginTop = "8px";
  dl.style.padding = "6px 12px";
  dl.style.borderRadius = "8px";
  dl.style.background = "#2563eb";
  dl.style.color = "#fff";
  dl.style.textDecoration = "none";
  dl.style.fontSize = "12px";

  el.append(img, caption, dl);
  container.appendChild(el);
  scrollToBottom();

  if (save) {
    chatHistory.push({
      role: "assistant",
      type: "image",
      imageUrl,
      text: promptText || "",
      time: Date.now()
    });
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(chatHistory.slice(-50)));
    } catch {
      // تصاویر Base64 ممکن است از سهمیه localStorage بزرگ‌تر شوند
    }
  }

  return el;
}

// بررسی می‌کند آیا پیام کاربر درخواست ساخت تصویر است یا نه
function parseImageIntent(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;

  const prefixRegex =
    /^(?:لطفاً\s+|لطفا\s+)?(?:یک\s+)?(?:پرامپت\s+)?(?:تصویر|عکس|بنر|پوستر|لوگو|نقاشی)\s*(?:بنویس|بساز|بکش|طراحی کن|درست کن|ایجاد کن)?\s*[:\-–—]?\s*/i;

  const isImageKeyword =
    /(?:^|\s)(?:عکس\s+بساز|تصویر\s+بساز|بنر\s+بساز|ایجاد\s+تصویر|ساخت\s+تصویر|پوستر\s+بساز|لوگو\s+بساز|generate\s+image|create\s+image|draw\s+|make\s+an?\s+image)/i.test(
      text
    ) || /^یک\s+پرامپت\s+تصویر/i.test(text);

  if (!isImageKeyword) return null;

  const cleanPrompt = text.replace(prefixRegex, "").trim();
  return cleanPrompt || text;
}

// ارسال مستقیم درخواست تصویر به Cloudflare Worker
async function sendImageRequestToWorker(workerUrl, prompt) {
  const headers = { "Content-Type": "application/json" };
  const token = getAdminToken();
  if (token) headers["X-Admin-Token"] = token;

  const res = await fetch(workerUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: "image",
      prompt
    })
  });

  const raw = await res.text();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    data = { error: raw };
  }

  if (!res.ok || !data.imageUrl) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }

  return data.imageUrl;
}

// پردازش خودکار درخواست تصویر
async function handleSendWithAutoImage(rawInput, workerUrl) {
  const imagePrompt = parseImageIntent(rawInput);
  if (!imagePrompt) return false;

  const loadingEl = addMessage("assistant", "در حال ساخت تصویر...", false);
  try {
    const imageUrl = await sendImageRequestToWorker(workerUrl, imagePrompt);
    loadingEl.remove();
    addImageMessage(imageUrl, imagePrompt);
  } catch (err) {
    loadingEl.querySelector(".msg-text").textContent =
      `خطای ساخت تصویر: ${err?.message || err}`;
  }
  return true;
}

// تابع اصلی ارسال پیام (متصل به دکمه ارسال در index.html)
async function sendMessage(customText) {
  const input = getChatInput();
  const text = String(customText !== undefined ? customText : input?.value || "").trim();
  if (!text) return;

  if (customText === undefined && input) {
    input.value = "";
  }

  addMessage("user", text);

  const workerUrl = getWorkerUrl();

  // ۱. اگر دستور ساخت تصویر بود، مستقیم به action: "image" برود
  const handledAsImage = await handleSendWithAutoImage(text, workerUrl);
  if (handledAsImage) return;

  // ۲. در غیر این صورت، ارسال چت متنی معمولی
  const loadingEl = addMessage("assistant", "در حال فکر کردن...", false);

  try {
    const headers = { "Content-Type": "application/json" };
    const token = getAdminToken();
    if (token) headers["X-Admin-Token"] = token;

    const res = await fetch(workerUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "chat",
        provider: currentProvider,
        model: currentModel,
        lang: "fa",
        prompt: text
      })
    });

    const reply = await res.text();
    loadingEl.remove();

    if (!res.ok) {
      let errMsg = reply;
      try {
        const parsed = JSON.parse(reply);
        errMsg = parsed.error || reply;
      } catch {
        // متن خام را نشان بده
      }
      addMessage("assistant", `خطای سرور (${res.status}): ${errMsg}`);
      return;
    }

    addMessage("assistant", reply || "پاسخی دریافت نشد.");
  } catch (err) {
    loadingEl.remove();
    addMessage("assistant", `خطای اتصال: ${err?.message || err}`);
  }
}

// توابع کمکی که ممکن است در onclickهای index.html صدا زده شوند
window.sendMessage = sendMessage;

window.setModel = function (provider, model, label) {
  currentProvider = provider || "gemini";
  currentModel = model || "gemini-3.8-flash";
  localStorage.setItem(STORAGE_KEYS.provider, currentProvider);
  localStorage.setItem(STORAGE_KEYS.model, currentModel);
  if (typeof window.closeModeSheet === "function") window.closeModeSheet();
  addMessage("assistant", `مدل فعال تغییر کرد به: ${label || currentModel}`, false);
};

window.closeModeSheet = function () {
  const sheet = document.getElementById("mode-sheet");
  if (sheet) sheet.classList.add("hidden");
};

window.openModeSheet = function () {
  const sheet = document.getElementById("mode-sheet");
  if (sheet) sheet.classList.remove("hidden");
};

window.renderHistoryList = function (query = "") {
  const listEl = document.getElementById("history-list");
  if (!listEl) return;
  const q = String(query || "").trim().toLowerCase();
  listEl.innerHTML = "";
  const items = chatHistory.filter((m) =>
    !q || String(m.text || "").toLowerCase().includes(q)
  );
  if (!items.length) {
    listEl.textContent = "موردی یافت نشد.";
    return;
  }
  items.slice().reverse().forEach((m) => {
    const row = document.createElement("div");
    row.style.padding = "8px";
    row.style.borderBottom = "1px solid rgba(255,255,255,0.1)";
    row.style.fontSize = "12px";
    row.textContent = `${m.role === "user" ? "شما" : "Dana"}: ${(m.text || "").slice(0, 80)}`;
    listEl.appendChild(row);
  });
};

// بازیابی تاریخچه و اتصال کلید Enter در ورودی چت
window.addEventListener("DOMContentLoaded", () => {
  try {
    chatHistory = JSON.parse(localStorage.getItem(STORAGE_KEYS.history) || "[]");
  } catch {
    chatHistory = [];
  }

  chatHistory.forEach((item) => {
    if (item.type === "image" && item.imageUrl) {
      addImageMessage(item.imageUrl, item.text, false);
    } else if (item.text) {
      addMessage(item.role || "assistant", item.text, false);
    }
  });

  const input = getChatInput();
  if (input) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
  }
});
