const BRAND_WATERMARK = 'Dana ai';
const DEFAULT_WORKER = 'https://dana-ai.dlrba.workers.dev';
let currentProvider = localStorage.getItem('dana_provider') || 'gemini';
let currentModel = localStorage.getItem('dana_model') || 'gemini-3.8-flash';
let currentModeLabel = localStorage.getItem('dana_mode_label') || 'Fast';
let workerUrl = localStorage.getItem('dana_worker') || DEFAULT_WORKER;
let adminToken = localStorage.getItem('dana_admin_token') || '';
let bridgeUrl = localStorage.getItem('dana_bridge_url') || '';
let privateMode = false;
let chats = JSON.parse(localStorage.getItem('dana_chats') || '[]');
let activeChatId = localStorage.getItem('dana_active_chat') || '';
let vfs = JSON.parse(localStorage.getItem('dana_vfs') || '{"readme.txt":"Virtual FS ready in Dana ai"}');
let attachedContext = '';
let brandTapCount = 0;
let activeAbort = null;
let waitingSw = null;

if (!chats.length) {
  const id = 'c_' + Date.now();
  chats.push({ id, title: 'گفتگوی جدید', pinned: false, messages: [] });
  activeChatId = id;
  saveChats();
}
if (!chats.find(c => c.id === activeChatId)) activeChatId = chats[0].id;

function getActiveChat() { return chats.find(c => c.id === activeChatId) || chats[0]; }
function saveChats() {
  if (privateMode) return;
  localStorage.setItem('dana_chats', JSON.stringify(chats));
  localStorage.setItem('dana_active_chat', activeChatId);
}
function isOwner() { return localStorage.getItem('dana_owner') === '1'; }

function togglePrivateMode() {
  privateMode = !privateMode;
  document.getElementById('private-label').textContent = privateMode ? 'خصوصی روشن' : 'خصوصی';
}

function syncOwnerUI() {
  document.body.classList.toggle('is-owner', isOwner());
  document.getElementById('mode-label').textContent = currentModeLabel;
  const wInput = document.getElementById('worker-url');
  const tInput = document.getElementById('admin-token');
  const bInput = document.getElementById('bridge-url');
  if (wInput) wInput.value = isOwner() ? workerUrl : '';
  if (tInput) tInput.value = isOwner() ? adminToken : '';
  if (bInput) bInput.value = bridgeUrl;
  document.getElementById('quota-badge').textContent = isOwner() ? '∞' : 'Server Quota';
}

function handleBrandTap() {
  brandTapCount++;
  setTimeout(() => brandTapCount = 0, 1800);
  if (brandTapCount >= 5) {
    brandTapCount = 0;
    const pin = prompt('رمز ادمین را وارد کنید:');
    if (pin === (localStorage.getItem('dana_pin') || 'dana-owner')) {
      localStorage.setItem('dana_owner', '1');
      syncOwnerUI();
      alert('حالت ادمین فعال شد. امنیت و سهمیه واقعی از طریق ADMIN_TOKEN در worker.js اعمال می‌شود.');
    }
  }
}

function saveOwnerSettings() {
  if (!isOwner()) return;
  workerUrl = document.getElementById('worker-url').value.trim() || DEFAULT_WORKER;
  adminToken = document.getElementById('admin-token').value.trim();
  const pin = document.getElementById('owner-pin').value.trim();
  localStorage.setItem('dana_worker', workerUrl);
  localStorage.setItem('dana_admin_token', adminToken);
  if (pin) localStorage.setItem('dana_pin', pin);
  syncOwnerUI();
  alert('ذخیره شد.');
}

function logoutOwner() {
  localStorage.removeItem('dana_owner');
  switchTab('chat');
  syncOwnerUI();
}

function switchTab(tab) {
  if ((tab === 'terminal' || tab === 'settings') && !isOwner()) return;
  ['chat','terminal','image','music','settings'].forEach(t => {
    document.getElementById('tab-' + t).classList.toggle('hidden', t !== tab);
  });
  document.getElementById('composer').classList.toggle('hidden', tab !== 'chat');
}

function quickAction(kind) {
  if (kind === 'image') {
    if (isOwner()) switchTab('image');
    else { document.getElementById('chat-input').value = 'یک تصویر هنری با جزئیات بالا توصیف کن'; sendMessage(); }
  } else if (kind === 'app') {
    setModel('gemini','gemini-3.8-flash','Build');
    document.getElementById('chat-input').value = 'یک اپلیکیشن تک‌صفحه‌ای تمیز و کاربردی با HTML/CSS/JS بساز';
    sendMessage();
  }
}

function openModeSheet() { const s = document.getElementById('mode-sheet'); s.classList.remove('hidden'); s.classList.add('flex'); }
function closeModeSheet() { const s = document.getElementById('mode-sheet'); s.classList.add('hidden'); s.classList.remove('flex'); }
function setModel(provider, model, label) {
  currentProvider = provider;
  currentModel = model;
  currentModeLabel = label;
  localStorage.setItem('dana_provider', provider);
  localStorage.setItem('dana_model', model);
  localStorage.setItem('dana_mode_label', label);
  document.getElementById('mode-label').textContent = label;
  closeModeSheet();
}

function toggleVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert('مرورگر شما از تایپ صوتی پشتیبانی نمی‌کند.'); return; }
  const rec = new SR();
  rec.lang = 'fa-IR';
  rec.onresult = (ev) => {
    const t = ev.results[0]?.[0]?.transcript || '';
    const inp = document.getElementById('chat-input');
    inp.value = (inp.value + ' ' + t).trim();
  };
  rec.start();
}

// Terminal / Virtual FS + Real Termux Bridge
function termPrint(line, cls = 'text-emerald-300') {
  const scr = document.getElementById('term-screen');
  if (!scr) return;
  const div = document.createElement('div');
  div.className = cls + ' whitespace-pre-wrap break-all';
  div.textContent = line;
  scr.appendChild(div);
  scr.scrollTop = scr.scrollHeight;
}
function saveBridgeUrl() {
  bridgeUrl = document.getElementById('bridge-url').value.trim();
  localStorage.setItem('dana_bridge_url', bridgeUrl);
  termPrint('Bridge URL saved: ' + (bridgeUrl || '(disabled)'), 'text-amber-300');
}
async function runTerminalCmd(e) {
  e.preventDefault();
  const inp = document.getElementById('term-input');
  const raw = inp.value.trim();
  if (!raw) return;
  inp.value = '';
  termPrint('$ ' + raw, 'text-white');
  const [cmd, ...rest] = raw.split(' ');
  const arg = rest.join(' ');

  if (cmd === 'clear') { document.getElementById('term-screen').innerHTML = ''; return; }
  if (cmd === 'help') { termPrint('Built-in: help, ls, cat <f>, write <f> <text>, rm <f>, calc <expr>, date, export, clear. Or connect termux-bridge.js for real Linux shell.'); return; }
  if (cmd === 'date') { termPrint(new Date().toString()); return; }
  if (cmd === 'ls') { termPrint(Object.keys(vfs).join('  ') || '(empty)'); return; }
  if (cmd === 'cat') { termPrint(vfs[arg] ?? ('File not found: ' + arg)); return; }
  if (cmd === 'rm') { delete vfs[arg]; localStorage.setItem('dana_vfs', JSON.stringify(vfs)); termPrint('removed ' + arg); return; }
  if (cmd === 'write') {
    const f = rest.shift();
    if (!f) { termPrint('Usage: write <file> <content>'); return; }
    vfs[f] = rest.join(' ');
    localStorage.setItem('dana_vfs', JSON.stringify(vfs));
    termPrint('saved ' + f);
    return;
  }
  if (cmd === 'calc') {
    try { termPrint(String(Function('"use strict";return (' + arg + ')')())); }
    catch { termPrint('Invalid expression', 'text-rose-400'); }
    return;
  }
  if (cmd === 'export') {
    const blob = new Blob([JSON.stringify(vfs, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dana-vfs.json'; a.click();
    termPrint('Exported dana-vfs.json');
    return;
  }

  if (bridgeUrl) {
    try {
      const res = await fetch(bridgeUrl.replace(/\/$/, '') + '/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Token': adminToken },
        body: JSON.stringify({ cmd: raw })
      });
      const data = await res.json();
      termPrint(data.output || data.error || '(no output)', data.error ? 'text-rose-400' : 'text-emerald-300');
    } catch (err) {
      termPrint('Bridge error: ' + err.message, 'text-rose-400');
    }
  } else {
    termPrint('Unknown command. Run `help` or connect Termux Bridge (termux-bridge.js).', 'text-amber-300');
  }
}

// History Drawer
function openHistoryDrawer() { const d = document.getElementById('history-drawer'); d.classList.remove('hidden'); d.classList.add('flex'); renderHistoryList(); }
function closeHistoryDrawer() { const d = document.getElementById('history-drawer'); d.classList.add('hidden'); d.classList.remove('flex'); }
function renderHistoryList() {
  const q = (document.getElementById('history-search').value || '').trim().toLowerCase();
  const sorted = [...chats].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const filtered = sorted.filter(c => c.title.toLowerCase().includes(q) || c.messages.some(m => m.text.toLowerCase().includes(q)));
  document.getElementById('history-list').innerHTML = filtered.map(c => `
    <div class="flex items-center justify-between gap-1 p-2 rounded-xl border ${c.id === activeChatId ? 'bg-white/10 border-white/20' : 'bg-black/30 border-white/5'}">
      <button onclick="selectChat('${c.id}')" class="flex-1 text-right truncate">${c.pinned ? '📌 ' : ''}${c.title}</button>
      <button onclick="togglePin('${c.id}')" class="p-1 hover:bg-white/10 rounded">📌</button>
      <button onclick="deleteChat('${c.id}')" class="p-1 hover:bg-white/10 rounded text-rose-400">✕</button>
    </div>`).join('');
}
function selectChat(id) { activeChatId = id; saveChats(); renderMessages(); closeHistoryDrawer(); }
function togglePin(id) { const c = chats.find(x => x.id === id); if (c) { c.pinned = !c.pinned; saveChats(); renderHistoryList(); } }
function deleteChat(id) {
  if (chats.length <= 1) { startNewChat(); return; }
  chats = chats.filter(x => x.id !== id);
  if (activeChatId === id) activeChatId = chats[0].id;
  saveChats(); renderHistoryList(); renderMessages();
}
function startNewChat() {
  const id = 'c_' + Date.now();
  chats.unshift({ id, title: 'گفتگوی جدید', pinned: false, messages: [] });
  activeChatId = id; saveChats(); renderMessages();
}

function clearAttachment() {
  attachedContext = '';
  document.getElementById('attachment-pill').classList.add('hidden');
  document.getElementById('file-input').value = '';
}

async function runOcrOnImage(fileOrCanvas) {
  if (!window.Tesseract) return '';
  const worker = await Tesseract.createWorker('eng');
  const { data } = await worker.recognize(fileOrCanvas);
  await worker.terminate();
  return (data?.text || '').trim();
}

async function handleFileUpload(e) {
  const f = e.target.files[0];
  if (!f) return;
  const pill = document.getElementById('attachment-pill');
  const nameEl = document.getElementById('attachment-name');
  pill.classList.remove('hidden');

  if (f.type.startsWith('image/')) {
    nameEl.textContent = `${f.name} (OCR...)`;
    try {
      const ocrText = await runOcrOnImage(f);
      attachedContext = `\n[Image OCR: ${f.name}]\n` + (ocrText || '(متنی در تصویر تشخیص داده نشد.)').slice(0, 8000);
      nameEl.textContent = `${f.name} (OCR ✓)`;
    } catch {
      attachedContext = `\n[Image: ${f.name}]`;
      nameEl.textContent = f.name;
    }
    return;
  }

  if (f.name.toLowerCase().endsWith('.pdf') && window.pdfjsLib) {
    const buf = await f.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const pagesToRead = Math.min(pdf.numPages, 8);
    let txt = '';
    for (let i = 1; i <= pagesToRead; i++) {
      const page = await pdf.getPage(i);
      const c = await page.getTextContent();
      txt += c.items.map(x => x.str).join(' ') + '\n';
    }
    if (txt.trim().length < 30 && window.Tesseract) {
      nameEl.textContent = `${f.name} (OCR اسکن...)`;
      let ocrAll = '';
      for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        ocrAll += (await runOcrOnImage(canvas)) + '\n';
      }
      attachedContext = `\n[PDF OCR: ${f.name} | ${pagesToRead}/${pdf.numPages}]\n` + ocrAll.slice(0, 10000);
      nameEl.textContent = `${f.name} (OCR ✓)`;
    } else {
      attachedContext = `\n[PDF: ${f.name} | ${pagesToRead}/${pdf.numPages}]\n` + txt.slice(0, 10000);
      nameEl.textContent = `${f.name} (${pagesToRead}/${pdf.numPages})`;
    }
  } else {
    attachedContext = `\n[File: ${f.name}]\n` + (await f.text()).slice(0, 10000);
    nameEl.textContent = f.name;
  }
}

function enforceWatermark(content, ext = 'txt') {
  if (isOwner()) return content;
  return (ext === 'html' ? `<!-- Generated by ${BRAND_WATERMARK} -->\n` : `/* Generated by ${BRAND_WATERMARK} */\n`) + content;
}
async function downloadZipFromMessage(idx) {
  const m = getActiveChat().messages[idx];
  if (!m || !window.JSZip) return;
  const zip = new JSZip();
  const blocks = [...m.text.matchAll(/```(\w+)?\n([\s\S]*?)```/g)];
  if (blocks.length) {
    blocks.forEach((b, i) => {
      const ext = (b[1] || 'txt').toLowerCase();
      zip.file(`dana-part-${i + 1}.${ext}`, enforceWatermark(b[2], ext));
    });
  } else {
    zip.file('response.txt', enforceWatermark(m.text, 'txt'));
  }
  if (!isOwner()) zip.file('DANA_AI_BRAND.txt', `Created with ${BRAND_WATERMARK}\n`);
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = isOwner() ? 'export.zip' : 'dana-ai-export.zip'; a.click();
}

function openCodePreview(text) {
  const match = text.match(/```(?:html)?\n([\s\S]*?)```/i);
  document.getElementById('preview-iframe').srcdoc = match ? match[1] : text;
  const m = document.getElementById('preview-modal'); m.classList.remove('hidden'); m.classList.add('flex');
}
function closePreviewModal() { const m = document.getElementById('preview-modal'); m.classList.add('hidden'); m.classList.remove('flex'); }
function speakText(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/```[\s\S]*?```/g, ''));
  u.lang = 'fa-IR'; window.speechSynthesis.speak(u);
}

function openMsgMenu(ev, idx) {
  ev.stopPropagation();
  const m = getActiveChat().messages[idx];
  const menu = document.getElementById('msg-menu');
  menu.style.top = Math.min(window.innerHeight - 160, ev.clientY) + 'px';
  menu.style.left = Math.max(12, Math.min(window.innerWidth - 180, ev.clientX)) + 'px';
  menu.classList.remove('hidden');
  const prevBtn = document.getElementById('menu-preview');
  prevBtn.classList.toggle('hidden', !/```/.test(m.text));
  prevBtn.onclick = () => { openCodePreview(m.text); menu.classList.add('hidden'); };
  document.getElementById('menu-edit').onclick = () => {
    const next = prompt('ویرایش پیام:', m.text);
    if (next !== null) { m.text = next; saveChats(); renderMessages(); }
    menu.classList.add('hidden');
  };
  document.getElementById('menu-share').onclick = () => {
    const txt = isOwner() ? m.text : `${m.text}\n— ${BRAND_WATERMARK}`;
    if (navigator.share) navigator.share({ text: txt }); else navigator.clipboard?.writeText(txt);
    menu.classList.add('hidden');
  };
  document.getElementById('menu-delete').onclick = () => {
    getActiveChat().messages.splice(idx, 1); saveChats(); renderMessages(); menu.classList.add('hidden');
  };
}

function renderMessages() {
  const chat = getActiveChat();
  const hasMsgs = chat.messages.length > 0;
  document.getElementById('empty-hero').classList.toggle('hidden', hasMsgs);
  document.getElementById('quick-chips').classList.toggle('hidden', hasMsgs);
  document.getElementById('messages-container').innerHTML = chat.messages.map((m, i) => {
    const isUser = m.role === 'user';
    const safeText = m.text.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
    return `<div class="msg-wrap flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-1">
      <div class="max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${isUser ? 'bg-white/10 text-white' : 'bg-transparent text-white/90'}">${safeText}</div>
      <div class="msg-actions flex items-center gap-1 px-1 text-white/60">
        <button onclick="navigator.clipboard?.writeText(getActiveChat().messages[${i}].text)" title="کپی" class="p-1.5 rounded-lg hover:bg-white/10"><i data-lucide="copy" class="w-3.5 h-3.5"></i></button>
        ${!isUser ? `<button onclick="speakText(getActiveChat().messages[${i}].text)" title="خواندن" class="p-1.5 rounded-lg hover:bg-white/10"><i data-lucide="volume-2" class="w-3.5 h-3.5"></i></button>` : ''}
        ${!isUser ? `<button onclick="downloadZipFromMessage(${i})" title="ZIP" class="p-1.5 rounded-lg hover:bg-white/10"><i data-lucide="folder-down" class="w-3.5 h-3.5"></i></button>` : ''}
        <button onclick="openMsgMenu(event, ${i})" title="بیشتر" class="p-1.5 rounded-lg hover:bg-white/10"><i data-lucide="more-vertical" class="w-3.5 h-3.5"></i></button>
      </div>
    </div>`;
  }).join('');
  lucide.createIcons();
  window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
}

function setGenerating(isGen) {
  document.getElementById('send-btn').classList.toggle('hidden', isGen);
  document.getElementById('stop-btn').classList.toggle('hidden', !isGen);
}
function stopGeneration() { if (activeAbort) { activeAbort.abort(); activeAbort = null; } setGenerating(false); }

async function sendMessage() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  const chat = getActiveChat();
  if (!chat.messages.length) chat.title = text.slice(0, 28);
  const promptWithCtx = text + attachedContext;
  clearAttachment();
  chat.messages.push({ role: 'user', text });
  chat.messages.push({ role: 'assistant', text: '...' });
  const aiIdx = chat.messages.length - 1;
  saveChats(); renderMessages();

  const history = chat.messages.slice(0, -1).slice(-40).map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.text }]
  }));
  activeAbort = new AbortController();
  setGenerating(true);

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (isOwner() && adminToken) headers['X-Admin-Token'] = adminToken;
    const res = await fetch(workerUrl, {
      method: 'POST',
      headers,
      signal: activeAbort.signal,
      body: JSON.stringify({
        prompt: promptWithCtx,
        history,
        provider: currentProvider,
        model: currentModel,
        mode: currentModeLabel,
        stream: true,
        lang: 'fa'
      })
    });

    const rem = res.headers.get('X-Quota-Remaining');
    if (rem) document.getElementById('quota-badge').textContent = rem;

    const ctype = res.headers.get('content-type') || '';
    if (ctype.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '', full = '';
      chat.messages[aiIdx].text = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const j = JSON.parse(raw);
            const chunk = j?.candidates?.[0]?.content?.parts?.[0]?.text || j?.choices?.[0]?.delta?.content || j.text || '';
            if (chunk) { full += chunk; chat.messages[aiIdx].text = full; renderMessages(); }
          } catch {}
        }
      }
      if (!isOwner() && full) chat.messages[aiIdx].text = `${full}\n\n[${BRAND_WATERMARK}]`;
    } else {
      const data = await res.json();
      const reply = data.text || data.error || 'No response';
      chat.messages[aiIdx].text = isOwner() ? reply : `${reply}\n\n[${BRAND_WATERMARK}]`;
    }
  } catch (err) {
    chat.messages[aiIdx].text = err.name === 'AbortError' ? (chat.messages[aiIdx].text + ' (متوقف شد)') : ('خطا: ' + err.message);
  } finally {
    activeAbort = null; setGenerating(false); saveChats(); renderMessages();
  }
}

// IMAGE STUDIO
function generateStudioImage(retryPrompt = null) {
  const prompt = (retryPrompt || document.getElementById('image-prompt').value.trim() || 'Golden unicorn on turquoise background');
  const [w, h] = document.getElementById('img-ratio').value.split(':').map(Number);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt + (isOwner() ? '' : ', subtle Dana ai watermark'))}?model=flux&enhance=true&width=${w*512}&height=${h*512}&nologo=true&seed=${Date.now()}`;
  const card = document.createElement('div');
  card.className = 'glass rounded-2xl overflow-hidden';
  card.innerHTML = `<div class="relative bg-black/40 h-56 flex items-center justify-center">
    <img src="${url}" class="w-full h-56 object-cover" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.classList.remove('hidden');">
    <div class="hidden text-center text-xs p-3 space-y-2"><div>خطا در دریافت تصویر</div><button onclick="generateStudioImage('${prompt.replace(/'/g, '')}')" class="px-3 py-1 rounded-lg bg-teal-600">تلاش مجدد</button></div>
  </div><div class="p-2 flex justify-between items-center text-xs"><span class="truncate max-w-[140px]">${isOwner() ? prompt : BRAND_WATERMARK}</span><a href="${url}" download="dana-ai.jpg" target="_blank" class="px-2.5 py-1 rounded-lg bg-teal-600">دانلود</a></div>`;
  document.getElementById('image-gallery').prepend(card);
}

// MUSIC STUDIO
function lblRate() { document.getElementById('lbl-rate').textContent = Number(document.getElementById('remix-rate').value).toFixed(2) + 'x'; }
function lblBass() { document.getElementById('lbl-bass').textContent = document.getElementById('remix-bass').value + ' dB'; }
function openMusicDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('dana_music_db', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tracks', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function saveTrackToDB(t) {
  const db = await openMusicDB();
  return new Promise((res, rej) => { const tx = db.transaction('tracks', 'readwrite'); tx.objectStore('tracks').put(t); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
async function loadTracksFromDB() {
  const db = await openMusicDB();
  return new Promise((res) => { const tx = db.transaction('tracks', 'readonly'); const req = tx.objectStore('tracks').getAll(); req.onsuccess = () => res(req.result || []); req.onerror = () => res([]); });
}
function audioBufferToWav(buffer) {
  const numOfChan = buffer.numberOfChannels, len = buffer.length * numOfChan * 2 + 44, out = new ArrayBuffer(len), v = new DataView(out);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0,'RIFF'); v.setUint32(4, len-8, true); ws(8,'WAVE'); ws(12,'fmt '); v.setUint32(16,16,true); v.setUint16(20,1,true);
  v.setUint16(22,numOfChan,true); v.setUint32(24,buffer.sampleRate,true); v.setUint32(28,buffer.sampleRate*2*numOfChan,true);
  v.setUint16(32,numOfChan*2,true); v.setUint16(34,16,true); ws(36,'data'); v.setUint32(40,len-44,true);
  let off = 44; const ch = Array.from({length:numOfChan},(_,i)=>buffer.getChannelData(i));
  for (let i=0;i<buffer.length;i++) for (let c=0;c<numOfChan;c++) { let s = Math.max(-1,Math.min(1,ch[c][i])); v.setInt16(off, s<0?s*0x8000:s*0x7FFF, true); off+=2; }
  return new Blob([out], { type: 'audio/wav' });
}
async function renderAndSaveRemix() {
  const f = document.getElementById('music-file').files[0]; if (!f) { alert('ابتدا فایل صوتی انتخاب کنید.'); return; }
  const rate = Number(document.getElementById('remix-rate').value), bass = Number(document.getElementById('remix-bass').value);
  const st = document.getElementById('music-status'); st.textContent = 'در حال رندر...';
  try {
    const ab = await f.arrayBuffer(), actx = new (window.AudioContext || window.webkitAudioContext)();
    const decoded = await actx.decodeAudioData(ab);
    const off = new OfflineAudioContext(decoded.numberOfChannels, Math.ceil(decoded.length / rate), decoded.sampleRate);
    const src = off.createBufferSource(); src.buffer = decoded; src.playbackRate.value = rate;
    const filter = off.createBiquadFilter(); filter.type = 'lowshelf'; filter.frequency.value = 180; filter.gain.value = bass;
    src.connect(filter); filter.connect(off.destination); src.start(0);
    const wavBlob = audioBufferToWav(await off.startRendering());
    await saveTrackToDB({ id:'t_'+Date.now(), name:`remix-${isOwner()?'':'dana-ai-'}${f.name.replace(/\.[^.]+$/,'')}.wav`, meta:`${rate}x | ${bass}dB`, blob:wavBlob });
    st.textContent = 'رندر و ذخیره دائمی انجام شد ✓'; renderMusicList();
  } catch (e) { st.textContent = 'خطا: ' + e.message; }
}
async function renderMusicList() {
  const list = await loadTracksFromDB();
  document.getElementById('music-list').innerHTML = list.reverse().map(t => {
    const u = URL.createObjectURL(t.blob);
    return `<div class="bg-black/40 p-2.5 rounded-xl space-y-1.5 text-xs"><div class="flex justify-between gap-2"><span class="truncate">${t.name} (${t.meta})</span><a href="${u}" download="${t.name}" class="text-teal-400">دانلود</a></div><audio controls src="${u}" class="w-full h-8"></audio></div>`;
  }).join('');
}

function applySwUpdate() { if (waitingSw) waitingSw.postMessage({ type: 'SKIP_WAITING' }); }
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          waitingSw = nw; document.getElementById('update-banner').classList.remove('hidden');
        }
      });
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload());
}

document.addEventListener('click', () => document.getElementById('msg-menu').classList.add('hidden'));
syncOwnerUI(); renderMessages(); renderMusicList();
if (window.lucide) lucide.createIcons();
