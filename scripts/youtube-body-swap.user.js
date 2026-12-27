// ==UserScript==
// @name         YouTube Body Swap
// @namespace    aayush.world
// @version      0.2.0
// @description  See YouTube's home page through someone else's eyes. Pick a persona; the feed is rebuilt from what YouTube actually serves for their interests.
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/youtube-body-swap.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/youtube-body-swap.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Each persona = the searches their life would generate, plus a region and language.
  const PERSONAS = [
    { emoji: '🌾', who: 'Rajan, 61', where: 'Thrissur, Kerala', gl: 'IN', hl: 'ml',
      line: 'Coconut farmer. Watches after evening prayers.',
      q: ['malayalam news live', 'coconut farming tips malayalam', 'mammootty movie scene',
          'malayalam devotional songs', 'kerala monsoon rain', 'rubber price today'] },
    { emoji: '🎮', who: 'Tyler, 14', where: 'Columbus, Ohio', gl: 'US', hl: 'en',
      line: 'Should be doing homework.',
      q: ['fortnite new season', 'minecraft but', 'mrbeast', 'roblox funny moments',
          'ishowspeed', 'gaming setup tour 2026'] },
    { emoji: '💄', who: 'Ji-woo, 23', where: 'Seoul', gl: 'KR', hl: 'ko',
      line: 'Office worker. Watches on the subway.',
      q: ['kpop dance practice', 'korean skincare routine', 'seoul cafe vlog',
          'kdrama ending explained', 'what i eat in a day korea', 'olive young haul'] },
    { emoji: '📈', who: 'Brandon, 29', where: 'New York', gl: 'US', hl: 'en',
      line: 'Finance. Gym at 5am. Has opinions on Bitcoin.',
      q: ['stock market today', 'bitcoin price prediction', 'how to make your first million',
          'alpha male podcast', 'dubai luxury lifestyle', 'nvidia earnings'] },
    { emoji: '⛳', who: 'Linda, 72', where: 'Naples, Florida', gl: 'US', hl: 'en',
      line: 'Retired teacher. Watches on the big TV.',
      q: ['fox news live', 'golf highlights', 'cruise ship tour', 'gardening in florida',
          'grandkids funny videos', 'old country music'] },
    { emoji: '🧘', who: 'Skye, 34', where: 'Topanga, California', gl: 'US', hl: 'en',
      line: 'Homeschools two kids. Into "frequencies".',
      q: ['morning routine slow living', 'yoga for beginners', 'raw milk benefits',
          'manifestation 369 method', 'homeschool day in the life', '528hz healing'] },
    { emoji: '⚽', who: 'Thiago, 19', where: 'São Paulo', gl: 'BR', hl: 'pt',
      line: 'Corinthians till death.',
      q: ['corinthians gols', 'neymar skills', 'funk brasil 2026', 'brasileirão melhores momentos',
          'free fire', 'resenha futebol'] },
    { emoji: '🧪', who: 'Lena, 27', where: 'Berlin', gl: 'DE', hl: 'de',
      line: 'PhD in neuroscience. Techno on weekends.',
      q: ['boiler room techno', 'neuroscience lecture', 'berlin wohnung', '3blue1brown',
          'climate protest berlin', 'how to finish your phd'] },
  ];

  let active = null;      // current persona
  const cache = new Map();
  let pending = false;

  // ─── data ────────────────────────────────────────────────────────────
  const textOf = (t) => !t ? '' : typeof t === 'string' ? t : t.simpleText ||
    (t.runs ? t.runs.map((r) => r.text).join('') : t.content || '');

  function extractVideos(data) {
    const out = [], seen = new Set();
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) return o.forEach(walk);
      const vr = o.videoRenderer;
      if (vr && vr.videoId && !seen.has(vr.videoId)) {
        seen.add(vr.videoId);
        out.push({ id: vr.videoId, title: textOf(vr.title),
          channel: textOf(vr.ownerText || vr.shortBylineText),
          views: textOf(vr.shortViewCountText || vr.viewCountText),
          age: textOf(vr.publishedTimeText) });
      }
      const lv = o.lockupViewModel;
      if (lv && lv.contentId && lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && !seen.has(lv.contentId)) {
        seen.add(lv.contentId);
        const md = lv.metadata && lv.metadata.lockupMetadataViewModel;
        const rows = (md && md.metadata && md.metadata.contentMetadataViewModel &&
                      md.metadata.contentMetadataViewModel.metadataRows) || [];
        const parts = rows.flatMap((r) => (r.metadataParts || []).map((p) => textOf(p.text)));
        out.push({ id: lv.contentId, title: textOf(md && md.title), channel: parts[0] || '',
          views: parts[1] || '', age: parts[2] || '' });
      }
      for (const k in o) walk(o[k]);
    })(data);
    return out;
  }

  // Pull the ytInitialData JSON out of a page by matching braces, which survives
  // the different ways YouTube writes it (`var ytInitialData =`, `window["ytInitialData"] =`).
  function initialData(html) {
    const at = html.search(/ytInitialData"?\]?\s*=\s*\{/);
    if (at < 0) return null;
    const start = html.indexOf('{', at);
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
      }
    }
    return null;
  }

  async function search(topic, persona) {
    const query = new URLSearchParams({search_query: topic, gl: persona.gl, hl: persona.hl});
    const response = await fetch(`/results?${query}`, { credentials: 'same-origin' });
    if (!response.ok) return [];
    const data = initialData(await response.text());
    return data ? extractVideos(data).slice(0, 8) : [];
  }

  // ─── UI ──────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
    body.bs-on ytd-browse[page-subtype="home"] ytd-rich-grid-renderer,
    body.bs-on ytd-browse[page-subtype="home"] #chips-wrapper,
    body.bs-on #calm-home { display: none !important; }
    #bs-feed { padding: 20px 24px 60px; color: var(--yt-spec-text-primary); font-family: Roboto, Arial, sans-serif; }
    #bs-who { display: flex; gap: 16px; align-items: center; padding: 18px 20px; border-radius: 16px;
              background: var(--yt-spec-badge-chip-background, rgba(128,128,128,0.12)); margin-bottom: 22px; }
    #bs-who .em { font-size: 44px; }
    #bs-who .n { font-size: 20px; font-weight: 700; }
    #bs-who .l { opacity: 0.7; font-size: 14px; margin-top: 2px; }
    #bs-who .q { opacity: 0.5; font-size: 12px; margin-top: 6px; }
    #bs-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 24px 16px; }
    .bs-card { text-decoration: none; color: inherit; }
    .bs-card img { width: 100%; aspect-ratio: 16/9; object-fit: cover; border-radius: 12px; background: #222; display: block; }
    .bs-t { font-size: 15px; font-weight: 500; margin-top: 10px; line-height: 1.35; display: -webkit-box;
            -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .bs-m { font-size: 13px; opacity: 0.65; margin-top: 4px; }
    .bs-note { opacity: 0.6; font-size: 15px; padding: 40px 0; }
    #bs-pick { position: fixed; left: 16px; bottom: 16px; z-index: 9999; font: 13px system-ui, sans-serif; }
    #bs-pick > button { all: unset; cursor: pointer; padding: 8px 14px; border-radius: 12px;
                        background: rgba(18,18,18,0.9); color: #eee; }
    #bs-menu { display: none; position: absolute; bottom: 44px; left: 0; width: 280px; padding: 6px;
               border-radius: 14px; background: rgba(18,18,18,0.95); color: #eee; }
    #bs-pick.open #bs-menu { display: block; }
    #bs-menu button { all: unset; cursor: pointer; display: block; width: 100%; box-sizing: border-box;
                      padding: 7px 10px; border-radius: 9px; }
    #bs-menu button:hover { background: rgba(255,255,255,0.1); }
    #bs-menu small { opacity: 0.55; margin-left: 6px; }
  `;
  document.head.appendChild(css);

  const mk = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const picker = mk('div'); picker.id = 'bs-pick';
  const pickBtn = mk('button', null, '👤 See YouTube as…');
  const menu = mk('div'); menu.id = 'bs-menu';
  pickBtn.addEventListener('click', () => picker.classList.toggle('open'));
  const me = mk('button', null, '🪞 Me again');
  me.addEventListener('click', () => choose(null));
  menu.append(me);
  for (const p of PERSONAS) {
    const b = mk('button', null, `${p.emoji} ${p.who}`);
    b.append(mk('small', null, p.where));
    b.addEventListener('click', () => choose(p));
    menu.append(b);
  }
  picker.append(menu, pickBtn);
  document.body.appendChild(picker);

  function host() {
    const b = document.querySelector('ytd-browse[page-subtype="home"]');
    return b && (b.querySelector('#primary') || b);
  }

  function choose(p) {
    picker.classList.remove('open');
    active = p;
    pickBtn.textContent = p ? `${p.emoji} Living as ${p.who.split(',')[0]}` : '👤 See YouTube as…';
    document.body.classList.toggle('bs-on', !!p);
    if (!p) {
      document.getElementById('bs-feed')?.remove();
      return;
    }
    if (!cache.has(p.who)) {
      cache.set(p.who, { videos: new Map(), nextTopic: 0, error: false });
      loadTopic(p);
    } else {
      render(p);
    }
  }

  async function loadTopic(p) {
    const feed = cache.get(p.who);
    const topic = p.q[feed.nextTopic];
    if (pending || active !== p || location.pathname !== '/' || !topic) {
      render(p);
      return;
    }
    pending = true;
    feed.error = false;
    render(p);
    try {
      const results = await search(topic, p);
      if (results.length) {
        for (const video of results) feed.videos.set(video.id, video);
        feed.nextTopic++;
      } else {
        feed.error = true;
      }
    } catch {
      feed.error = true;
    } finally {
      pending = false;
      if (active && location.pathname === '/') render(active);
    }
  }

  function render(p) {
    const h = host();
    if (!h || active !== p || location.pathname !== '/') return;
    let feed = document.getElementById('bs-feed');
    if (!feed) { feed = mk('div'); feed.id = 'bs-feed'; h.prepend(feed); }
    const state = cache.get(p.who);
    const who = mk('div'); who.id = 'bs-who';
    const txt = mk('div');
    txt.append(mk('div', 'n', `${p.who} · ${p.where}`), mk('div', 'l', p.line),
               mk('div', 'q', 'Interests: ' + p.q.join(' · ')));
    who.append(mk('div', 'em', p.emoji), txt);
    const grid = mk('div'); grid.id = 'bs-grid';
    for (const v of state.videos.values()) {
      const a = mk('a', 'bs-card');
      a.href = '/watch?v=' + v.id;
      const img = mk('img');
      img.src = `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;
      img.loading = 'lazy';
      a.append(img, mk('div', 'bs-t', v.title), mk('div', 'bs-m', [v.channel, v.views, v.age].filter(Boolean).join(' · ')));
      grid.append(a);
    }
    feed.replaceChildren(who, grid);
    const topic = p.q[state.nextTopic];
    if (topic) {
      const label = pending ? 'Loading…' : state.error ? `Retry: ${topic}` : `Load topic: ${topic}`;
      const more = mk('button', null, label);
      more.disabled = pending;
      more.addEventListener('click', () => loadTopic(p));
      feed.append(more);
    }
  }

  window.addEventListener('yt-navigate-finish', () => {
    picker.style.display = location.pathname === '/' ? '' : 'none';
    if (active && location.pathname === '/') render(active);
  });
  picker.style.display = location.pathname === '/' ? '' : 'none';
  new MutationObserver(() => {
    if (active && !document.getElementById('bs-feed')) render(active);
  }).observe(document.body, { childList: true, subtree: true });
})();
