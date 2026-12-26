
// افزودن خودکار دکمه پوسترساز و به‌روزرسانی گزینه ساخت اپ
(function () {
  function patchDanaMenu() {
    // ۱. افزودن دکمه استودیو پوسترساز
    if (!document.getElementById("dana-poster-studio-btn")) {
      const nodes = Array.from(document.querySelectorAll("button, a, div"));
      const anchor = nodes.find((el) =>
        el.children.length > 0 &&
        el.textContent &&
        (el.textContent.includes("ایجاد تصویر واقعی") || el.textContent.includes("ساخت اپ"))
      );
      if (anchor && anchor.parentElement) {
        const btn = document.createElement("a");
        btn.id = "dana-poster-studio-btn";
        btn.href = "./poster-studio.html";
        btn.style.cssText =
          "display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;margin-top:8px;border-radius:14px;background:linear-gradient(135deg,rgba(245,158,11,0.18),rgba(13,148,136,0.18));border:1px solid rgba(245,158,11,0.45);color:#fde68a;text-decoration:none;font-weight:700;font-size:14px;box-sizing:border-box;cursor:pointer;";
        btn.innerHTML =
          '<span style="opacity:0.8;font-size:16px;">←</span>' +
          '<div style="text-align:right;"><div>🎨 استودیو پوسترساز و روتوش سلفی</div><div style="font-size:11px;font-weight:400;color:#cbd5e1;margin-top:2px;">ویژه مدیر — فارسی، کوردی، عربی و انگلیسی</div></div>';
        anchor.parentElement.insertBefore(btn, anchor.nextSibling);
      }
    }

    // ۲. تغییر عنوان ساخت اپ به چندفایله (ویژه مدیر)
    document.querySelectorAll("div, span, button").forEach((el) => {
      if (el.childNodes.length === 1 && el.textContent.includes("تک‌فایله")) {
        el.textContent = el.textContent.replace("تک‌فایله", "چندفایله (ویژه مدیر)");
      }
    });
  }

  patchDanaMenu();
  new MutationObserver(patchDanaMenu).observe(document.body, { childList: true, subtree: true });
})();
