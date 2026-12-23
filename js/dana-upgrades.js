(() => {
  const PANEL_ID = "danaPlusSheet";
  const BACKDROP_ID = "danaPlusBackdrop";
  const MODAL_ID = "danaCanvasModal";

  function injectStyles() {
    if (document.getElementById("danaUpgradesStyle")) return;
    const st = document.createElement("style");
    st.id = "danaUpgradesStyle";
    st.textContent = `
      #${BACKDROP_ID} {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.72);
        backdrop-filter: blur(6px);
        z-index: 99990;
        display: none;
      }
      #${BACKDROP_ID}.open { display: block; }

      #${PANEL_ID} {
        position: fixed;
        left: 12px;
        right: 12px;
        bottom: 14px;
        max-width: 520px;
        margin: 0 auto;
        background: linear-gradient(180deg, #0f172a 0%, #0b1120 100%);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 22px;
        padding: 16px;
        z-index: 99995;
        color: #f8fafc;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75);
        display: none;
        direction: rtl;
        font-family: inherit;
      }
      #${PANEL_ID}.open { display: block; }

      .dana-plus-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }
      .dana-plus-title {
        font-size: 14px;
        font-weight: 700;
        color: #e2e8f0;
      }
      .dana-plus-close {
        background: rgba(255,255,255,0.08);
        color: #f8fafc;
        border: 0;
        border-radius: 9999px;
        width: 30px;
        height: 30px;
        cursor: pointer;
        font-size: 15px;
      }
      .dana-plus-sec-label {
        font-size: 11px;
        color: #94a3b8;
        margin: 10px 0 6px;
      }
      .dana-plus-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
      }
      .dana-plus-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .dana-tool-card {
        background: rgba(30, 41, 59, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 14px;
        padding: 10px 8px;
        color: #f8fafc;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        text-align: center;
      }
      .dana-tool-card:hover { background: rgba(51, 65, 85, 0.95); }
      .dana-tool-row {
        background: rgba(30, 41, 59, 0.72);
        border: 1px solid rgba(148, 163, 184, 0.18);
        border-radius: 12px;
        padding: 10px 12px;
        color: #f8fafc;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12px;
        text-align: right;
      }
      .dana-tool-row:hover { background: rgba(51, 65, 85, 0.92); }
      .dana-tool-sub {
        font-size: 10px;
        color: #94a3b8;
        display: block;
      }
      .dana-fab-plus {
        position: fixed;
        right: 14px;
        bottom: 78px;
        width: 44px;
        height: 44px;
        border-radius: 9999px;
        background: linear-gradient(135deg, #10b981, #06b6d4, #6366f1);
        color: #ffffff;
        border: 1px solid rgba(255,255,255,0.28);
        font-size: 24px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 10px 26px rgba(6, 182, 212, 0.35);
        z-index: 99980;
        cursor: pointer;
      }
      #${MODAL_ID} {
        position: fixed;
        inset: 14px;
        background: #0b1120;
        border: 1px solid rgba(148, 163, 184, 0.35);
        border-radius: 18px;
        z-index: 100020;
        display: none;
        flex-direction: column;
        overflow: hidden;
        direction: rtl;
      }
      #${MODAL_ID}.open { display: flex; }
      .dana-canvas-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 14px;
        background: #0f172a;
        border-bottom: 1px solid rgba(148, 163, 184, 0.2);
        color: #f8fafc;
        font-size: 13px;
      }
      .dana-canvas-body {
        flex: 1;
        display: grid;
        grid-template-columns: 1fr;
        background: #020617;
      }
      .dana-canvas-frame {
        width: 100%;
        height: 100%;
        border: 0;
        background: #ffffff;
      }
    `;
    document.head.appendChild(st);
  }

  function getChatInput() {
    return (
      document.getElementById("chat-input") ||
      document.querySelector("textarea") ||
      document.querySelector("input[type='text']")
    );
  }

  function fillPrompt(text, autoSend = false) {
    const inp = getChatInput();
    if (!inp) return;
    inp.value = text;
    inp.focus();
    closeSheet();
    if (autoSend && typeof window.sendMessage === "function") {
      window.sendMessage();
    }
  }

  function triggerFileInput(accept, capture) {
    let fi = document.getElementById("file-input");
    if (!fi) {
      fi = document.createElement("input");
      fi.type = "file";
      fi.id = "dana-temp-file";
      fi.style.display = "none";
      fi.addEventListener("change", (e) => {
        if (typeof window.handleFileUpload === "function") window.handleFileUpload(e);
      });
      document.body.appendChild(fi);
    }
    if (accept) fi.setAttribute("accept", accept);
    else fi.removeAttribute("accept");
    if (capture) fi.setAttribute("capture", capture);
    else fi.removeAttribute("capture");
    closeSheet();
    fi.click();
  }

  function openCanvasWithHtml(htmlCode) {
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement("div");
      modal.id = MODAL_ID;
      modal.innerHTML = `
        <div class="dana-canvas-head">
          <span>🚀 پیش‌نمایش زنده اپ (Canvas)</span>
          <div style="display:flex;gap:8px;">
            <button id="danaCanvasDownload" type="button" style="background:#0ea5e9;color:#fff;border:0;border-radius:8px;padding:4px 10px;font-size:11px;cursor:pointer;">دانلود HTML</button>
            <button id="danaCanvasClose" type="button" style="background:#334155;color:#fff;border:0;border-radius:8px;padding:4px 10px;font-size:11px;cursor:pointer;">بستن</button>
          </div>
        </div>
        <div class="dana-canvas-body">
          <iframe id="danaCanvasFrame" class="dana-canvas-frame"></iframe>
        </div>
      `;
      document.body.appendChild(modal);
      document.getElementById("danaCanvasClose").onclick = () => modal.classList.remove("open");
    }
    const frame = document.getElementById("danaCanvasFrame");
    frame.srcdoc = htmlCode;
    document.getElementById("danaCanvasDownload").onclick = () => {
      const blob = new Blob([htmlCode], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "dana-app.html";
      a.click();
      URL.revokeObjectURL(url);
    };
    modal.classList.add("open");
  }

  function openSheet() {
    document.getElementById(BACKDROP_ID)?.classList.add("open");
    document.getElementById(PANEL_ID)?.classList.add("open");
  }

  function closeSheet() {
    document.getElementById(BACKDROP_ID)?.classList.remove("open");
    document.getElementById(PANEL_ID)?.classList.remove("open");
  }

  function buildUI() {
    if (document.getElementById(PANEL_ID)) return;
    injectStyles();

    const backdrop = document.createElement("div");
    backdrop.id = BACKDROP_ID;
    backdrop.onclick = closeSheet;

    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="dana-plus-head">
        <span class="dana-plus-title">ابزارها و قابلیت‌های Dana AI</span>
        <button class="dana-plus-close" type="button" id="danaPlusCloseBtn">✕</button>
      </div>

      <div class="dana-plus-sec-label">افزودن فایل و رسانه</div>
      <div class="dana-plus-grid">
        <button class="dana-tool-card" type="button" data-action="camera">
          <span style="font-size:18px;">📷</span><span>دوربین</span>
        </button>
        <button class="dana-tool-card" type="button" data-action="gallery">
          <span style="font-size:18px;">🖼️</span><span>تصاویر</span>
        </button>
        <button class="dana-tool-card" type="button" data-action="files">
          <span style="font-size:18px;">📎</span><span>فایل‌ها</span>
        </button>
      </div>

      <div class="dana-plus-sec-label">ساخت تصویر، زیبایی و اپ</div>
      <div class="dana-plus-list">
        <button class="dana-tool-row" type="button" data-action="make-image">
          <div>
            <strong>🎨 ایجاد تصویر واقعی</strong>
            <span class="dana-tool-sub">بنر، پوستر، لوگو و تصویر حرفه‌ای</span>
          </div>
          <span>←</span>
        </button>
        <button class="dana-tool-row" type="button" data-action="beautify">
          <div>
            <strong>✨ جوان‌سازی و زیبایی تصویر</strong>
            <span class="dana-tool-sub">روتوش، شفاف‌سازی، نورپردازی و رفع نویز</span>
          </div>
          <span>←</span>
        </button>
        <button class="dana-tool-row" type="button" data-action="make-app">
          <div>
            <strong>🚀 ساخت اپ (Canvas زنده)</strong>
            <span class="dana-tool-sub">تولید اپ تک‌فایله HTML/CSS/JS با پیش‌نمایش و دانلود</span>
          </div>
          <span>←</span>
        </button>
        <button class="dana-tool-row" type="button" data-action="deep-research">
          <div>
            <strong>🔬 پژوهش عمیق (Deep Research)</strong>
            <span class="dana-tool-sub">تحلیل جامع و گزارش ساختاریافته</span>
          </div>
          <span>←</span>
        </button>
        <button class="dana-tool-row" type="button" data-action="guided-learning">
          <div>
            <strong>🎓 یادگیری هدایت‌شده</strong>
            <span class="dana-tool-sub">آموزش گام‌به‌گام با تمرین و مثال</span>
          </div>
          <span>←</span>
        </button>
        <button class="dana-tool-row" type="button" data-action="promo-kit">
          <div>
            <strong>📣 بنر و کلیپ تبلیغاتی گوگل پلی</strong>
            <span class="dana-tool-sub">متن تبلیغ، اسلاید معرفی و سناریوی ویدیوی کوتاه</span>
          </div>
          <span>←</span>
        </button>
      </div>
    `;

    document.body.append(backdrop, panel);
    document.getElementById("danaPlusCloseBtn").onclick = closeSheet;

    panel.querySelectorAll("[data-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.getAttribute("data-action");
        if (act === "camera") triggerFileInput("image/*", "environment");
        else if (act === "gallery") triggerFileInput("image/*", "");
        else if (act === "files") triggerFileInput("", "");
        else if (act === "make-image") {
          fillPrompt("تصویر بساز: ", false);
        } else if (act === "beautify") {
          fillPrompt(
            "عکس پیوست‌شده یا موضوع زیر را جوان‌سازی، روتوش طبیعی، شفاف‌سازی چهره و نورپردازی سینمایی کن و پرامپت دقیق ویرایش آن را بنویس: ",
            false
          );
        } else if (act === "make-app") {
          fillPrompt(
            "یک اپ تک‌فایله کامل HTML/CSS/JS با رابط کاربری فارسی و راست‌به‌چپ بساز برای: ",
            false
          );
        } else if (act === "deep-research") {
          fillPrompt("پژوهش عمیق و ساختاریافته انجام بده در مورد: ", false);
        } else if (act === "guided-learning") {
          fillPrompt("به‌صورت گام‌به‌گام و آموزشی مثل یک مربی به من یاد بده: ", false);
        } else if (act === "promo-kit") {
          fillPrompt(
            "برای اپلیکیشن من یک بنر تبلیغاتی گوگل پلی (تیتر، زیرتیتر، متن دکمه) و یک سناریوی ویدیوی ۳۰ ثانیه‌ای برای یوتیوب شورتس و اینستاگرام بنویس: ",
            false
          );
        }
      });
    });

    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "danaPlusFab";
    fab.className = "dana-fab-plus";
    fab.title = "ابزارها و منوی +";
    fab.textContent = "+";
    fab.onclick = openSheet;
    document.body.appendChild(fab);
  }

  window.DanaOpenPlusMenu = openSheet;
  window.DanaOpenCanvas = openCanvasWithHtml;
  window.addEventListener("DOMContentLoaded", buildUI);
})();
