// ==UserScript==
// @name         YouTube Watch Later Home Feed
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.8.1
// @description  "My Collection" home page: a daily batch from Watch Later plus your Home Mix channels and playlists, with individual video dismissal.
// @match        https://www.youtube.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/watch-later.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/watch-later.user.js
// ==/UserScript==

(() => {
  'use strict';
  if (window.top !== window || window.__wlFeedLoaded) return;
  window.__wlFeedLoaded = true;

  const LOG = '[wl-feed]';
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  const log = (phase, extra = '') => console.info(`${LOG} ${phase} +${ms()}ms ${extra}`);

  // Behave like a person browsing (AGENTS.md): the first home visit of the day makes the
  // requests (one Watch Later re-sort, one Watch Later page, one Home Mix source); every
  // other visit that day reuses the stored batch. "Show more" deals from what's loaded and
  // only fetches one more Watch Later page once that runs out.
  const WL_PER_BATCH = 8;
  const MIX_PER_BATCH = 4;
  // Watch Later sort orders (edit_playlist playlistVideoOrder): added newest/oldest,
  // most popular, published newest/oldest. Re-sorting rewrites the account's saved order;
  // the user approved doing that once a day.
  const SORT_ORDERS = [1, 2, 3, 4, 5];
  const CHANNEL_SORTS = ['Latest', 'Popular', 'Oldest'];

  // ---------- storage (youtube.com localStorage, this browser only) ----------
  // Kept out of Violentmonkey's GM storage on purpose: v0.4.0 added @grant GM_* and stopped
  // running in the user's Violentmonkey, while v0.2.0 (@grant none) worked.
  const KEY = 'wl-feed:';
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) {
      try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; }
      catch (e) { log('store:failed', e.message); return false; }
    },
  };
  const getMix = () => store.get('homeMix', []);
  const setMix = (mix) => store.set('homeMix', mix);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

  const state = { status: 'idle', error: '', account: null, scrollY: 0, loadId: 0, fetching: false, day: null, lastDismissed: null };
  // day = { date, account, wl: [video], mix: [video], unseenWl: [id], unseenMix: [id], shown: [id], token }

  const ytcfg = () => window.ytcfg;
  const cfg = (key) => { try { return ytcfg()?.get?.(key); } catch { return undefined; } };
  const isHome = () => location.pathname === '/';
  const homeBrowse = () => document.querySelector('ytd-browse[page-subtype="home"]');

  // ---------- styles ----------
  const CSS = `
    ytd-browse[page-subtype="home"][wl-active] > :not(#wl-feed) { display: none !important; }
    html[wl-home] ytd-video-preview, html[wl-home] ytd-feed-filter-chip-bar-renderer { display: none !important; }
    #wl-feed, .wl-mix-toggle { --wl-fg: #0f0f0f; --wl-muted: #606060; --wl-chip: rgba(0,0,0,.05); --wl-chip-hover: rgba(0,0,0,.1); }
    html[dark] #wl-feed, html[dark] .wl-mix-toggle { --wl-fg: #f1f1f1; --wl-muted: #aaa; --wl-chip: rgba(255,255,255,.1); --wl-chip-hover: rgba(255,255,255,.2); }
    #wl-feed { color: var(--wl-fg); font-family: Roboto, Arial, sans-serif; padding: 80px 24px 48px; box-sizing: border-box; width: 100%; align-self: stretch; }
    #wl-feed .wl-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 20px; }
    #wl-feed .wl-heading { font-size: 20px; font-weight: 700; margin: 0; }
    #wl-feed button, .wl-mix-toggle { font: 500 14px Roboto, Arial, sans-serif; color: var(--wl-fg); background: var(--wl-chip); border: 0; border-radius: 18px; padding: 0 16px; height: 36px; cursor: pointer; white-space: nowrap; }
    #wl-feed button:hover:not(:disabled), .wl-mix-toggle:hover { background: var(--wl-chip-hover); }
    #wl-feed button:disabled { opacity: .5; cursor: default; }
    #wl-feed .wl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 40px 16px; }
    #wl-feed .wl-card { min-width: 0; position: relative; }
    #wl-feed .wl-thumb { position: relative; display: block; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: var(--wl-chip); }
    #wl-feed .wl-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    #wl-feed .wl-progress { position: absolute; left: 0; bottom: 0; height: 4px; background: #f00; }
    #wl-feed .wl-len { position: absolute; right: 8px; bottom: 8px; background: rgba(0,0,0,.8); color: #fff; font-size: 12px; font-weight: 500; padding: 1px 4px; border-radius: 4px; }
    #wl-feed .wl-title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 12px 0 4px; font-size: 16px; line-height: 22px; font-weight: 500; color: var(--wl-fg); text-decoration: none; }
    #wl-feed .wl-channel { color: var(--wl-muted); font-size: 14px; line-height: 20px; }
    #wl-feed .wl-actions { position: absolute; top: 8px; right: 8px; display: flex; flex-direction: column; gap: 6px; opacity: 0; transition: opacity .1s; }
    #wl-feed .wl-card:hover .wl-actions, #wl-feed .wl-actions:focus-within, #wl-feed .wl-card[busy] .wl-actions { opacity: 1; }
    #wl-feed .wl-actions button { position: relative; width: 32px; height: 32px; padding: 0; border-radius: 50%; display: grid; place-items: center; color: #fff; background: rgba(0,0,0,.75); }
    #wl-feed .wl-actions button:hover:not(:disabled) { background: rgba(0,0,0,.9); }
    #wl-feed .wl-actions svg { width: 18px; height: 18px; fill: currentColor; pointer-events: none; }
    #wl-feed .wl-actions button:hover::after { content: attr(aria-label); position: absolute; right: calc(100% + 6px); top: 50%; transform: translateY(-50%); background: rgba(0,0,0,.9); color: #fff; font-size: 12px; padding: 4px 8px; border-radius: 4px; white-space: nowrap; pointer-events: none; }
    #wl-feed .wl-error { color: #ff4e45; font-size: 13px; margin-top: 6px; }
    #wl-feed .wl-dismiss-notice { position: fixed; z-index: 2000; inset: auto auto 24px 24px; display: flex; align-items: center; gap: 12px; background: #282828; color: #fff; padding: 8px 8px 8px 16px; border-radius: 12px; box-shadow: 0 2px 8px #0004; }
    #wl-feed .wl-dismiss-notice button { color: #fff; background: #ffffff24; }
    #wl-feed .wl-dismiss-notice button:hover:not(:disabled) { background: #ffffff38; }
    #wl-feed .wl-message { font-size: 16px; color: var(--wl-muted); padding: 48px 0; text-align: center; }
    .wl-mix-toggle { margin-left: 8px; }
    ytd-playlist-header-renderer .wl-mix-toggle { color: #fff; background: rgba(255,255,255,.1); }
    ytd-playlist-header-renderer .wl-mix-toggle:hover { background: rgba(255,255,255,.2); }
    .wl-chip-host { position: relative; }
    .wl-mix-chip { position: absolute; top: 8px; right: 8px; font: 500 12px Roboto, Arial, sans-serif; color: #fff; background: rgba(0,0,0,.75); border: 0; border-radius: 4px; padding: 4px 8px; cursor: pointer; }
    .wl-mix-chip:hover { background: rgba(0,0,0,.9); }
    .wl-remove-chip { position: absolute; top: 8px; left: 8px; font: 500 12px Roboto, Arial, sans-serif; color: #fff; background: rgba(0,0,0,.75); border: 0; border-radius: 4px; padding: 4px 8px; cursor: pointer; opacity: 0; transition: opacity .1s; }
    yt-lockup-view-model:hover .wl-remove-chip, .wl-remove-chip:focus-visible, .wl-remove-chip[armed], .wl-remove-chip:disabled { opacity: 1; }
    .wl-remove-chip:hover, .wl-remove-chip[armed] { background: #cc0000; }
    /* Playlist cards: no "Play all" overlay on hover. */
    yt-collection-thumbnail-view-model thumbnail-hover-overlay-view-model { display: none !important; }
  `;
  function injectStyle() {
    if (document.getElementById('wl-feed-style')) return;
    const style = document.createElement('style');
    style.id = 'wl-feed-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------- parsing ----------
  const text = (t) => t?.simpleText ?? t?.content ?? t?.runs?.map((r) => r.text).join('') ?? '';
  const initialData = (html) => {
    const m = html.match(/var ytInitialData = (\{.*?\});\s*<\/script>/s);
    if (!m) throw new Error('page data not found');
    return JSON.parse(m[1]);
  };
  function walk(o, fn) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { for (const x of o) walk(x, fn); return; }
    for (const [k, v] of Object.entries(o)) if (fn(k, v) !== false) walk(v, fn);
  }
  function continuation(root) {
    let token = null;
    walk(root, (k, v) => {
      if (token) return false;
      if (k === 'continuationItemRenderer') {
        walk(v, (k2, v2) => { if (!token && k2 === 'continuationCommand' && v2.token) token = v2.token; });
        return false;
      }
    });
    return token;
  }

  // Videos from a playlist page or playlist continuation (Watch Later or Home Mix playlists).
  function playlistVideos(root, source) {
    const out = [];
    walk(root, (k, v) => {
      if (k !== 'playlistVideoRenderer') return;
      if (v.videoId && v.isPlayable !== false) {
        const thumbs = v.thumbnail?.thumbnails || [];
        let removable = false;
        walk(v.menu, (k2, v2) => { if (k2 === 'action' && v2 === 'ACTION_REMOVE_VIDEO') removable = true; });
        out.push({
          id: v.videoId, setId: v.setVideoId || null, ...source,
          removable: source.kind === 'wl' || (removable && !!v.setVideoId),
          title: text(v.title) || 'Untitled video', channel: text(v.shortBylineText), length: text(v.lengthText),
          progress: (v.thumbnailOverlays || []).map((o) => o.thumbnailOverlayResumePlaybackRenderer).find(Boolean)?.percentDurationWatched || 0,
          thumb: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        });
      }
      return false;
    });
    return out;
  }

  // Videos from a channel's Videos tab (lockupViewModel, with the older videoRenderer as fallback).
  function channelVideos(root, source) {
    const out = [];
    walk(root, (k, v) => {
      if (k === 'lockupViewModel' && v.contentId && v.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
        const img = v.contentImage?.thumbnailViewModel;
        const sources = img?.image?.sources || [];
        let length = '';
        walk(img?.overlays, (k2, v2) => { if (!length && k2 === 'thumbnailBadgeViewModel' && v2.text) length = v2.text; });
        let progress = 0;
        walk(img?.overlays, (k2, v2) => { if (k2 === 'thumbnailOverlayProgressBarViewModel') progress = v2.startPercent || 0; });
        out.push({
          id: v.contentId, setId: null, ...source, removable: false,
          title: text(v.metadata?.lockupMetadataViewModel?.title) || 'Untitled video', channel: source.sourceTitle, length, progress,
          thumb: sources[sources.length - 1]?.url || `https://i.ytimg.com/vi/${v.contentId}/hqdefault.jpg`,
        });
        return false;
      }
      if (k === 'videoRenderer' && v.videoId) {
        const thumbs = v.thumbnail?.thumbnails || [];
        out.push({
          id: v.videoId, setId: null, ...source, removable: false,
          title: text(v.title) || 'Untitled video', channel: source.sourceTitle, length: text(v.lengthText), progress: 0,
          thumb: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        });
        return false;
      }
    });
    return out;
  }

  // ---------- requests ----------
  async function sha1Hex(s) {
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const cookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.slice(name.length + 1);

  async function authHeader() {
    const ts = Math.floor(Date.now() / 1000);
    const parts = [];
    for (const [scheme, name] of [['SAPISIDHASH', 'SAPISID'], ['SAPISID1PHASH', '__Secure-1PAPISID'], ['SAPISID3PHASH', '__Secure-3PAPISID']]) {
      const v = cookie(name);
      if (v) parts.push(`${scheme} ${ts}_${await sha1Hex(`${ts} ${v} ${location.origin}`)}`);
    }
    return parts.join(' ');
  }

  async function innertube(path, body) {
    const headers = {
      'Content-Type': 'application/json',
      'X-Origin': location.origin,
      'X-Goog-AuthUser': String(cfg('SESSION_INDEX') ?? '0'),
      'X-Youtube-Client-Name': String(cfg('INNERTUBE_CONTEXT_CLIENT_NAME') ?? '1'),
      'X-Youtube-Client-Version': String(cfg('INNERTUBE_CLIENT_VERSION') ?? ''),
    };
    const auth = await authHeader();
    if (auth) headers.Authorization = auth;
    const delegated = cfg('DELEGATED_SESSION_ID');
    if (delegated) headers['X-Goog-PageId'] = delegated;
    const res = await fetch(`${path}?prettyPrint=false`, {
      method: 'POST', credentials: 'include', headers,
      body: JSON.stringify({ context: cfg('INNERTUBE_CONTEXT'), ...body }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function editPlaylist(playlistId, action) {
    const res = await innertube('/youtubei/v1/browse/edit_playlist', { playlistId, actions: [action] });
    if (res.status !== 'STATUS_SUCCEEDED') throw new Error(res.status || 'unexpected response');
  }
  const getPage = async (url) => initialData(await (await fetch(url, { credentials: 'include' })).text());

  async function fetchMixSource(src) {
    const source = { kind: src.type, sourceId: src.id, sourceTitle: src.title };
    if (src.type === 'playlist') {
      // Your own playlists use playlistVideoRenderer (with a remove action); other people's use lockupViewModel.
      const data = await getPage(`/playlist?list=${encodeURIComponent(src.id)}`);
      const own = playlistVideos(data, source);
      return own.length ? own : channelVideos(data, source);
    }
    // Channel: open its Videos tab, then (like clicking a chip) maybe switch to Popular/Oldest.
    const data = await getPage(`/channel/${encodeURIComponent(src.id)}/videos`);
    const sort = pick(CHANNEL_SORTS);
    let token = null;
    walk(data, (k, v) => {
      if (k !== 'chipViewModel' || token) return;
      if ((v.text?.content ?? v.text) === sort) walk(v, (k2, v2) => { if (!token && k2 === 'continuationCommand' && v2.token) token = v2.token; });
      return false;
    });
    log('mix:channel', `sort=${sort}`);
    if (sort === 'Latest' || !token) return channelVideos(data, source);
    return channelVideos(await innertube('/youtubei/v1/browse', { continuation: token }), source);
  }

  // ---------- daily batch ----------
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  const saveDay = () => store.set('day', state.day);
  const byId = (id) => state.day.wl.find((v) => v.id === id) || state.day.mix.find((v) => v.id === id);
  const dismissKey = () => `dismissedMix:${state.account}`;
  const dismissedMix = () => new Set(store.get(dismissKey(), []));
  const shownVideos = (dismissed) => state.day.shown.map(byId)
    .filter((v) => v && (v.kind === 'wl' || !dismissed.has(v.id)));

  function deal() {
    const d = state.day;
    const dismissed = dismissedMix();
    d.unseenMix = d.unseenMix.filter((id) => !dismissed.has(id));
    const take = (unseenKey, poolKey, n) => {
      if (!d[unseenKey].length && !(poolKey === 'wl' && d.token)) {
        // Everything loaded has been shown: start a new cycle over today's pool.
        const current = new Set(d.shown);
        d[unseenKey] = shuffle(d[poolKey].map((v) => v.id)
          .filter((id) => !current.has(id) && (poolKey === 'wl' || !dismissed.has(id))));
      }
      return d[unseenKey].splice(0, n);
    };
    const mix = take('unseenMix', 'mix', MIX_PER_BATCH);
    const wl = take('unseenWl', 'wl', WL_PER_BATCH + MIX_PER_BATCH - mix.length);
    d.shown = shuffle([...wl, ...mix]);
  }

  async function load() {
    const id = ++state.loadId;
    const stored = store.get('day', null);
    if (stored && stored.date === today() && stored.account === state.account) {
      state.day = stored;
      state.status = 'ready';
      log('day:reused', `shown=${stored.shown.length}`);
      render();
      return;
    }
    Object.assign(state, { status: 'loading', error: '' });
    render();
    log('day:start');
    try {
      const order = pick(SORT_ORDERS);
      try { await editPlaylist('WL', { action: 'ACTION_SET_PLAYLIST_VIDEO_ORDER', playlistVideoOrder: order }); log('wl:sorted', `order=${order}`); }
      catch (e) { log('wl:sort-failed', e.message); }
      const data = await getPage('/playlist?list=WL');
      const wl = playlistVideos(data, { kind: 'wl', sourceId: 'WL', sourceTitle: 'Watch Later' });
      let mix = [];
      const sources = getMix();
      if (sources.length) {
        const src = pick(sources);
        try { mix = (await fetchMixSource(src)).filter((v) => !wl.some((w) => w.id === v.id)); log('mix:done', `type=${src.type} count=${mix.length}`); }
        catch (e) { log('mix:failed', e.message); }
      }
      if (id !== state.loadId) return;
      state.day = {
        date: today(), account: state.account, wl, mix, token: continuation(data),
        unseenWl: shuffle(wl.map((v) => v.id)), unseenMix: shuffle(mix.map((v) => v.id)), shown: [],
      };
      deal();
      saveDay();
      state.status = 'ready';
      log('day:done', `wl=${wl.length} mix=${mix.length}`);
    } catch (e) {
      if (id !== state.loadId) return;
      log('day:failed', e.message);
      Object.assign(state, { status: 'error', error: e.message });
    }
    render();
  }

  async function showMore() {
    if (state.fetching || !state.day) return;
    const d = state.day;
    if (d.unseenWl.length < WL_PER_BATCH && d.token) {
      const id = state.loadId;
      state.fetching = true;
      render();
      log('page:start');
      try {
        const res = await innertube('/youtubei/v1/browse', { continuation: d.token });
        if (id !== state.loadId) return;
        const known = new Set(d.wl.map((v) => v.id));
        const added = playlistVideos(res, { kind: 'wl', sourceId: 'WL', sourceTitle: 'Watch Later' }).filter((v) => !known.has(v.id));
        d.token = continuation(res);
        d.wl.push(...added);
        d.unseenWl = shuffle([...d.unseenWl, ...added.map((v) => v.id)]);
        log('page:done', `added=${added.length} more=${!!d.token}`);
      } catch (e) {
        log('page:failed', e.message);
      } finally {
        state.fetching = false;
      }
    }
    deal();
    saveDay();
    render();
    document.getElementById('wl-feed')?.scrollIntoView({ block: 'start' });
  }

  function forget(predicate) {
    const d = state.day;
    if (!d) return;
    const gone = new Set([...d.wl, ...d.mix].filter(predicate).map((v) => v.id));
    d.wl = d.wl.filter((v) => !gone.has(v.id));
    d.mix = d.mix.filter((v) => !gone.has(v.id));
    for (const k of ['unseenWl', 'unseenMix', 'shown']) d[k] = d[k].filter((id) => !gone.has(id));
    saveDay();
  }

  // ---------- card actions ----------
  async function runAction(c, button, busy, done, fn) {
    const err = c.querySelector('.wl-error');
    const label = button.getAttribute('aria-label');
    c.querySelectorAll('.wl-actions button').forEach((b) => { b.disabled = true; });
    button.setAttribute('aria-label', busy);
    c.setAttribute('busy', '');
    err.hidden = true;
    try {
      await fn();
      log('action:done', done);
    } catch (e) {
      log('action:failed', e.message);
      c.querySelectorAll('.wl-actions button').forEach((b) => { b.disabled = false; });
      button.setAttribute('aria-label', label);
      err.textContent = 'Something went wrong. Try again.';
      err.hidden = false;
    }
    c.removeAttribute('busy');
  }

  function removeCard(c) {
    c.remove();
    if (!document.querySelector('#wl-feed .wl-card')) render();
  }

  // Material icon paths (24px viewBox).
  const ICONS = {
    remove: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z',
    save: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
    saved: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    unmix: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM4 12a8 8 0 0 1 12.9-6.32L5.68 16.9A7.9 7.9 0 0 1 4 12zm8 8a7.9 7.9 0 0 1-4.9-1.68L18.32 7.1A7.9 7.9 0 0 1 20 12a8 8 0 0 1-8 8z',
  };
  const icon = (name) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  };

  // Hover icons in the thumbnail's top-right corner; the label shows as a tooltip.
  function actionsFor(video, c) {
    const btn = (label, iconName, onClick) => {
      const b = el('button', { type: 'button', className: `wl-${iconName}` }, icon(iconName));
      b.setAttribute('aria-label', label);
      b.addEventListener('click', () => onClick(b));
      return b;
    };
    const list = [];
    if (video.kind === 'wl') {
      list.push(btn('Remove from Watch Later', 'remove', (b) => runAction(c, b, 'Removing…', 'wl-remove', async () => {
        await editPlaylist('WL', { action: 'ACTION_REMOVE_VIDEO', setVideoId: video.setId });
        forget((v) => v.id === video.id && v.kind === 'wl');
        removeCard(c);
      })));
      return list;
    }
    list.push(btn('Dismiss video from My Collection', 'remove', (b) => runAction(c, b, 'Dismissing…', 'mix-dismiss', () => {
      const dismissed = dismissedMix();
      dismissed.add(video.id);
      if (!store.set(dismissKey(), [...dismissed])) throw new Error('Could not save dismissal');
      state.lastDismissed = video.id;
      render();
      document.querySelector('#wl-feed .wl-undo')?.focus({ preventScroll: true });
    })));
    if (video.removable) {
      list.push(btn(`Remove from ${video.sourceTitle || 'playlist'}`, 'trash', (b) => runAction(c, b, 'Removing…', 'playlist-remove', async () => {
        await editPlaylist(video.sourceId, { action: 'ACTION_REMOVE_VIDEO', setVideoId: video.setId });
        forget((v) => v.id === video.id && v.sourceId === video.sourceId);
        removeCard(c);
      })));
    } else {
      list.push(btn('Save to Watch Later', 'save', (b) => runAction(c, b, 'Saving…', 'wl-add', async () => {
        await editPlaylist('WL', { action: 'ACTION_ADD_VIDEO', addedVideoId: video.id });
        b.replaceChildren(icon('saved'));
        b.setAttribute('aria-label', 'Saved to Watch Later');
      })));
    }
    const what = video.kind === 'channel' ? 'channel' : 'playlist';
    list.push(btn(`Remove ${what} from Home Mix`, 'unmix', () => {
      setMix(getMix().filter((s) => s.id !== video.sourceId));
      forget((v) => v.sourceId === video.sourceId);
      log('mix:removed');
      render();
    }));
    return list;
  }

  // ---------- UI ----------
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids.filter((k) => k != null));
    return n;
  };

  function openVideo(e, video) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const app = document.querySelector('ytd-app');
    if (!app) return;
    e.preventDefault();
    const url = `/watch?v=${video.id}`;
    // Ask YouTube's own router to navigate so the page (and our batch) survives.
    app.dispatchEvent(new CustomEvent('yt-navigate', {
      bubbles: true, composed: true,
      detail: { endpoint: { commandMetadata: { webCommandMetadata: { url, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: video.id } } },
    }));
  }

  function card(video) {
    const href = `/watch?v=${video.id}`;
    const c = el('div', { className: 'wl-card' });
    c.dataset.id = video.id;
    c.dataset.kind = video.kind;
    const thumb = el('a', { className: 'wl-thumb', href },
      el('img', { src: video.thumb, alt: '', loading: 'lazy' }),
      video.length ? el('span', { className: 'wl-len', textContent: video.length }) : null,
      video.progress ? el('div', { className: 'wl-progress', style: `width:${video.progress}%` }) : null);
    const title = el('a', { className: 'wl-title', href, textContent: video.title, title: video.title });
    for (const a of [thumb, title]) a.addEventListener('click', (e) => openVideo(e, video));
    c.append(thumb, title,
      el('div', { className: 'wl-channel', textContent: video.channel }),
      el('div', { className: 'wl-actions' }, ...actionsFor(video, c)),
      el('div', { className: 'wl-error', hidden: true, role: 'status' }));
    return c;
  }

  function render() {
    const feed = document.getElementById('wl-feed');
    if (!feed) return;
    const d = state.day;
    const dismissed = dismissedMix();
    const videos = d ? shownVideos(dismissed) : [];
    const canMore = state.status === 'ready' && !state.fetching && d &&
      (d.wl.length + d.mix.filter((v) => !dismissed.has(v.id)).length > videos.length || d.token);
    const more = el('button', { type: 'button', textContent: state.fetching ? 'Loading…' : 'Show more', disabled: !canMore });
    more.addEventListener('click', showMore);
    const bar = el('div', { className: 'wl-bar' }, el('h2', { className: 'wl-heading', textContent: 'My Collection' }), more);
    const message = (t, ...extra) => el('div', { className: 'wl-message', textContent: t }, ...extra);
    let body;
    if (state.status === 'signed-out') body = message('Sign in to YouTube to see your collection here.');
    else if (state.status === 'loading' || state.status === 'idle') body = message('Loading your collection…');
    else if (state.status === 'error') {
      const retry = el('button', { type: 'button', textContent: 'Retry' });
      retry.addEventListener('click', load);
      body = message(`Could not load your collection (${state.error}). `, retry);
    } else {
      body = videos.length ? el('div', { className: 'wl-grid' }, ...videos.map(card)) : message('Your collection is empty.');
    }
    let notice;
    if (state.lastDismissed && dismissed.has(state.lastDismissed)) {
      const id = state.lastDismissed;
      const undo = el('button', { type: 'button', textContent: 'Undo', className: 'wl-undo' });
      const status = el('span', { textContent: 'Video dismissed.', role: 'status' });
      undo.addEventListener('click', () => {
        const current = dismissedMix();
        current.delete(id);
        if (!store.set(dismissKey(), [...current])) {
          status.textContent = 'Could not undo dismissal. Try again.';
          return;
        }
        state.lastDismissed = null;
        render();
        const restored = feed.querySelector(`[data-id="${window.CSS.escape(id)}"] .wl-remove`);
        (restored || feed.querySelector('.wl-bar button'))?.focus({ preventScroll: true });
      });
      notice = el('div', { className: 'wl-dismiss-notice' }, status, undo);
    }
    feed.replaceChildren(bar, ...(notice ? [notice] : []), body);
  }

  // ---------- "Add to Home Mix" on channel and playlist pages ----------
  function currentSource() {
    if (location.pathname === '/playlist') {
      const id = new URLSearchParams(location.search).get('list');
      if (!id || id === 'WL' || id === 'LL') return null;
      const header = document.querySelector('ytd-browse[page-subtype="playlist"]:not([hidden]) ytd-playlist-header-renderer');
      const slot = header?.querySelector('ytd-menu-renderer');
      if (!slot) return null;
      const title = text(header.data?.title) || document.title.replace(/ - YouTube$/, '');
      return { type: 'playlist', id, title, insert: (b) => slot.before(b) };
    }
    const browse = document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden])');
    const meta = browse?.data?.metadata?.channelMetadataRenderer;
    const slot = browse?.querySelector('#page-header yt-flexible-actions-view-model');
    if (!meta?.externalId || !slot) return null;
    return { type: 'channel', id: meta.externalId, title: meta.title, insert: (b) => slot.append(b) };
  }

  function toggleMix(src) {
    const mix = getMix();
    if (mix.some((s) => s.id === src.id)) {
      setMix(mix.filter((s) => s.id !== src.id));
      forget((v) => v.sourceId === src.id);
    } else setMix([...mix, { type: src.type, id: src.id, title: src.title }]);
    log('mix:toggled', src.type);
  }

  function ensureMixButton() {
    const src = currentSource();
    const existing = document.querySelector('.wl-mix-toggle');
    if (!src) { existing?.remove(); return; }
    if (existing && existing.dataset.id === src.id && existing.isConnected) return;
    existing?.remove();
    const b = el('button', { type: 'button', className: 'wl-mix-toggle' });
    b.dataset.id = src.id;
    const sync = () => { b.textContent = getMix().some((s) => s.id === src.id) ? 'Remove from Home Mix' : 'Add to Home Mix'; };
    b.addEventListener('click', () => { toggleMix(src); sync(); });
    sync();
    src.insert(b);
  }

  // ---------- "+ Home Mix" chip on playlist cards (e.g. /feed/playlists) ----------
  // (v0.4–0.5 also put "+ Watch later" on video cards; removed in v0.6.0 because YouTube's own
  // hover Watch Later button covers it once video previews are off.)
  function ensureMixChips() {
    for (const c of document.querySelectorAll('yt-lockup-view-model:not([wl-chip])')) {
      if (c.closest('#wl-feed')) continue;
      if (ensureMixChip(c)) c.setAttribute('wl-chip', '');
    }
  }

  function ensureMixChip(c) {
    const host = c.querySelector('yt-collection-thumbnail-view-model');
    if (!host) return !!c.querySelector('a[href^="/watch?v="]'); // A video card: nothing to add.
    const link = c.querySelector('a[href*="/playlist?list="]');
    if (!link) return false; // Not rendered yet; retry on next pass.
    const id = new URL(link.href, location.origin).searchParams.get('list');
    // Watch Later is already the base; Liked videos and auto-generated mixes (RD…) aren't sources.
    if (!id || id === 'WL' || id === 'LL' || id.startsWith('RD')) return true;
    const title = c.querySelector('h3')?.textContent.trim() || 'Playlist';
    const b = el('button', { type: 'button', className: 'wl-mix-chip' });
    const sync = () => {
      const on = getMix().some((s) => s.id === id);
      b.textContent = on ? '✓ In Home Mix' : '+ Home Mix';
      b.title = on ? 'Remove from Home Mix' : 'Add to Home Mix';
      b.setAttribute('aria-label', `${b.title}: ${title}`);
      b.setAttribute('aria-pressed', String(on));
    };
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleMix({ type: 'playlist', id, title });
      sync();
    }, true);
    sync();
    host.classList.add('wl-chip-host');
    host.append(b);
    if (location.pathname === '/feed/playlists') host.append(removeButton(c, id, title));
    return true;
  }

  // ---------- Delete / Remove from library on the Playlists tab ----------
  // Your own playlists carry YouTube's deletePlaylistEndpoint in the card data; playlists saved
  // from other people don't (YouTube only offers "Remove from Library" on their playlist page,
  // which sends like/removelike). One click arms the button, a second click within a few
  // seconds sends one request.
  const ownsPlaylist = (c) => {
    let own = false;
    walk(c.closest('ytd-rich-item-renderer')?.data, (k) => { if (k === 'deletePlaylistEndpoint') own = true; return !own; });
    return own;
  };
  // removeLikeParams as YouTube builds it: protobuf {1: {2: playlistId}}, base64.
  const removeLikeParams = (id) => encodeURIComponent(btoa(String.fromCharCode(0x0a, id.length + 2, 0x12, id.length) + id));

  function removeButton(c, id, title) {
    const own = ownsPlaylist(c);
    const label = own ? 'Delete' : 'Remove from library';
    const b = el('button', { type: 'button', className: 'wl-remove-chip', textContent: label, title: own ? 'Delete this playlist' : 'Remove from your library' });
    b.setAttribute('aria-label', `${b.title}: ${title}`);
    let timer = 0;
    const disarm = () => { clearTimeout(timer); b.removeAttribute('armed'); b.textContent = label; };
    b.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (b.disabled) return;
      if (!b.hasAttribute('armed')) {
        b.setAttribute('armed', '');
        b.textContent = own ? 'Click again to delete' : 'Click again to remove';
        timer = setTimeout(disarm, 4000);
        return;
      }
      clearTimeout(timer);
      b.disabled = true;
      b.textContent = own ? 'Deleting…' : 'Removing…';
      try {
        if (own) await innertube('/youtubei/v1/playlist/delete', { playlistId: id });
        else await innertube('/youtubei/v1/like/removelike', { target: { playlistId: id }, params: removeLikeParams(id) });
        log('playlist:removed', own ? 'delete' : 'unsave');
        if (getMix().some((s) => s.id === id)) toggleMix({ id });
        (c.closest('ytd-rich-item-renderer') || c).hidden = true;
      } catch (err) {
        log('playlist:remove-failed', err.message);
        b.disabled = false;
        b.removeAttribute('armed');
        b.textContent = 'Failed. Retry';
      }
    }, true);
    c.addEventListener('mouseleave', () => { if (!b.disabled) disarm(); });
    return b;
  }

  // ---------- mounting ----------
  function accountKey() {
    return `${cfg('SESSION_INDEX') ?? ''}|${cfg('DELEGATED_SESSION_ID') ?? ''}|${cfg('LOGGED_IN')}`;
  }

  let wasHome = false;
  function ensure() {
    injectStyle();
    if (!ytcfg()?.get) return;
    if (cfg('LOGGED_IN') !== false) { ensureMixButton(); ensureMixChips(); }
    const browse = homeBrowse();
    if (!isHome() || !browse) {
      if (wasHome) state.scrollY = window.scrollY;
      wasHome = false;
      document.documentElement.removeAttribute('wl-home');
      document.querySelectorAll('ytd-browse[wl-active]').forEach((b) => b.removeAttribute('wl-active'));
      const feed = document.getElementById('wl-feed');
      if (feed) feed.hidden = true;
      return;
    }
    const key = accountKey();
    if (key !== state.account || (state.status === 'ready' && state.day?.date !== today())) {
      state.account = key;
      state.lastDismissed = null;
      state.loadId++;
      state.day = null;
      state.status = cfg('LOGGED_IN') === false ? 'signed-out' : 'idle';
    }
    browse.setAttribute('wl-active', '');
    document.documentElement.setAttribute('wl-home', '');
    let feed = document.getElementById('wl-feed');
    if (!feed || feed.parentElement !== browse) {
      feed?.remove();
      feed = el('div', { id: 'wl-feed' });
      browse.prepend(feed);
      render();
    }
    feed.hidden = false;
    if (state.status === 'idle') load();
    if (!wasHome) {
      wasHome = true;
      const y = state.scrollY;
      if (y) requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; ensure(); });
  };
  for (const ev of ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated', 'popstate', 'DOMContentLoaded']) {
    (ev === 'popstate' ? window : document).addEventListener(ev, schedule);
  }
  window.addEventListener('storage', (event) => {
    if (event.key === KEY + dismissKey() && isHome()) render();
  });
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['page-subtype', 'hidden'] });
  schedule();
  log('init', location.pathname);
})();
