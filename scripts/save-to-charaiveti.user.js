// ==UserScript==
// @name         Save to Charaiveti
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.1.1
// @description  A small floating button on every site: save the page (and any selected text) to Charaiveti's Inbox or Opportunities.
// @match        *://*/*
// @exclude      https://tasks.aayush.world/*
// @noframes
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_openInTab
// @connect      tasks.aayush.world
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/save-to-charaiveti.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/save-to-charaiveti.user.js
// ==/UserScript==

(() => {
  'use strict';
  const ORIGIN = 'https://tasks.aayush.world';
  if (window.top !== window || location.origin === ORIGIN) return;

  const HOST = location.hostname;
  const SIZE = 28, EDGE = 12, DRAG_PX = 4, SUCCESS_MS = 1500, NOTICE_MS = 4000;
  const LABEL = { inbox: 'Saved to Inbox', opportunities: 'Added to Opportunities' };
  const SIGN_IN = { inbox: 'Sign in to finish saving', opportunities: 'Saved to Inbox after sign-in. Move it to Opportunities there.' };
  const UNREACHABLE = 'Couldn’t reach Charaiveti';

  // ── Storage (per hostname) ─────────────────────────────────
  const read = (key, fallback) => { const all = GM_getValue(key, {}); return HOST in all ? all[HOST] : fallback; };
  const write = (key, value) => { const all = GM_getValue(key, {}); if (value === undefined) delete all[HOST]; else all[HOST] = value; GM_setValue(key, all); };

  // ── Capture payload ────────────────────────────────────────
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    // crypto.randomUUID only exists on https pages; getRandomValues works everywhere.
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const selectionText = () => String(window.getSelection() || '').trim();
  const payload = text => ({ id: uuid(), url: location.href, title: document.title.trim().slice(0, 1000), text: text.slice(0, 10000) });

  // ── API ────────────────────────────────────────────────────
  const post = (path, body) => new Promise(resolve => GM_xmlhttpRequest({
    method: 'POST', url: ORIGIN + path, headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(body), timeout: 20000,
    onload: r => { let json = null; try { json = JSON.parse(r.responseText); } catch {} resolve({ status: r.status, json }); },
    onerror: () => resolve({ status: 0 }), ontimeout: () => resolve({ status: 0 }),
  }));
  const failure = r => r.status === 0 ? UNREACHABLE : r.json?.error || `Charaiveti returned ${r.status}`;

  // Both steps are idempotent per id, so a retry repeats them with the same payload.
  async function send({ action, capture }) {
    let r = await post('/api/capture', capture);
    if (r.status >= 200 && r.status < 300) {
      if (action === 'inbox') return { ok: true };
      r = await post('/api/opportunities/from-inbox', { ids: [capture.id] });
      if (r.status >= 200 && r.status < 300) return { ok: true };
    }
    if (r.status === 401) {
      // The app's login keeps this fragment and saves the capture (same id) after sign-in.
      GM_openInTab(`${ORIGIN}/capture#${new URLSearchParams({ url: capture.url, title: capture.title, text: capture.text, id: capture.id })}`, { active: true });
      return { signIn: true };
    }
    return { error: failure(r) };
  }

  // ── UI ─────────────────────────────────────────────────────
  const NS = 'http://www.w3.org/2000/svg';
  const icon = (...paths) => {
    const s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    for (const d of paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
  };
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const CSS = `
    :host { color-scheme: light; }
    * { box-sizing: border-box; }
    .wrap { position: relative; user-select: none; -webkit-user-select: none; width: ${SIZE}px; height: ${SIZE}px; font: 500 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; letter-spacing: normal; text-transform: none; }
    button { all: unset; box-sizing: border-box; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    button:focus-visible { outline: 2px solid #2d6b3a; outline-offset: 2px; box-shadow: 0 0 0 2px #faf6ef; }
    .dot { position: relative; z-index: 1; display: grid; place-items: center; width: ${SIZE}px; height: ${SIZE}px; border-radius: 50%; background: #faf6ef; color: #2d6b3a; border: 1px solid rgba(45,107,58,.35); box-shadow: 0 1px 4px rgba(0,0,0,.18); opacity: .55; transition: opacity .15s, transform .15s; touch-action: none; }
    .dot svg { width: 15px; height: 15px; }
    .wrap:hover .dot, .wrap:focus-within .dot, .wrap:not(.idle) .dot { opacity: 1; }
    .dragging .dot { cursor: grabbing; transform: scale(1.08); }
    .row { position: absolute; top: 0; right: ${SIZE}px; display: flex; flex-direction: row-reverse; gap: 6px; width: max-content; height: ${SIZE}px; padding: 0 6px; align-items: center; white-space: nowrap; visibility: hidden; opacity: 0; transform: translateX(6px); transition: opacity .15s, transform .15s, visibility 0s .15s; }
    .flip .row { right: auto; left: ${SIZE}px; flex-direction: row; transform: translateX(-6px); }
    .pill, .note { height: 24px; padding: 0 11px; border-radius: 12px; display: inline-flex; align-items: center; background: #faf6ef; color: #2d6b3a; border: 1px solid rgba(45,107,58,.35); box-shadow: 0 1px 4px rgba(0,0,0,.18); }
    .pill:hover { background: #2d6b3a; color: #faf6ef; }
    .note { display: none; width: max-content; max-width: min(340px, 70vw); white-space: normal; line-height: 1.25; height: auto; min-height: 24px; padding: 5px 11px; cursor: default; }
    .wrap.idle:not(.dragging):is(:hover, :focus-within) .row, .wrap.done .row, .wrap.notice .row, .wrap.error:is(:hover, :focus-within) .row { visibility: visible; opacity: 1; transform: none; transition: opacity .15s, transform .15s; }
    .wrap:not(.idle) .pill { display: none; }
    .wrap:is(.done, .notice, .error) .note { display: inline-flex; }
    .error .note { color: #8a2f1f; border-color: rgba(232,106,80,.6); }
    .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(45,107,58,.25); border-top-color: #2d6b3a; animation: spin .8s linear infinite; }
    .coral { width: 12px; height: 12px; border-radius: 50%; background: #e86a50; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    @media (prefers-reduced-motion: reduce) { *, .row { transition: none !important; } .spin { animation-duration: 2.4s; } .dragging .dot { transform: none; } }
  `;

  const host = document.createElement('charaiveti-save');
  const root = host.attachShadow({ mode: 'closed' });
  try { const sheet = new window.CSSStyleSheet(); sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet]; }
  catch { root.append(mk('style', null, CSS)); }  // Strict-CSP pages may still block this one.

  const wrap = mk('div', 'wrap idle');
  const dot = mk('button', 'dot');
  const inboxPill = mk('button', 'pill', 'Inbox');
  const oppPill = mk('button', 'pill', 'Opportunities');
  const note = mk('span', 'note');
  const live = mk('span', 'sr');
  live.setAttribute('role', 'status');
  inboxPill.setAttribute('aria-label', 'Save this page to Charaiveti Inbox');
  oppPill.setAttribute('aria-label', 'Add this page to Charaiveti Opportunities');
  const row = mk('div', 'row');
  row.append(inboxPill, oppPill, note);
  wrap.append(dot, row, live);
  root.append(wrap);

  // ── Visibility ─────────────────────────────────────────────
  // When hidden on this site, the button still appears while a menu-command save shows its feedback.
  for (const [k, v] of Object.entries({ all: 'initial', position: 'fixed', 'z-index': '2147483647', width: `${SIZE}px`, height: `${SIZE}px`, display: 'block' })) host.style.setProperty(k, v, 'important');
  const visible = () => (state !== 'idle' || !read('hidden', false)) && !document.fullscreenElement;
  const sync = () => host.style.setProperty('display', visible() ? 'block' : 'none', 'important');
  document.addEventListener('fullscreenchange', sync);

  // ── State ──────────────────────────────────────────────────
  let state = 'idle', pending = null, timer = 0, snapshot = '';
  function show(next, message = '') {
    clearTimeout(timer);
    state = next;
    wrap.className = `wrap ${next}` + (wrap.classList.contains('flip') ? ' flip' : '');
    note.textContent = next === 'error' ? `${message} · Click to retry` : message;
    live.textContent = message;
    dot.replaceChildren(next === 'saving' ? mk('span', 'spin') : next === 'error' ? mk('span', 'coral') : next === 'done' ? icon('M20 6 9 17l-5-5')
      : icon('M22 12h-6l-2 3h-4l-2-3H2', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'));
    const label = { idle: 'Save this page to Charaiveti Inbox', saving: 'Saving to Charaiveti…', error: `${message}. Retry saving to Charaiveti` }[next] || message;
    dot.setAttribute('aria-label', label);
    if (next === 'error') dot.title = message; else dot.removeAttribute('title');
    sync();
    if (next === 'done' || next === 'notice') timer = setTimeout(() => show('idle'), next === 'done' ? SUCCESS_MS : NOTICE_MS);
  }

  async function save(action, text) {
    if (state === 'saving') return;
    if (state !== 'error' || !pending) pending = { action, capture: payload(text) };
    show('saving');
    const result = await send(pending);
    if (result.error) return show('error', result.error);
    const done = pending.action;
    pending = null;
    if (result.signIn) show('notice', SIGN_IN[done]);
    else show('done', LABEL[done]);
  }

  // Clicking the widget clears the page selection, so read it before the click lands.
  const takeSnapshot = () => { snapshot = selectionText(); };
  host.addEventListener('mouseenter', takeSnapshot);
  host.addEventListener('pointerdown', takeSnapshot, true);
  host.addEventListener('focusin', () => { const s = selectionText(); if (s) snapshot = s; });
  const clickSave = action => () => save(action, snapshot);
  inboxPill.addEventListener('click', clickSave('inbox'));
  oppPill.addEventListener('click', clickSave('opportunities'));
  dot.addEventListener('click', e => {
    if (suppressClick) { suppressClick = false; e.preventDefault(); return; }
    if (state === 'error' && pending) save(pending.action, '');
    else if (state === 'idle') save('inbox', snapshot);
  });

  // ── Position & drag ────────────────────────────────────────
  // Stored as distance from the top-right corner, so the default follows window resizes.
  let pos = read('position', null) || { right: EDGE, top: EDGE };
  const clamp = p => ({
    right: Math.round(Math.min(Math.max(p.right, 0), Math.max(innerWidth - SIZE, 0))),
    top: Math.round(Math.min(Math.max(p.top, 0), Math.max(innerHeight - SIZE, 0))),
  });
  function place(p) {
    const c = clamp(p);
    host.style.setProperty('right', `${c.right}px`, 'important');
    host.style.setProperty('top', `${c.top}px`, 'important');
    wrap.classList.toggle('flip', innerWidth - c.right - SIZE / 2 < innerWidth / 2);
    return c;
  }

  // Tracked on window: a quick drag leaves the 28px circle before it crosses the threshold.
  let drag = null, suppressClick = false;
  const onMove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    if (!drag.moved) { drag.moved = true; wrap.classList.add('dragging'); }
    e.preventDefault();
    pos = place({ right: drag.from.right - dx, top: drag.from.top + dy });
  };
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    removeEventListener('pointermove', onMove, true);
    removeEventListener('pointerup', endDrag, true);
    removeEventListener('pointercancel', endDrag, true);
    if (drag.moved) { suppressClick = true; write('position', pos); wrap.classList.remove('dragging'); setTimeout(() => { suppressClick = false; }, 400); }
    drag = null;
  };
  dot.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: clamp(pos), moved: false };
    addEventListener('pointermove', onMove, true);
    addEventListener('pointerup', endDrag, true);
    addEventListener('pointercancel', endDrag, true);
  });
  addEventListener('resize', () => place(pos));

  // ── Menu ───────────────────────────────────────────────────
  let menuIds = [];
  function menu() {
    if (typeof GM_unregisterMenuCommand === 'function') for (const id of menuIds) GM_unregisterMenuCommand(id);
    const hidden = read('hidden', false);
    menuIds = [
      GM_registerMenuCommand(hidden ? 'Show button on this site' : 'Hide button on this site', () => { write('hidden', hidden ? undefined : true); sync(); menu(); }),
      GM_registerMenuCommand('Reset button position', () => { write('position', undefined); pos = place({ right: EDGE, top: EDGE }); }),
      GM_registerMenuCommand('Save this page to Inbox', () => save('inbox', selectionText())),
      GM_registerMenuCommand('Save this page to Opportunities', () => save('opportunities', selectionText())),
    ];
  }

  show('idle');
  place(pos);
  sync();
  menu();
  // Some apps (e.g. Greenhouse's React board, after a hydration error) re-render the whole
  // document and drop foreign nodes. Watch only <html>'s direct children and put the button back.
  const attach = () => { if (!host.isConnected) document.documentElement.append(host); };
  const keeper = new MutationObserver(() => { attach(); keeper.observe(document.documentElement, { childList: true }); });
  attach();
  keeper.observe(document, { childList: true });
  keeper.observe(document.documentElement, { childList: true });
})();
