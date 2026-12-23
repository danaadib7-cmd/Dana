(() => {
  "use strict";
  if (window.__danaMultiBuilderLoaded) return;
  window.__danaMultiBuilderLoaded = true;

  // استخراج بلوک‌های فایل از متن پاسخ مدل به شکل: ```lang:path/to/file
  function parseMultiFileResponse(rawText = "") {
    const files = {};
    const regex = /```([a-zA-Z0-9_-]*):([^\n`]+)\n([\s\S]*?)```/g;
    let match;
    while ((match = regex.exec(rawText)) !== null) {
      const path = match[2].trim();
      const content = match[3].replace(/\n$/, "");
      if (path) files[path] = content;
    }

    // فال‌بک اگر مدل فقط یک HTML تکی برگرداند
    if (Object.keys(files).length === 0 && rawText.trim()) {
      files["index.html"] = rawText.trim();
    }
    return files;
  }

  // ساخت پکیج پایه PWA چندفایله برای هر اپ تولیدشده
  function buildStarterProject(appName = "DanaMiniApp", prompt = "") {
    const safeTitle = appName.trim() || "DanaMiniApp";
    return {
      "index.html": `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="css/style.css" />
  <link rel="manifest" href="manifest.json" />
</head>
<body>
  <main class="app">
    <h1>${safeTitle}</h1>
    <p class="desc">${prompt || "اپ چندفایله ساخته‌شده با DANA ai"}</p>
    <button id="action-btn" type="button">اجرای اکشن</button>
    <pre id="output"></pre>
  </main>
  <script src="js/main.js" defer></script>
</body>
</html>`,
      "css/style.css": `body{font-family:system-ui,sans-serif;background:#0b1220;color:#e5e7eb;margin:0;padding:24px}
.app{max-width:720px;margin:auto;background:#111827;border:1px solid #1f2937;border-radius:16px;padding:20px}
button{background:#06b6d4;color:#06202a;border:0;padding:10px 16px;border-radius:10px;font-weight:700;cursor:pointer}
pre{background:#030712;padding:12px;border-radius:12px;overflow:auto;margin-top:16px}`,
      "js/main.js": `document.getElementById("action-btn")?.addEventListener("click", () => {
  const out = document.getElementById("output");
  if (out) out.textContent = "آماده اجرا در " + new Date().toLocaleTimeString("fa-IR");
});`,
      "manifest.json": JSON.stringify({
        name: safeTitle,
        short_name: safeTitle.slice(0, 12),
        start_url: "./index.html",
        display: "standalone",
        background_color: "#0b1220",
        theme_color: "#06b6d4"
      }, null, 2),
      "README.md": `# ${safeTitle}\n\nساخته‌شده با DANA ai Multi-File Builder.\n`
    };
  }

  // دانلود تکی هر فایل بدون نیاز به سرور
  function downloadFile(filename, content) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.split("/").pop();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // رندر پنل ساده چندفایله داخل یک کانتینر دلخواه
  function renderBuilderPanel(container, projectFiles) {
    if (!container) return;
    const paths = Object.keys(projectFiles);
    if (!paths.length) return;

    let activePath = paths[0];
    container.innerHTML = `
      <div class="dana-builder-box" style="border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:12px;background:#0f172a;color:#f8fafc;">
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;" data-tabs></div>
        <textarea data-editor style="width:100%;min-height:220px;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:10px;padding:10px;font-family:monospace;direction:ltr;"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
          <button type="button" data-dl-one style="padding:8px 12px;border-radius:8px;border:0;background:#22d3ee;color:#042f2e;font-weight:700;">دانلود فایل فعال</button>
          <button type="button" data-dl-all style="padding:8px 12px;border-radius:8px;border:0;background:#334155;color:#fff;">دانلود همه فایل‌ها (یکی‌یکی)</button>
        </div>
      </div>
    `;

    const tabsEl = container.querySelector("[data-tabs]");
    const editorEl = container.querySelector("[data-editor]");

    function drawTabs() {
      tabsEl.innerHTML = "";
      paths.forEach((p) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = p;
        btn.style.cssText = `padding:6px 10px;border-radius:8px;border:1px solid #475569;cursor:pointer;background:${p === activePath ? "#0891b2" : "#1e293b"};color:#fff;font-size:12px;`;
        btn.onclick = () => {
          projectFiles[activePath] = editorEl.value;
          activePath = p;
          editorEl.value = projectFiles[activePath];
          drawTabs();
        };
        tabsEl.appendChild(btn);
      });
    }

    editorEl.value = projectFiles[activePath];
    drawTabs();

    container.querySelector("[data-dl-one]").onclick = () => {
      projectFiles[activePath] = editorEl.value;
      downloadFile(activePath, projectFiles[activePath]);
    };

    container.querySelector("[data-dl-all]").onclick = () => {
      projectFiles[activePath] = editorEl.value;
      paths.forEach((p, idx) => setTimeout(() => downloadFile(p, projectFiles[p]), idx * 350));
    };
  }

  
  // CRC32 & minimal ZIP (STORE) generator for single-file multi-app download
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(filesMap) {
    const enc = new TextEncoder();
    const entries = Object.entries(filesMap || {});
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const [name, content] of entries) {
      const nameBytes = enc.encode(name.replace(/^\/+/, ""));
      const dataBytes = enc.encode(String(content ?? ""));
      const sum = crc32(dataBytes);

      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x21, true);
      lv.setUint32(14, sum, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x21, true);
      cv.setUint32(16, sum, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
  }

  function downloadProjectZip(appName, filesMap) {
    const zipBlob = buildZipBlob(filesMap);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (appName || "dana-app").replace(/[^a-zA-Z0-9_-]+/g, "-") + ".zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  window.DanaAppBuilder = Object.freeze({
    buildZipBlob,
    downloadProjectZip,
    parseMultiFileResponse,
    buildStarterProject,
    downloadFile,
    renderBuilderPanel
  });
})();
