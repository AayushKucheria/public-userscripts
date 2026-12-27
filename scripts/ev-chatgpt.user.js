// ==UserScript==
// @name         ChatGPT Side Threads
// @namespace    aayush.world
// @version      0.2.2
// @description  Highlight text in a ChatGPT reply to open a side thread (a real ChatGPT chat) in a panel; pin messages and jump back to them.
// @match        https://chatgpt.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/ev-chatgpt.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/ev-chatgpt.user.js
// ==/UserScript==

(function () {
  'use strict';
  const TAG = '[CT]';
  const KEY = 'ct-threads:v1';
  const FRAME_PREFIX = 'ct-thread:';
  const PANEL_W = 440;

  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const squash = (s) => (s || '').replace(/\s+/g, '');
  const oneLine = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- storage (shared between the page and the panel frame: same origin) ----------
  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY)) || {}; return { ...d, threads: d.threads || {}, pins: d.pins || {}, pinText: d.pinText || {} }; }
    catch (e) { console.warn(TAG, e); return { threads: {}, pins: {} }; }
  }
  function save(d) { localStorage.setItem(KEY, JSON.stringify(d)); }
  function patchThread(id, fields) { const d = load(); if (!d.threads[id]) return; Object.assign(d.threads[id], fields); save(d); }

  // ChatGPT ships several frontends. Supported message markup:
  //  - classic (logged out): [data-message-author-role][data-message-id], /c/<id>
  //  - newer: li[data-message-role] with id=<message id>, /uc/<id>
  //  - logged in (2026-11): a "unit" [data-chatgpt-search-unit-key="<turn>:<n>:user|assistant"] whose
  //    data-chatgpt-search-message-ids lists the message id(s); no role attributes.
  const UNIT = '[data-chatgpt-search-unit-key][data-chatgpt-search-message-ids]';
  const MSG = `[data-message-author-role][data-message-id], li[data-message-role][id], ${UNIT}`;
  const convId = () => (location.pathname.match(/\/u?c\/([\w-]+)/) || [])[1] || null;
  const messages = () => [...document.querySelectorAll(MSG)];
  const roleOf = (m) => {
    if (m.dataset.messageAuthorRole || m.dataset.messageRole) return m.dataset.messageAuthorRole || m.dataset.messageRole;
    const k = (m.dataset.chatgptSearchUnitKey || '').split(':').pop();
    return { a: 'assistant', u: 'user' }[k] || k || null;
  };
  const midOf = (m) => m.dataset.messageId || (m.dataset.chatgptSearchMessageIds || '').split(/\s+/)[0] || m.id;
  const msgOf = (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return e ? e.closest(MSG) : null; };
  const msgById = (id) => {
    const q = CSS.escape(id);
    return document.querySelector(`[data-message-id="${q}"], li[data-message-role][id="${q}"], ${UNIT.replace('[data-chatgpt-search-message-ids]', `[data-chatgpt-search-message-ids~="${q}"]`)}`);
  };
  const contentOf = (m) => m.querySelector('.markdown, [data-assistant-markdown-root], [data-markdown-text-style="assistant-message"], [data-user-message-bubble]') || m;
  const visible = (e) => !!e && e.getClientRects().length > 0;
  const composer = () => [...document.querySelectorAll('#prompt-textarea, #mobile-composer-prompt, textarea[name="prompt"], div[contenteditable="true"][data-composer-markdown], .ProseMirror[contenteditable="true"]')].find(visible);
  const sendButton = () => [...document.querySelectorAll('[data-testid="send-button"], #composer-submit-button, button[data-composer-submit], button[aria-label="Send"], button[aria-label="Send prompt"]')]
    .find((b) => visible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.hidden);

  if (window.name && window.name.startsWith(FRAME_PREFIX)) runInFrame(window.name.slice(FRAME_PREFIX.length));
  else if (window.top === window) runTop();

  // =====================================================================
  // Panel frame: a normal ChatGPT page that seeds and sends the thread prompt.
  // =====================================================================
  function runInFrame(id) {
    const st = mk('style');
    st.textContent = `
      #stage-slideover-sidebar, [data-testid="stage-slideover-sidebar"], nav[aria-label="Chat history"] { display:none !important; }
      #page-header { display:none !important; }
      main header { display:none !important; }`;
    document.head.append(st);

    let lastUrl = '';
    const report = () => {
      const c = convId();
      if (!c) return;
      const url = location.origin + location.pathname;
      if (url === lastUrl) return;
      lastUrl = url;
      patchThread(id, { url, conv2: c });
      try { (window.parent !== window ? window.parent : window.opener)?.postMessage({ ct: 'thread-url', id, url }, location.origin); } catch (e) { console.warn(TAG, e); }
    };
    setInterval(report, 700);

    const t = load().threads[id];
    if (!t) return console.warn(TAG, 'unknown thread', id);
    const tell = (msg) => { try { (window.parent !== window ? window.parent : window.opener)?.postMessage({ ...msg, id }, location.origin); } catch (e) { console.warn(TAG, e); } };
    if (t.seeded && t.url) {
      // reopening: ChatGPT sends you home when the chat no longer exists (e.g. logged-out chats aren't saved)
      const want = (new URL(t.url).pathname.match(/\/u?c\/([\w-]+)/) || [])[1];
      setTimeout(() => { if (convId() !== want && !document.querySelector(MSG)) tell({ ct: 'thread-lost' }); }, 9000);
      return;
    }
    if (t.seeded) return tell({ ct: 'thread-lost' });
    seed(t).catch((e) => console.warn(TAG, 'seed failed', e));
  }

  function buildPrompt(t) {
    return [
      'Side thread: I\'m reading a reply in another chat and want to go deeper on one passage from it.',
      '',
      'Passage:',
      t.text.split('\n').map((l) => '> ' + l).join('\n'),
      '',
      'Full reply, for context:',
      '"""',
      t.source,
      '"""',
      '',
      'My question: ' + (t.q || ''),
    ].join('\n');
  }

  async function waitFor(fn, ms = 30000, step = 250) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(step); }
    return null;
  }

  async function seed(t) {
    const box = await waitFor(composer);
    if (!box) throw new Error('composer not found');
    await sleep(400);
    const text = buildPrompt(t);
    const probe = squash(t.text).slice(0, 20);
    const attached = () => !!document.querySelector('form [data-testid*="attachment"], form [data-testid*="file"], form [data-testid*="pasted"]');
    const has = () => squash(box.value != null && box.tagName === 'TEXTAREA' ? box.value : box.innerText).includes(probe);

    box.focus();
    if (box.tagName === 'TEXTAREA') {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      // paste keeps line breaks in ProseMirror; typing is the fallback
      try {
        const dt = new DataTransfer(); dt.setData('text/plain', text);
        box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      } catch (e) { console.warn(TAG, e); }
      await sleep(400);
      if (!has() && !attached()) {
        try { document.execCommand('insertText', false, text); } catch (e) { console.warn(TAG, e); }
        await sleep(200);
      }
    }
    if (!has() && !attached()) {
      try { await navigator.clipboard.writeText(text); } catch (_) { /* ignore */ }
      patchThread(t.id, { seeded: true, seedError: 'Could not fill the composer. The prompt is on your clipboard: paste it.' });
      return;
    }
    patchThread(t.id, { seeded: true });
    if (!t.q) return; // no question typed: leave the prompt in the composer so the user can finish it

    const send = await waitFor(sendButton, 8000, 150);
    if (send) send.click();
    else box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
  }

  // =====================================================================
  // Main page: selection bubble, highlights, panel, pins, launcher.
  // =====================================================================
  function runTop() {
    const css = mk('style');
    css.textContent = `
      .ct-root{all:initial;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#252525}
      .ct-root *{box-sizing:border-box;font:inherit}
      .ct-root button{cursor:pointer;border:0;background:none;color:inherit}
      ::highlight(ct-thread){background-color:rgba(150,128,200,.20);text-decoration:underline 1.5px rgba(147,128,184,.9);text-underline-offset:3px}
      ::highlight(ct-thread-active){background-color:rgba(150,128,200,.38)}
      html.ct-hand .markdown,html.ct-hand [data-assistant-markdown-root]{cursor:pointer}
      [data-ct-pinned]{box-shadow:-12px 0 0 -9px #9380b8}
      .ct-bubble{position:fixed;z-index:2147483600;display:flex;gap:6px;align-items:center;background:#272727;color:#fff;border-radius:12px;padding:6px 6px 6px 12px;box-shadow:0 6px 24px #0003;width:300px}
      .ct-bubble input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:#fff;font-size:13px}
      .ct-bubble input::placeholder{color:#bdbdbd}
      .ct-bubble button{background:#fff;color:#222;border-radius:8px;padding:4px 9px;font-size:12px;font-weight:600;white-space:nowrap}
      .ct-panel{position:fixed;z-index:2147483500;top:0;right:0;height:100vh;width:var(--ct-w,${PANEL_W}px);max-width:100vw;background:#fff;border-left:1px solid #e5e5e5;display:flex;flex-direction:column;box-shadow:-6px 0 30px #0000000d;transform:translateX(100%);transition:transform .2s ease}
      .ct-panel.ct-on{transform:none}
      .ct-head{padding:12px 12px 10px 16px;border-bottom:1px solid #eee;display:flex;gap:10px;align-items:flex-start}
      .ct-head-main{flex:1;min-width:0}
      .ct-title{font-weight:600;font-size:13px;margin-bottom:4px}
      .ct-quote{border-left:2px solid #c9bcdf;padding-left:9px;color:#777;font-size:12px;max-height:3.1em;overflow:hidden}
      .ct-icons{display:flex;gap:2px}
      .ct-icons button{width:28px;height:28px;border-radius:7px;font-size:15px;color:#777;display:grid;place-items:center}
      .ct-icons button:hover{background:#f2f2f2;color:#222}
      .ct-icons button[disabled]{opacity:.35;cursor:default}
      .ct-frames{flex:1;position:relative;min-height:0}
      .ct-frame{position:absolute;inset:0;border:0;width:100%;height:100%;background:#fff}
      .ct-frame[hidden]{display:none}
      .ct-grip{position:absolute;left:-4px;top:0;bottom:0;width:8px;cursor:col-resize;z-index:2}
      .ct-grip:hover,.ct-resizing .ct-grip{background:linear-gradient(90deg,transparent 3px,#b5a6d1 3px,#b5a6d1 5px,transparent 5px)}
      .ct-resizing .ct-frame{pointer-events:none}
      html.ct-resizing,html.ct-resizing *{cursor:col-resize !important;user-select:none !important}
      .ct-quote{cursor:pointer}
      .ct-quote:hover{color:#444}
      .ct-row{display:flex;align-items:center;gap:2px}
      .ct-row .ct-item{flex:1;min-width:0}
      .ct-x{width:26px;height:26px;border-radius:7px;color:#aaa;flex-shrink:0}
      .ct-x:hover{background:#f2f2f2;color:#333}
      .ct-empty-panel{padding:28px 20px;color:#666;font-size:13px;line-height:1.6}
      .ct-empty-panel button{margin-top:12px;background:#272727;color:#fff;border-radius:9px;padding:7px 14px;font-weight:600}
      .ct-note{margin:8px 12px 0;padding:8px 10px;border-radius:8px;background:#fff6dd;color:#5b4a12;font-size:12px}
      .ct-note button{text-decoration:underline;font-weight:600}
      .ct-launch{position:fixed;z-index:2147483400;right:16px;top:62px;display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #e3e3e3;border-radius:999px;padding:6px 12px;box-shadow:0 4px 18px #0000000f;font-size:12px;color:#444}
      .ct-launch:hover{border-color:#bbb}
      .ct-launch b{font-weight:600;color:#222}
      .ct-menu{position:fixed;z-index:2147483450;right:16px;top:100px;width:330px;max-height:60vh;overflow:auto;background:#fff;border:1px solid #e3e3e3;border-radius:14px;box-shadow:0 10px 40px #0000001a;padding:8px}
      .ct-sec{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#999;margin:8px 8px 4px}
      .ct-item{display:block;width:100%;text-align:left;padding:7px 8px;border-radius:8px;color:#333}
      .ct-item:hover{background:#f4f2fa}
      .ct-empty{color:#999;padding:4px 8px 8px}
      .ct-pinbtn{position:fixed;z-index:2147483300;background:#fff;border:1px solid #ddd;border-radius:9px;padding:5px 10px;font-size:12px;color:#555;box-shadow:0 2px 10px #00000014;transition:opacity .15s}
      .ct-pinbtn::before{content:'';position:absolute;inset:-10px 0 -10px -14px}
      .ct-pinbtn:hover{color:#222;border-color:#aaa}
      .ct-toast{position:fixed;z-index:2147483600;left:50%;bottom:24px;transform:translateX(-50%);background:#272727;color:#fff;border-radius:10px;padding:9px 14px;display:flex;gap:14px;font-size:13px;box-shadow:0 6px 24px #0003}
      .ct-toast button{color:#c8b8ff;font-weight:600}
      .ct-flash{animation:ct-flash 1.6s ease}
      @keyframes ct-flash{0%,40%{background:rgba(150,128,200,.22)}100%{background:transparent}}
      html.ct-open .ct-launch,html.ct-open .ct-menu{display:none}
      html.ct-open body{margin-right:var(--ct-w,${PANEL_W}px) !important;width:auto !important}
      html.ct-open #root > *{width:auto !important;min-width:0 !important;max-width:100% !important}
      @media (max-width:900px){html.ct-open body{margin-right:0 !important}html.ct-open #root > *{width:revert !important;min-width:revert !important;max-width:revert !important}}
      html.dark .ct-root{color:#ececec}
      html.dark .ct-panel,html.dark .ct-launch,html.dark .ct-menu,html.dark .ct-pinbtn,html.dark .ct-frame{background:#212121;border-color:#3a3a3a;color:#ddd}
      html.dark .ct-head{border-color:#333}
      html.dark .ct-item{color:#ddd}
      html.dark .ct-empty-panel{color:#bbb}
      html.dark .ct-item:hover,html.dark .ct-x:hover,html.dark .ct-icons button:hover{background:#2f2f2f;color:#fff}
      html.dark .ct-launch b{color:#fff}
    `;
    document.head.append(css);

    const root = mk('div', 'ct-root');
    root.id = 'ct-root';
    document.body.append(root);

    let panelW = Math.min(Math.max(+localStorage.getItem('ct-panel-w') || PANEL_W, 320), 900);
    document.documentElement.style.setProperty('--ct-w', panelW + 'px');
    let ranges = [];          // [{id, range}] for the current conversation
    let openId = null;
    let bubble = null;
    let menu = null;
    const hasHL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
    if (!hasHL) console.warn(TAG, 'CSS Custom Highlight API unavailable; highlights hidden, threads still listed.');

    // ---------- locate stored passages inside messages ----------
    function locate(container, text, before) {
      const map = []; // non-whitespace char index -> [node, offset]
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      let n, flat = '';
      while ((n = walker.nextNode())) {
        const s = n.nodeValue;
        for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) { map.push([n, i]); flat += s[i]; }
      }
      const t = squash(text);
      if (!t) return null;
      let at = -1;
      if (before) { const j = flat.indexOf(before + t); if (j >= 0) at = j + before.length; }
      if (at < 0) at = flat.indexOf(t);
      if (at < 0) return null;
      const r = document.createRange();
      const [sn, so] = map[at];
      const [en, eo] = map[at + t.length - 1];
      r.setStart(sn, so);
      r.setEnd(en, eo + 1);
      return r;
    }

    function threadsHere() {
      const c = convId();
      if (!c) return [];
      return Object.values(load().threads).filter((t) => t.conv === c).sort((a, b) => a.created - b.created);
    }

    function refresh() {
      const here = threadsHere();
      ranges = [];
      for (const t of here) {
        try {
          const m = msgById(t.msg);
          if (!m) continue;
          const r = locate(contentOf(m), t.text, t.before);
          if (r) ranges.push({ id: t.id, range: r });
        } catch (e) { console.warn(TAG, e); }
      }
      if (hasHL) {
        CSS.highlights.set('ct-thread', new Highlight(...ranges.filter((x) => x.id !== openId).map((x) => x.range)));
        CSS.highlights.set('ct-thread-active', new Highlight(...ranges.filter((x) => x.id === openId).map((x) => x.range)));
      }
      const pins = new Set(load().pins[convId()] || []);
      for (const m of messages()) {
        const want = pins.has(midOf(m));
        const c = contentOf(m);
        if (want && !c.hasAttribute('data-ct-pinned')) c.setAttribute('data-ct-pinned', '');
        if (!want && c.hasAttribute('data-ct-pinned')) c.removeAttribute('data-ct-pinned');
      }
      renderLauncher(here.length, pins.size);
    }

    // ---------- launcher + menu ----------
    const launch = mk('button', 'ct-launch');
    root.append(launch);
    function renderLauncher(nt, np) {
      launch.replaceChildren();
      if (!convId()) { launch.append(mk('span', null, 'Side threads: select text in a reply')); return; }
      launch.append(mk('span', null, '⑂'), mk('b', null, String(nt)), mk('span', null, nt === 1 ? 'thread' : 'threads'), mk('span', null, '·'), mk('b', null, String(np)), mk('span', null, np === 1 ? 'pin' : 'pins'), mk('span', null, '▾'));
      if (menu) buildMenu();
    }
    launch.addEventListener('click', () => { if (menu) closeMenu(); else { menu = mk('div', 'ct-menu'); root.append(menu); buildMenu(); } });
    function closeMenu() { menu?.remove(); menu = null; }
    function buildMenu() {
      menu.replaceChildren();
      const here = threadsHere();
      menu.append(mk('div', 'ct-sec', 'Side threads in this chat'));
      if (!here.length) menu.append(mk('div', 'ct-empty', 'Select text in any reply, then ask about it.'));
      for (const t of here) {
        const b = mk('button', 'ct-item', '“' + oneLine(t.text, 70) + '”' + (t.q ? ' — ' + oneLine(t.q, 40) : ''));
        b.addEventListener('click', () => { closeMenu(); openThread(t.id); });
        menu.append(b);
      }
      const d = load();
      const pins = d.pins[convId()] || [];
      menu.append(mk('div', 'ct-sec', 'Pinned messages'));
      if (!pins.length) menu.append(mk('div', 'ct-empty', 'Hover a message and press Pin.'));
      for (const id of pins) {
        const m = msgById(id);
        const label = m ? oneLine(contentOf(m).innerText, 80) : (d.pinText?.[id] || '(message not loaded)');
        const row = mk('div', 'ct-row');
        const b = mk('button', 'ct-item', (m && roleOf(m) === 'user' ? 'You: ' : '') + label);
        b.addEventListener('click', () => { closeMenu(); jumpTo(id); });
        const x = mk('button', 'ct-x', '✕'); x.title = 'Unpin';
        x.addEventListener('click', () => togglePin(id));
        row.append(b, x);
        menu.append(row);
      }
    }
    function jumpTo(id) {
      const m = msgById(id);
      if (!m) return toast('That message is not on screen. Scroll up to load it.');
      m.scrollIntoView({ behavior: 'smooth', block: 'center' });
      m.classList.remove('ct-flash'); void m.offsetWidth; m.classList.add('ct-flash');
    }

    // ---------- selection → bubble ----------
    function hideBubble() { bubble?.remove(); bubble = null; }
    function onSelectEnd(ev) {
      if (root.contains(ev.target)) return;
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return hideBubble();
        const text = sel.toString().trim();
        if (text.length < 2 || text.length > 4000) return hideBubble();
        const r = sel.getRangeAt(0);
        const el = (n) => (n.nodeType === 1 ? n : n.parentElement);
        const m1 = msgOf(r.startContainer);
        const m2 = msgOf(r.endContainer);
        if (!m1 || m1 !== m2 || roleOf(m1) !== 'assistant') return hideBubble();
        if (!convId()) return toast('Wait for this chat to get saved, then try again.');
        // text just before the selection, to tell repeated phrases apart
        const pre = document.createRange();
        pre.setStart(contentOf(m1), 0);
        pre.setEnd(r.startContainer, r.startOffset);
        const before = squash(pre.toString()).slice(-24);
        showBubble(r.getBoundingClientRect(), { msg: midOf(m1), text, before, source: contentOf(m1).innerText.slice(0, 15000) });
      }, 10);
    }
    function showBubble(rect, info) {
      hideBubble();
      bubble = mk('div', 'ct-bubble');
      const input = mk('input');
      input.placeholder = 'Ask about this in a side thread…';
      const go = mk('button', null, 'Thread ↗');
      bubble.append(input, go);
      root.append(bubble);
      const w = 300, h = 40;
      const left = Math.max(8, Math.min(window.innerWidth - w - 8 - (openId ? panelW : 0), rect.left + rect.width / 2 - w / 2));
      // below the selection: ChatGPT's own "Ask ChatGPT" popup sits above it
      const top = rect.bottom + 10 + h < window.innerHeight - 8 ? rect.bottom + 10 : Math.max(8, rect.top - h - 10);
      Object.assign(bubble.style, { left: left + 'px', top: top + 'px' });
      const submit = () => { const q = input.value.trim(); hideBubble(); window.getSelection()?.removeAllRanges(); createThread({ ...info, q }); };
      go.addEventListener('click', submit);
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submit(); } if (e.key === 'Escape') hideBubble(); });
    }
    document.addEventListener('mouseup', onSelectEnd);
    document.addEventListener('keyup', (e) => { if (e.shiftKey && !root.contains(e.target)) onSelectEnd(e); });
    document.addEventListener('mousedown', (e) => { if (bubble && !bubble.contains(e.target)) hideBubble(); if (menu && !menu.contains(e.target) && !launch.contains(e.target)) closeMenu(); }, true);

    // ---------- threads + panel ----------
    function createThread(info) {
      const d = load();
      const id = uid();
      d.threads[id] = { id, conv: convId(), msg: info.msg, text: info.text, before: info.before, source: info.source, q: info.q, created: Date.now(), url: null, seeded: false };
      save(d);
      openThread(id);
    }

    // The panel is built once. Each thread keeps its own iframe alive after closing (up to MAX_FRAMES),
    // so reopening is instant and a thread whose URL hasn't been reported yet isn't lost.
    const MAX_FRAMES = 5;
    const frames = new Map(); // id -> iframe (insertion order = least recently used first)
    const panel = mk('div', 'ct-panel');
    const grip = mk('div', 'ct-grip'); grip.title = 'Drag to resize';
    const head = mk('div', 'ct-head');
    const headMain = mk('div', 'ct-head-main');
    const titleEl = mk('div', 'ct-title');
    const quoteEl = mk('div', 'ct-quote'); quoteEl.title = 'Show this passage in the chat';
    headMain.append(titleEl, quoteEl);
    const icons = mk('div', 'ct-icons');
    const extBtn = mk('button', null, '↗'); extBtn.title = 'Open this thread in a new tab';
    const delBtn = mk('button', null, '🗑'); delBtn.title = 'Remove this thread (the ChatGPT chat stays in your history)';
    const closeBtn = mk('button', null, '✕'); closeBtn.title = 'Close panel (Esc)';
    icons.append(extBtn, delBtn, closeBtn);
    head.append(headMain, icons);
    const noteBox = mk('div');
    const frameBox = mk('div', 'ct-frames');
    panel.append(grip, head, noteBox, frameBox);
    root.append(panel);
    let watchdog = null;

    extBtn.addEventListener('click', () => { const u = openId && load().threads[openId]?.url; if (u) window.open(u, '_blank'); });
    delBtn.addEventListener('click', () => openId && removeThread(openId));
    closeBtn.addEventListener('click', closePanel);
    quoteEl.addEventListener('click', () => { const r = ranges.find((x) => x.id === openId); if (r) flashRange(r.range); else toast('That passage is not on screen in this chat.'); });

    function flashRange(range) {
      const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('ct-flash'); void el.offsetWidth; el.classList.add('ct-flash');
    }

    function makeFrame(id, src) {
      const f = mk('iframe', 'ct-frame');
      f.name = FRAME_PREFIX + id;
      f.src = src;
      f.setAttribute('allow', 'clipboard-read; clipboard-write; microphone');
      frames.set(id, f);
      frameBox.append(f);
      while (frames.size > MAX_FRAMES) {
        const [oldId, oldF] = frames.entries().next().value;
        if (oldId === id) break;
        oldF.remove(); frames.delete(oldId);
      }
      return f;
    }

    function showNote(text, actionLabel, action) {
      noteBox.replaceChildren();
      if (!text) return;
      const n = mk('div', 'ct-note', text + ' ');
      if (actionLabel) { const b = mk('button', null, actionLabel); b.addEventListener('click', action); n.append(b); }
      noteBox.append(n);
    }

    function showLost(id) {
      const t = load().threads[id];
      if (!t || openId !== id) return;
      frames.get(id)?.remove(); frames.delete(id);
      const box = mk('div', 'ct-empty-panel');
      box.append(mk('div', null, 'ChatGPT couldn\'t reopen this thread\'s chat. Chats made while logged out aren\'t saved, and deleted chats are gone.'));
      const again = mk('button', null, 'Ask again in a new chat');
      again.addEventListener('click', () => { patchThread(id, { seeded: false, url: null }); box.remove(); openThread(id); });
      box.append(again);
      box.dataset.for = id;
      [...frameBox.querySelectorAll('.ct-empty-panel')].forEach((e) => e.remove());
      for (const f of frames.values()) f.hidden = true;
      frameBox.append(box);
      extBtn.disabled = true;
    }

    function openThread(id) {
      const t = load().threads[id];
      if (!t) return;
      openId = id;
      clearTimeout(watchdog);
      showNote('');
      [...frameBox.querySelectorAll('.ct-empty-panel')].forEach((e) => e.remove());
      titleEl.textContent = t.q ? oneLine(t.q, 80) : 'Side thread';
      quoteEl.textContent = t.text;
      extBtn.disabled = !t.url;

      let f = frames.get(id);
      if (f) { frames.delete(id); frames.set(id, f); } // mark as recently used
      else if (t.url) f = makeFrame(id, t.url);
      else if (!t.seeded) f = makeFrame(id, '/');
      for (const [fid, fr] of frames) fr.hidden = fid !== id;
      if (!f) showLost(id);

      if (!t.seeded && !t.url) {
        // if ChatGPT refuses to run inside the panel, offer a popup window instead
        watchdog = setTimeout(() => {
          const cur = load().threads[id];
          if (openId !== id || !cur || cur.seeded || cur.url) return;
          showNote('ChatGPT didn\'t load in the panel.', 'Open as a popup window', () => window.open('/', FRAME_PREFIX + id, 'width=480,height=860'));
        }, 20000);
      }
      if (t.seedError) showNote(t.seedError);

      panel.classList.add('ct-on');
      document.documentElement.classList.add('ct-open');
      refresh();
    }

    function closePanel() {
      if (!openId) return;
      openId = null;
      clearTimeout(watchdog);
      panel.classList.remove('ct-on');
      document.documentElement.classList.remove('ct-open');
      refresh();
    }

    function removeThread(id) {
      const d = load();
      const t = d.threads[id];
      if (!t) return;
      delete d.threads[id];
      save(d);
      closePanel();
      const f = frames.get(id); f?.remove(); frames.delete(id);
      toast('Side thread removed. Its ChatGPT chat stays in your history.', 'Undo', () => {
        const d2 = load(); d2.threads[id] = t; save(d2); refresh();
      });
    }

    // resize by dragging the panel's left edge
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      document.documentElement.classList.add('ct-resizing');
      panel.classList.add('ct-resizing');
      const move = (ev) => {
        panelW = Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, 320), Math.min(900, window.innerWidth - 360)));
        document.documentElement.style.setProperty('--ct-w', panelW + 'px');
      };
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        document.documentElement.classList.remove('ct-resizing'); panel.classList.remove('ct-resizing');
        localStorage.setItem('ct-panel-w', String(panelW));
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !openId || bubble) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      closePanel();
    });

    let toastEl = null;
    function toast(msg, action, fn) {
      toastEl?.remove();
      toastEl = mk('div', 'ct-toast');
      toastEl.append(mk('span', null, msg));
      if (action) { const b = mk('button', null, action); b.addEventListener('click', () => { toastEl?.remove(); toastEl = null; fn(); }); toastEl.append(b); }
      root.append(toastEl);
      const me = toastEl;
      setTimeout(() => { if (toastEl === me) { me.remove(); toastEl = null; } }, 8000);
    }

    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || !e.data.ct) return;
      if (e.data.ct === 'thread-url' && e.data.id === openId) extBtn.disabled = false;
      if (e.data.ct === 'thread-lost') showLost(e.data.id);
    });
    window.addEventListener('storage', (e) => { if (e.key === KEY) schedule(); });

    // ---------- click a highlight → reopen its thread ----------
    function hitThread(x, y) {
      if (!ranges.length) return null;
      let node, off;
      if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (!p) return null; node = p.offsetNode; off = p.offset; }
      else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (!r) return null; node = r.startContainer; off = r.startOffset; }
      else return null;
      for (const { id, range } of ranges) {
        try {
          if (range.isPointInRange(node, off)) {
            if (node === range.endContainer && off === range.endOffset) continue; // caret exactly at the end
            return id;
          }
        } catch (_) { /* different documents etc. */ }
      }
      return null;
    }
    document.addEventListener('click', (e) => {
      if (root.contains(e.target) || e.button !== 0) return;
      { const m = msgOf(e.target); if (!m || roleOf(m) !== 'assistant') return; }
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const id = hitThread(e.clientX, e.clientY);
      if (id) openThread(id);
    });
    let hoverRaf = 0;
    let lastMove = null;
    document.addEventListener('mousemove', (ev) => {
      if (ev.buttons) return;
      lastMove = ev; // always handle the latest position, not the first one in the frame
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        const e = lastMove;
        const mm = msgOf(e.target); const inMsg = mm && roleOf(mm) === 'assistant';
        document.documentElement.classList.toggle('ct-hand', !!(inMsg && hitThread(e.clientX, e.clientY)));
        pinHover(e);
      });
    });

    // ---------- pins ----------
    // The button sits in the left margin beside the hovered message (its whole row counts as hover),
    // stays for a moment after the pointer leaves, and follows scrolling.
    const pinBtn = mk('button', 'ct-pinbtn');
    pinBtn.style.display = 'none';
    root.append(pinBtn);
    let pinTarget = null;
    let pinHideTimer = 0;
    const isPinned = (m) => (load().pins[convId()] || []).includes(midOf(m));
    function placePin() {
      if (!pinTarget || !pinTarget.isConnected) return hidePin();
      const r = contentOf(pinTarget).getBoundingClientRect();
      if (r.bottom < 40 || r.top > window.innerHeight - 20) { pinBtn.style.display = 'none'; return; }
      pinBtn.style.display = 'block';
      pinBtn.style.left = '-999px';
      const fits = (left, bw, top, bh) => {
        if (left <= 4) return false;
        const under = document.elementFromPoint(left + 4, top + bh / 2);
        return !!under && !under.closest('nav, aside, #stage-slideover-sidebar, [data-testid="stage-slideover-sidebar"]');
      };
      // right edge stays clear of the text, so drag-selecting from a line start still works
      setPinLabel(false);
      let bw = pinBtn.getBoundingClientRect().width || 70;
      const bh = pinBtn.getBoundingClientRect().height || 28;
      const top = Math.max(8, Math.min(r.top, r.bottom - bh));
      let left = r.left - bw - 14;
      let spot = 'gutter';
      if (!fits(left, bw, top, bh)) {
        setPinLabel(true);
        bw = pinBtn.getBoundingClientRect().width || 30;
        left = r.left - bw - 8;
        if (!fits(left, bw, top, bh)) spot = 'above';
      }
      pinBtn.dataset.spot = spot;
      if (spot === 'above') {
        // no usable gutter: sit just above the content's top-right corner, never over the text
        left = Math.min(r.right, window.innerWidth - (openId ? panelW : 0) - 8) - bw;
        pinBtn.style.top = Math.max(4, r.top - bh - 4) + 'px';
      } else pinBtn.style.top = top + 'px';
      pinBtn.style.left = Math.max(4, left) + 'px';
    }
    function setPinLabel(compact) {
      const pinned = pinTarget && isPinned(pinTarget);
      pinBtn.textContent = compact ? '📌' : (pinned ? '📌 Unpin' : '📌 Pin');
      pinBtn.title = pinned ? 'Unpin: remove from pinned messages' : 'Pin: add to pinned messages (list at top right)';
      pinBtn.setAttribute('aria-label', pinned ? 'Unpin' : 'Pin');
      pinBtn.classList.toggle('ct-pinned', !!pinned);
    }
    function pinHover(e) {
      if (pinBtn.contains(e.target)) { clearTimeout(pinHideTimer); return; }
      const m = msgOf(e.target);
      if (!m || !convId()) {
        if (pinTarget && !pinHideTimer) pinHideTimer = setTimeout(() => { pinHideTimer = 0; hidePin(); }, 900);
        return;
      }
      clearTimeout(pinHideTimer); pinHideTimer = 0;
      if (m === pinTarget && pinBtn.style.display === 'block') return;
      pinTarget = m;
      placePin();
    }
    pinBtn.addEventListener('mouseenter', () => { clearTimeout(pinHideTimer); pinHideTimer = 0; });
    pinBtn.addEventListener('mouseleave', () => { if (!pinHideTimer) pinHideTimer = setTimeout(() => { pinHideTimer = 0; hidePin(); }, 900); });
    function hidePin() { pinBtn.style.display = 'none'; pinTarget = null; clearTimeout(pinHideTimer); pinHideTimer = 0; }
    function togglePin(id, el) {
      const d = load();
      const c = convId();
      const list = d.pins[c] || (d.pins[c] = []);
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      else { list.push(id); (d.pinText || (d.pinText = {}))[id] = el ? oneLine(contentOf(el).innerText, 80) : ''; }
      save(d);
      refresh();
      return i < 0;
    }
    pinBtn.addEventListener('click', () => {
      if (!pinTarget) return;
      togglePin(midOf(pinTarget), pinTarget);
      placePin();
    });
    let scrollRaf = 0;
    window.addEventListener('scroll', (e) => {
      if (root.contains(e.target) || scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; if (pinTarget) placePin(); });
    }, true);

    // ---------- keep in sync with ChatGPT re-rendering and navigation ----------
    let timer = 0;
    function schedule() { clearTimeout(timer); timer = setTimeout(() => { try { refresh(); } catch (e) { console.warn(TAG, e); } }, 300); }
    new MutationObserver((muts) => {
      if (muts.every((m) => root.contains(m.target) || m.target === document.documentElement)) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });

    let href = location.href;
    setInterval(() => {
      if (location.href === href) return;
      const prevConv = (new URL(href).pathname.match(/\/u?c\/([\w-]+)/) || [])[1];
      href = location.href;
      if (openId && prevConv && prevConv !== convId()) closePanel();
      hideBubble(); closeMenu();
      schedule();
    }, 500);

    refresh();
    console.log(TAG, 'ready', hasHL ? '(highlights on)' : '(no highlight API)');
  }
})();
