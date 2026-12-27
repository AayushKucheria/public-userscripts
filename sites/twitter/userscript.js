// ==UserScript==
// @name         X Places
// @namespace    aayush.world
// @version      0.7.1
// @description  A board of places with a compact drawer and Following / For you in Wilderness. Manual native list loading and account-scoped snapshots; no API replay.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @grant        unsafeWindow
// @run-at       document-start
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/x-places.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/x-places.user.js
// ==/UserScript==

(function () {
  'use strict';
  const TAG = '[Places]';
  const KEY = 'xplaces.v1';
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };


  // Read native responses only. No request construction, replay or header storage.
  function accountId() {
    try {
      const value = document.cookie.split('; ').find(c => c.startsWith('twid='));
      const id = value && decodeURIComponent(value.slice(5)).replace(/^"|"$/g, '').match(/^u=(\d+)$/);
      return id ? id[1] : null;
    } catch (e) { return null; }
  }
  let activeAccount = accountId(), pending = null, stopped = null;
  let updateUI = () => {};
  function timelineMeta(raw) {
    try {
      const url = new URL(raw, location.origin);
      if (url.origin !== location.origin) return null;
      const op = (url.pathname.match(/graphql\/[^/]+\/(ListLatestTweetsTimeline|HomeLatestTimeline|HomeTimeline)$/) || [])[1];
      if (!op) return null;
      const v = JSON.parse(url.searchParams.get('variables') || '{}');
      const key = op === 'HomeLatestTimeline' ? 'following' : op === 'HomeTimeline' ? 'for-you' : /^\d+$/.test(v.listId || '') ? String(v.listId) : null;
      return key ? { key, cursor: v.cursor, account: accountId(), operation: pending } : null;
    } catch (e) { return null; }
  }
  function finish(message) {
    if (pending) clearTimeout(pending.timer);
    pending = null;
    updateUI(message);
  }
  function stop(reason) {
    stopped = 'Fetching stopped (' + reason + '). Please reload the page to resume.';
    finish(stopped);
  }
  function syncAccount() {
    const id = accountId();
    if (id === activeAccount) return false;
    activeAccount = id;
    finish('Account changed. Snapshots are separate for each account.');
    return true;
  }
  function captureTimeline(meta, status, data) {
    if (!meta) return;
    syncAccount();
    if (!meta.account || meta.account !== activeAccount) return;
    if ([401, 403, 404, 429].includes(status)) { stop('HTTP ' + status); return; }
    if (data && Array.isArray(data.errors) && data.errors.length) { stop('timeline error'); return; }
    if (stopped || status !== 200 || !data || document.hidden) return;
    // Ignore late responses from a timed out/cancelled manual operation.
    if (meta.operation && meta.operation !== pending) return;
    try {
      const tweets = parseTweets(data);
      const old = snapshots[activeAccount] && snapshots[activeAccount][meta.key];
      const append = !!meta.cursor;
      const merged = append ? [...((old && old.tweets) || []), ...tweets] : tweets;
      const seen = new Set();
      snapshots[activeAccount] = snapshots[activeAccount] || {};
      snapshots[activeAccount][meta.key] = {
        fetchedAt: Date.now(),
        tweets: merged.filter(t => { if (seen.has(t.id)) return false; seen.add(t.id); return true; }).slice(0, 200),
      };
      saveCache();
      if (pending && pending.key === meta.key && pending.account === meta.account &&
          (pending.more ? !!meta.cursor : !meta.cursor)) finish();
      else updateUI();
    } catch (e) { console.warn(TAG, 'Could not read timeline response', e); }
  }
  // In Firefox (Zen) X's CSP forces Violentmonkey into a sandbox, so hook the PAGE's
  // XHR/fetch via unsafeWindow and exportFunction. Still read-only observation.
  const PW = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const exp = (fn, target) => typeof exportFunction === 'function' ? exportFunction(fn, target) : fn;
  const xhrMeta = new WeakMap();
  const XP = PW.XMLHttpRequest.prototype, originalOpen = XP.open;
  XP.open = exp(function (method, url) {
    const xhr = this;
    const result = originalOpen.apply(xhr, arguments);
    const first = !xhrMeta.has(xhr);
    xhrMeta.set(xhr, String(method).toUpperCase() === 'GET' ? timelineMeta(String(url)) : null);
    if (first) {
      xhr.addEventListener('load', exp(() => {
        const meta = xhrMeta.get(xhr); if (!meta) return;
        let data = null;
        try { const rt = xhr.responseType;
          data = rt === 'json' ? JSON.parse(JSON.stringify(xhr.response)) :
            !rt || rt === 'text' ? JSON.parse(xhr.responseText) : null; } catch (e) {}
        captureTimeline(meta, xhr.status, data);
      }, PW));
      xhr.addEventListener('error', exp(() => {
        const meta = xhrMeta.get(xhr);
        if (meta && pending && meta.operation === pending) finish("Couldn't load — try again.");
      }, PW));
    }
    return result;
  }, PW);
  if (PW.fetch) {
    const originalFetch = PW.fetch;
    PW.fetch = exp(function (input, init) {
      let meta = null;
      try {
        meta = String((init && init.method) || (input && input.method) || 'GET').toUpperCase() === 'GET'
          ? timelineMeta(typeof input === 'string' ? input : input && (input.url || String(input))) : null;
      } catch (e) {}
      const result = originalFetch.apply(PW, arguments);
      if (meta) {
        // Side observation: X gets its original promise and response unchanged.
        result.then(exp(response => {
          if ([401, 403, 404, 429].includes(response.status)) { captureTimeline(meta, response.status, null); return; }
          try { response.clone().text().then(exp(t => { let d = null; try { d = JSON.parse(t); } catch (e) {} captureTimeline(meta, response.status, d); }, PW)); } catch (e) {}
        }, PW), exp(() => { if (pending && meta.operation === pending) finish("Couldn't load — try again."); }, PW));
      }
      return result;
    }, PW);
  }

  function parseTweets(j) {
    const out = [], seen = new Set();
    (function w(o) {
      if (!o || typeof o !== 'object') return;
      if (o.__typename === 'Tweet' && o.legacy && o.rest_id) {
        if (seen.has(o.rest_id)) return; seen.add(o.rest_id);
        const L = o.legacy, rt = L.retweeted_status_result && L.retweeted_status_result.result;
        const src = rt && (rt.tweet || rt).legacy ? (rt.tweet || rt) : o;
        const user = r => { const u = r && r.core && r.core.user_results && r.core.user_results.result || {}; return { h: (u.core && u.core.screen_name) || (u.legacy && u.legacy.screen_name), n: (u.core && u.core.name) || (u.legacy && u.legacy.name), av: (u.avatar && u.avatar.image_url) || (u.legacy && u.legacy.profile_image_url_https) }; };
        const a = user(src), by = rt ? user(o) : null;
        const media = (((src.legacy.extended_entities || src.legacy.entities || {}).media) || [])[0];
        let text = (src.note_tweet && src.note_tweet.note_tweet_results && src.note_tweet.note_tweet_results.result && src.note_tweet.note_tweet_results.result.text) || src.legacy.full_text || '';
        if (media) text = text.replace(media.url, '');
        out.push({ id: src.rest_id, authorHandle: a.h, authorName: a.n, avatarUrl: a.av, repostedBy: by && by.h, text: text.trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), createdAt: Date.parse(src.legacy.created_at), mediaUrls: media ? [media.media_url_https] : [], url: '/' + a.h + '/status/' + src.rest_id });
        return;
      }
      for (const v of Object.values(o)) w(v);
    })(j);
    return out;
  }

  // ---------- state ----------
  const SEED_LISTS = {
    '1367900976565391363': 'AI', '1501587318347546629': 'AI Alignment', '1833150886203502695': 'Body',
    '1353697548670808067': 'Climate', '1353696743444148225': 'Decentralization', '1316064464974774275': 'Design',
    '1833149152504512745': 'Food', '1373661737875034117': 'Get Involved', '1356595890367188997': 'India',
    '1467537514592407562': 'Love', '1200896601763581957': 'Main', '1524527477242089472': 'Meatspace',
    '1316067419480301568': 'Metathinking', '1719092969473524046': 'Network State', '1366723087920726024': 'Rationality + EA',
    '1316065328141602818': 'Science', '1316438293773516807': 'Test', '1185207859728076800': 'AGI Safety',
    '1564464489767923712': 'Fun EA twitter', '1291728370825334784': 'Progress Studies!', '83102521': 'Rationalists',
    '810352678735781888': 'Reading',
  };
  const SEED = () => ({
    lists: Object.fromEntries(Object.entries(SEED_LISTS).map(([id, name]) => [id, { name, peek: [] }])),
    tiers: [
      { name: 'Tier 1', ids: ['1501587318347546629', '1316067419480301568', '1316064464974774275'] },
      { name: 'Tier 2', ids: ['1367900976565391363', '1185207859728076800', '1316065328141602818', '1353696743444148225'] },
      { name: 'Tier 3', ids: ['1200896601763581957', '1366723087920726024', '1291728370825334784', '1719092969473524046'] },
    ],
  });
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || SEED(); } catch (e) { S = SEED(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn(TAG, e); } };
  const placed = () => new Set(S.tiers.flatMap(t => t.ids));
  const shelf = () => Object.keys(S.lists).filter(id => !placed().has(id));
  const order = () => S.tiers.flatMap(t => t.ids.map(id => ({ id, tier: t.name })));
  const currentListId = () => (location.pathname.match(/^\/i\/lists\/(\d+)\/?$/) || [])[1];

  // ---------- navigation (stay inside X's SPA) ----------
  function go(path, force = false) {
    if (!force && location.pathname === path) return;
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }
  const ago = ms => { const s = (Date.now() - ms) / 1000; return s < 3600 ? Math.max(1, Math.round(s / 60)) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : Math.round(s / 86400) + 'd'; };

  // Account-scoped snapshots. Old unscoped snapshots cannot be safely attributed.
  const CKEY = 'xplaces.snapshots.v2';
  let snapshots = {};
  try { snapshots = JSON.parse(localStorage.getItem(CKEY)) || {}; } catch (e) {}
  try { localStorage.removeItem('xplaces.tpl'); localStorage.removeItem('xplaces.cache'); } catch (e) {}
  const saveCache = () => {
    try { localStorage.setItem(CKEY, JSON.stringify(snapshots)); }
    catch (e) { console.warn(TAG, e); }
  };
  const snapshotFor = key => activeAccount && snapshots[activeAccount] && snapshots[activeAccount][key];

  const ORG_COLORS = {
    'groundless': '#a3b894', 'imbue': '#bf96dc', 'zed ide': '#6fa7df',
    'tldraw': '#efb964', 'ink&switch': '#d4997f', 'meaning alignment ins': '#88bcb7',
    'eleuther ai': '#a3a4da', 'zen browser': '#caaa83', 'forethought': '#94bba5',
  };
  function accent(list) {
    if (/^#[0-9a-f]{6}$/i.test(list.color || '')) return list.color;
    const name = (list.name || '').toLowerCase();
    if (ORG_COLORS[name]) return ORG_COLORS[name];
    // Stable, subdued differentiation for topic lists as well.
    const palette = ['#789caf', '#9d91b5', '#9baa82', '#b59a78', '#80a9a2', '#b58c98'];
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return palette[(hash >>> 0) % palette.length];
  }

  function init() {
  // ---------- styles ----------
  const css = mk('style');
  css.textContent = `
  .xp-btn{position:fixed;left:16px;bottom:16px;z-index:10000;background:#1d9bf0;color:#fff;border:0;border-radius:999px;padding:10px 16px;font:600 14px system-ui;cursor:pointer;box-shadow:0 4px 14px #0006}
  .xp-board{position:fixed;inset:0;z-index:9998;background:#0b0d10;color:#e7e9ea;font:14px system-ui;overflow:auto;padding:24px 28px 90px;display:none}
  .xp-board.on{display:block}
  html.xp-overlay #react-root{visibility:hidden}
  .xp-banner{padding:10px 12px;border:1px solid #665231;border-radius:8px;margin-bottom:16px;color:#e9c889}
  .xp-bh button:disabled{opacity:.4;cursor:default}
  .xp-head{display:flex;align-items:center;gap:14px;margin-bottom:16px;position:relative}
  .xp-head h1{font-size:22px;margin:0}.xp-muted{color:#8b98a5;font-size:12px}
  .xp-head>button{margin-left:auto;background:#16181c;border:1px solid #2f3336;color:#e7e9ea;border-radius:8px;padding:5px 12px;cursor:pointer}
  .xp-tier{margin:0 0 22px}
  .xp-tname{font:700 12px system-ui;letter-spacing:.12em;text-transform:uppercase;color:#8b98a5;margin:0 0 8px;cursor:text}
  .xp-row{display:flex;gap:12px;overflow-x:auto;padding:4px;border-radius:14px;border:1px dashed transparent;min-height:80px}
  .xp-row.drop{border-color:#1d9bf0;background:#1d9bf011}
  .xp-box{flex:0 0 340px;height:360px;background:#16181c;border:1px solid #2f3336;border-left:3px solid var(--xp-accent,#2f3336);border-radius:14px;display:flex;flex-direction:column;overflow:hidden}
  .xp-row.t0 .xp-box{flex-basis:400px;height:520px}
  .xp-bh{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #2f3336;cursor:grab;background:#1b1e23}
  .xp-bh b{font-size:15px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .xp-bh button{background:none;border:0;color:#8b98a5;cursor:pointer;font-size:13px;padding:2px 4px}
  .xp-bh button:hover{color:#e7e9ea}
  .xp-feed{flex:1;overflow-y:auto;overscroll-behavior:contain}
  .xp-tw{display:flex;gap:9px;padding:10px 12px;border-bottom:1px solid #22262b;cursor:pointer}
  .xp-tw:hover{background:#1d2026}
  .xp-tw img.av{width:32px;height:32px;border-radius:50%;flex:none}
  .xp-tw .bd{min-width:0;flex:1}
  .xp-tw .who{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .xp-tw .who span{color:#8b98a5}
  .xp-tw .rt{font-size:11px;color:#8b98a5;margin-bottom:2px}
  .xp-tw .tx{font-size:13.5px;line-height:1.38;white-space:pre-wrap;word-wrap:break-word;margin-top:2px}
  .xp-tw img.md{width:100%;max-height:200px;object-fit:cover;border-radius:10px;margin-top:6px;border:1px solid #2f3336}
  .xp-msg{padding:20px 14px;color:#8b98a5;font-size:13px;line-height:1.5}
  .xp-wild .xp-bh{background:repeating-linear-gradient(135deg,#1a2a1a,#1a2a1a 10px,#162416 10px,#162416 20px)}
  .xp-wild{flex-basis:400px!important;height:520px!important;border-color:#2e4a2e}
  .xp-drawer{position:relative;flex:none;margin-left:auto;font:14px system-ui}
  .xp-drawer>summary{cursor:pointer;color:#aab4be;font:600 12px system-ui;list-style:none;background:#16181c;border:1px solid #2f3336;border-radius:8px;padding:8px 12px;white-space:nowrap}
  .xp-drawer>summary::-webkit-details-marker{display:none}
  .xp-drawer>summary::before{content:'▸ '}.xp-drawer[open]>summary::before{content:'▾ '}
  .xp-drawer-panel{position:absolute;right:0;top:calc(100% + 8px);z-index:2;width:280px;max-width:calc(100vw - 40px);max-height:350px;overflow:auto;background:#101216;border:1px solid #2f3336;border-radius:12px;padding:12px;box-shadow:0 8px 24px #0006}
  .xp-drawer-panel>button{font:12px system-ui;background:#16181c;border:1px solid #2f3336;color:#e7e9ea;border-radius:8px;padding:5px 9px;cursor:pointer}
  @media(max-width:700px){.xp-board{padding:16px 16px 80px}.xp-head>.xp-muted{display:none}}
  .xp-chips{display:flex;flex-wrap:wrap;gap:8px;padding:10px 4px;border-radius:12px;border:1px dashed transparent;min-height:40px}
  .xp-chips.drop{border-color:#1d9bf0;background:#1d9bf011}
  .xp-chip{background:#16181c;border:1px solid #2f3336;border-left:3px solid var(--xp-accent,#2f3336);border-radius:8px;padding:5px 10px;cursor:grab;font-size:13px}
  .xp-chip:hover{border-color:#1d9bf0}
  .xp-chip.gone{opacity:.45;text-decoration:line-through}
  .xp-add{background:none;border:1px dashed #2f3336;color:#8b98a5;border-radius:10px;padding:8px 12px;cursor:pointer}
  `;
  document.head.append(css);

  // ---------- board ----------
  const btn = mk('button', 'xp-btn', '▦ Places');
  const board = mk('div', 'xp-board');
  document.body.append(btn, board);
  const toggle = (on) => { syncAccount(); board.classList.toggle('on', on); document.documentElement.classList.toggle('xp-overlay', board.classList.contains('on')); if (!board.classList.contains('on') && pending) finish('Loading cancelled.'); btn.textContent = board.classList.contains('on') ? '✕ Close' : '▦ Places'; if (board.classList.contains('on')) render(); };
  btn.onclick = () => toggle();
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]')) return;
    if (e.key === 'g' && !e.metaKey && !e.ctrlKey && !e.altKey) toggle();
    else if (e.key === 'Escape' && board.classList.contains('on')) toggle(false);
  });
  let notice = '';
  updateUI = message => {
    if (message !== undefined) notice = message || '';
    if (!board.classList.contains('on')) return;
    board.querySelectorAll('.xp-feed').forEach(feed => fillNow(feed, feed.__xpKey));
    board.querySelectorAll('[data-action="fetch"], [data-action="more"]').forEach(button => {
      button.disabled = !!pending || !!stopped || !activeAccount || document.hidden ||
        (button.dataset.action === 'more' && (currentListId() !== button.dataset.key || !snapshotFor(button.dataset.key)));
      if (button.dataset.action === 'fetch') button.textContent = pending && pending.key === button.dataset.key ? 'Fetching…' : 'Fetch';
    });
    const banner = board.querySelector('.xp-banner');
    if (banner) {
      banner.textContent = stopped || notice || (!activeAccount ? 'Account ID unavailable. Sign in to X, then reopen Places.' : '');
      banner.hidden = !banner.textContent;
    }
  };
  function manualLoad(key, more = false) {
    syncAccount();
    if (pending || stopped || !activeAccount || document.hidden) return;
    if (more && (currentListId() !== key || !snapshotFor(key))) return;
    notice = '';
    pending = { key, more, account: activeAccount };
    pending.timer = setTimeout(() => finish("Couldn't load — try again."), 15000);
    updateUI();
    try {
      if (!more) go('/i/lists/' + key, true);
      else {
        // Scroll the native scroller once; pagination remains X's responsibility.
        const primary = document.querySelector('#react-root [data-testid="primaryColumn"]');
        let node = primary;
        while (node && node !== document.body && node !== document.documentElement) {
          const style = getComputedStyle(node);
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) break;
          node = node.parentElement;
        }
        if (node && node !== document.body && node !== document.documentElement) node.scrollTo({ top: node.scrollHeight, behavior: 'instant' });
        else window.scrollTo({ top: (document.scrollingElement || document.documentElement).scrollHeight, behavior: 'instant' });
      }
    } catch (e) { finish("Couldn't load — try again."); }
  }
  function controls(header, key, isList) {
    if (isList) {
      for (const [action, label] of [['fetch', 'Fetch'], ['more', 'Load more']]) {
        const button = mk('button', null, label);
        button.dataset.action = action; button.dataset.key = key;
        button.onclick = () => manualLoad(key, action === 'more');
        header.append(button);
      }
    }
    const clear = mk('button', null, 'Clear'); clear.dataset.action = 'clear';
    clear.onclick = () => {
      syncAccount();
      if (pending && pending.key === key) finish('Loading cancelled.');
      if (activeAccount && snapshots[activeAccount]) delete snapshots[activeAccount][key];
      saveCache(); updateUI();
    };
    header.append(clear);
  }
  addEventListener('visibilitychange', () => { if (document.hidden && pending) finish('Loading cancelled while tab is hidden.'); updateUI(); });

  function tweetEl(tw) {
    const d = mk('div', 'xp-tw');
    if (tw.avatarUrl) { const a = mk('img', 'av'); a.src = tw.avatarUrl; a.loading = 'lazy'; d.append(a); }
    const bd = mk('div', 'bd');
    if (tw.repostedBy) bd.append(mk('div', 'rt', '↻ @' + tw.repostedBy + ' reposted'));
    const who = mk('div', 'who'); who.append(mk('b', null, tw.authorName || tw.authorHandle || '?'), mk('span', null, ' @' + tw.authorHandle + ' · ' + ago(tw.createdAt)));
    bd.append(who, mk('div', 'tx', tw.text));
    if (tw.mediaUrls[0]) { const m = mk('img', 'md'); m.src = tw.mediaUrls[0] + '?name=small'; m.loading = 'lazy'; bd.append(m); }
    d.append(bd);
    d.onclick = () => { toggle(false); go('/' + tw.authorHandle + '/status/' + tw.id); };
    return d;
  }
  function fillFeed(feed, key) {
    feed.__xpKey = key;
    fillNow(feed, key);
  }
  function fillNow(feed, key) {
    const snapshot = snapshotFor(key);
    feed.replaceChildren();
    if (!snapshot || !snapshot.tweets || !snapshot.tweets.length) {
      const text = /^\d+$/.test(key) ? 'Click Fetch to load this list through X.' : 'Open Home and select this feed in X to capture its posts.';
      feed.append(mk('div', 'xp-msg', text));
      return;
    }
    const status = mk('div', 'xp-msg', 'Fetched ' + ago(snapshot.fetchedAt) + ' ago · ' + snapshot.tweets.length + ' posts');
    status.style.padding = '8px 12px'; status.style.fontSize = '11px';
    feed.append(status);
    snapshot.tweets.forEach(tw => feed.append(tweetEl(tw)));
  }

  let dragId = null;
  function box(id, kind) {
    const L = S.lists[id] || { name: id };
    const b = mk('div', 'xp-box'); b.dataset.id = id; b.style.setProperty('--xp-accent', accent(L));
    const bh = mk('div', 'xp-bh'); bh.draggable = true;
    bh.ondragstart = () => { dragId = id; };
    bh.append(mk('b', null, L.name));
    const feed = mk('div', 'xp-feed');
    if (kind !== 'shelf') {
      controls(bh, id, true);
      const o = mk('button', null, '↗'); o.title = 'Open the full list'; o.onclick = () => { toggle(false); go('/i/lists/' + id); };
      const x = mk('button', null, '×'); x.title = 'Put back in the drawer';
      x.onclick = () => { S.tiers.forEach(t => t.ids = t.ids.filter(i => i !== id)); save(); render(); };
      bh.append(o, x);
      fillFeed(feed, id);
    }
    if (L.gone) bh.append(mk('span', 'xp-muted', 'deleted?'));
    b.append(bh, feed);
    return b;
  }
  function dropZone(row, onDrop) {
    row.ondragover = e => { e.preventDefault(); row.classList.add('drop'); };
    row.ondragleave = () => row.classList.remove('drop');
    row.ondrop = e => {
      e.preventDefault(); row.classList.remove('drop'); if (!dragId) return;
      const before = [...row.querySelectorAll('.xp-box[data-id]')].find(el => { const r = el.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
      onDrop(dragId, before && before.dataset.id); dragId = null; save(); render();
    };
  }
  function render() {
    const y = board.scrollTop;
    board.replaceChildren();
    const head = mk('div', 'xp-head');
    head.append(mk('h1', null, 'Places'), mk('span', 'xp-muted', 'drag a box by its header · click a tweet to open it · g / Esc · double-click a tier name to rename'));
    const clearAll = mk('button', null, 'Clear snapshots'); clearAll.dataset.action = 'clear-all';
    clearAll.onclick = () => { syncAccount(); if (pending) finish('Loading cancelled.'); if (activeAccount) delete snapshots[activeAccount]; saveCache(); updateUI(); };
    head.append(clearAll);
    board.append(head, mk('div', 'xp-banner'));
    S.tiers.forEach((t, ti) => {
      const sec = mk('div', 'xp-tier');
      const nm = mk('div', 'xp-tname', t.name);
      nm.ondblclick = () => { const n = prompt('Rename tier (empty = delete; its places go to the shelf)', t.name); if (n === null) return; if (n.trim()) t.name = n.trim(); else S.tiers.splice(ti, 1); save(); render(); };
      const row = mk('div', 'xp-row' + (ti === 0 ? ' t0' : ''));
      t.ids.forEach(id => row.append(box(id, ti)));
      if (!t.ids.length) row.append(mk('div', 'xp-msg', 'Drag lists here from the drawer.'));
      dropZone(row, (id, beforeId) => {
        S.tiers.forEach(x => x.ids = x.ids.filter(i => i !== id));
        const at = beforeId ? t.ids.indexOf(beforeId) : -1;
        at < 0 ? t.ids.push(id) : t.ids.splice(at, 0, id);
      });
      sec.append(nm, row); board.append(sec);
    });
    const addT = mk('button', 'xp-add', '+ tier');
    addT.onclick = () => { const n = prompt('Tier name'); if (n) { S.tiers.push({ name: n, ids: [] }); save(); render(); } };
    board.append(addT);

    // Wilderness
    const ws = mk('div', 'xp-tier'); ws.style.marginTop = '26px';
    ws.append(mk('div', 'xp-tname', 'Wilderness'));
    const wr = mk('div', 'xp-row');
    [['following', 'Following'], ['for-you', 'For you']].forEach(([key, name]) => {
      const wild = mk('div', 'xp-box xp-wild');
      const wh = mk('div', 'xp-bh'); wh.append(mk('b', null, name));
      const wf = mk('div', 'xp-feed');
      controls(wh, key, false);
      const open = mk('button', null, '↗'); open.title = 'Open Home, then select ' + name + ' in X';
      open.onclick = () => { toggle(false); go('/home'); };
      wh.append(open); wild.append(wh, wf); fillFeed(wf, key);
      wr.append(wild);
    });
    ws.append(wr); board.append(ws);

    // Drawer: every list not on the board, as draggable names
    const dr = mk('details', 'xp-drawer'); // Start collapsed; no reserved column.
    const panel = mk('div', 'xp-drawer-panel');
    const sm = mk('summary', null, 'Drawer · ' + shelf().length + ' lists');
    const sync = mk('button', null, '⟳ Sync my lists'); sync.title = 'Open your Lists page so new or renamed lists are picked up';
    sync.onclick = ev => { ev.preventDefault(); const me = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]'); toggle(false); go((me ? me.getAttribute('href') : '/i') + '/lists'); };
    dr.append(sm); panel.append(sync);
    const chips = mk('div', 'xp-chips');
    shelf().sort((x, y) => (S.lists[x].name || '').localeCompare(S.lists[y].name || '')).forEach(id => {
      const L = S.lists[id];
      const c = mk('span', 'xp-chip' + (L.gone ? ' gone' : ''), L.name); c.draggable = true;
      c.style.setProperty('--xp-accent', accent(L));
      c.title = L.gone ? 'Not found on your Lists page last sync. Double-click to forget it.' : 'Drag into a tier';
      c.ondragstart = () => { dragId = id; };
      c.ondblclick = () => { if (confirm('Forget "' + L.name + '"?')) { delete S.lists[id]; save(); render(); } };
      chips.append(c);
    });
    if (!shelf().length) chips.append(mk('span', 'xp-muted', 'Empty. Drag a box header here to put it away.'));
    dropZone(chips, id => { S.tiers.forEach(x => x.ids = x.ids.filter(i => i !== id)); });
    panel.append(chips); dr.append(panel); head.append(dr);
    board.scrollTop = y;
    updateUI();
  }

  // ---------- discover lists on /<you>/lists ----------
  function discover() {
    if (!/^\/[^/]+\/lists\/?$/.test(location.pathname) || location.pathname.startsWith('/i/')) return;
    const seen = window.__xpSeen = window.__xpSeen || new Set();
    let added = 0, renamed = 0;
    let inYours = false;
    document.querySelectorAll('[data-testid="primaryColumn"] [data-testid="cellInnerDiv"]').forEach(cell => {
      const txt = cell.innerText.trim();
      if (/^Your Lists$/i.test(txt)) { inYours = true; return; }
      if (!inYours) return; // skip "Discover new Lists" suggestions
      const el = cell.querySelector('[role="link"]'); if (!el) return;
      try {
        const k = Object.keys(el).find(k => k.startsWith('__reactFiber')); if (!k) return;
        const js = JSON.stringify(el[k].memoizedProps, (kk, v) => (kk.startsWith('_') || typeof v === 'function') ? undefined : v);
        const m = js && js.match(/"listId":"(\d+)"/); if (!m) return;
        const id = m[1], name = txt.split('\n')[0];
        seen.add(id);
        if (!S.lists[id]) { S.lists[id] = { name }; added++; }
        else { if (S.lists[id].name !== name) { S.lists[id].name = name; renamed++; } delete S.lists[id].gone; }
      } catch (e) { console.warn(TAG, e); }
    });
    // once you've scrolled to the bottom, anything we never saw is marked as gone
    const atEnd = innerHeight + scrollY >= document.body.scrollHeight - 50;
    let gone = 0;
    if (inYours && atEnd && seen.size) for (const id of Object.keys(S.lists)) if (!seen.has(id) && !S.lists[id].gone) { S.lists[id].gone = true; gone++; }
    if (added || renamed || gone) {
      save();
      btn.textContent = '▦ Places · ' + [added && added + ' new', renamed && renamed + ' renamed', gone && gone + ' gone'].filter(Boolean).join(', ');
    }
  }
  let t = null;
  new MutationObserver(muts => {
    if (muts.every(m => board.contains(m.target))) return;
    if (syncAccount()) updateUI();
    clearTimeout(t); t = setTimeout(() => { if (!document.hidden) try { discover(); } catch (e) { console.warn(TAG, e); } }, 400);
  }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
})();
