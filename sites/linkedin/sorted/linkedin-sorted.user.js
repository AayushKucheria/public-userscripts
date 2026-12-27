// ==UserScript==
// @name         LinkedIn, Sorted
// @namespace    aayush.world
// @version      0.3.0
// @description  Reads your LinkedIn feed for you and deals it out as cards into lanes: Opportunities, Life updates, Worth reading, Ads. "Wisdom" posts get crumpled and thrown in the bin.
// @match        https://www.linkedin.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/linkedin-sorted.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/linkedin-sorted.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ─── lanes ───────────────────────────────────────────────────────────
  const LANES = [
    { id: 'opp',  icon: '💼', name: 'Opportunities', hint: 'jobs · fellowships · grants · calls', color: '#2f7d5b',
      words: ['hiring', "we're hiring", 'we are hiring', 'job', 'jobs', 'role', 'roles', 'position', 'positions', 'apply',
              'applications', 'application', 'deadline', 'fellowship', 'fellowships', 'grant', 'grants', 'scholarship',
              'internship', 'intern', 'phd', 'postdoc', 'call for', 'cohort', 'open role', 'join our team', 'recruiting',
              'vacancy', 'opening', 'openings', 'funding', 'residency', 'bootcamp', 'nominations', 'rfp', 'bounty'] },
    { id: 'life', icon: '🎉', name: 'Life updates', hint: 'new jobs · moves · milestones', color: '#c0702a',
      words: ['starting a new position', 'new position', "i've joined", 'i have joined', 'joined', 'new role', 'promoted',
              'promotion', 'graduated', 'graduation', 'defended', 'married', 'wedding', 'baby', 'welcomed', 'moved to',
              'relocated', 'work anniversary', 'years at', 'last day', 'farewell', 'new chapter', 'next chapter',
              'certificate', 'certified', 'completed', 'started', 'starting', 'left', 'leaving', 'retire', 'retiring',
              'building a company', "i'm building", 'founded', 'co-founded', 'launched my', 'celebrating',
              'happy to share', 'excited to share', 'thrilled to share', 'engaged', 'my first'] },
    { id: 'read', icon: '📚', name: 'Worth reading', hint: 'papers · essays · talks · data', color: '#3b5ea8',
      words: ['paper', 'published', 'publication', 'article', 'blog', 'essay', 'research', 'study', 'report', 'talk',
              'podcast', 'episode', 'newsletter', 'wrote', 'we found', 'data', 'arxiv', 'preprint', 'dataset',
              'benchmark', 'analysis', 'results', 'write-up', 'thread', 'book', 'chapter', 'lecture', 'interview'] },
    { id: 'ads',  icon: '📣', name: 'Ads & selling', hint: 'promoted · webinars · launches', color: '#8a4fb0',
      words: ['promoted', 'sponsored', 'webinar', 'register', 'sign up', 'signup', 'demo', 'book a call', 'free trial',
              'discount', 'offer', 'limited time', 'launch', 'product hunt', 'check out our', 'our new', 'pricing',
              'customers', 'clients', 'roi', 'leads', 'pipeline', 'saas', 'save your spot', 'link in comments'] },
    { id: 'wis',  icon: '🧘', name: 'Wisdom', hint: 'guru posts · drag them to the bin', color: '#9a8f6a' },
    { id: 'misc', icon: '🌀', name: 'Everything else', hint: '', color: '#666' },
  ];

  // The wisdom detector (goes to the bin, not a lane).
  const WISDOM = [
    [/\b(lessons?|mindset|discipline|consistency|success|leadership|leaders|mentor|grind|hustle|growth mindset)\b/gi, 0.12],
    [/\b(most people|unpopular opinion|hot take|nobody talks about|the secret|stop doing|here'?s (?:the thing|what|why)|let that sink in|read that again)\b/gi, 0.35],
    [/\b(agree|thoughts)\s*\?\s*$/gim, 0.3],
    [/♻️|\brepost (?:this|if|to)\b|\bfollow (?:me )?for more\b/gi, 0.3],
    [/\b(never|always|remember|be the|you are|you're not|your network is your net worth|comfort zone)\b/gi, 0.06],
    [/\bwhat (?:my|a) [\w ]{2,20} taught me\b/gi, 0.5],
  ];

  function classify(text, promoted) {
    const t = ' ' + text.toLowerCase().replace(/\s+/g, ' ') + ' ';
    const scores = {}, why = {};
    for (const lane of LANES) {
      if (!lane.words) continue;
      scores[lane.id] = 0; why[lane.id] = [];
      for (const w of lane.words) {
        const re = new RegExp('(?:^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\']/g, (c) => c === "'" ? "['’]" : '\\' + c) + '(?:[^a-z]|$)', 'g');
        const n = (t.match(re) || []).length;
        if (n) { scores[lane.id] += Math.min(3, n) * (w.includes(' ') ? 2 : 1); why[lane.id].push(w); }
      }
    }
    if (promoted) { scores.ads += 6; why.ads.unshift('Promoted'); }

    // Wisdom score
    let wisdom = 0;
    for (const [re, w] of WISDOM) wisdom += (text.match(re) || []).length * w;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 6 && lines.filter((l) => l.length < 70).length / lines.length > 0.7) wisdom += 0.4;
    const emojis = (text.match(/\p{Extended_Pictographic}/gu) || []).length;
    if (emojis >= 4) wisdom += 0.15;

    const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
    if (wisdom >= 0.55 && !(best[0] === 'opp' && best[1] >= 3) && !promoted) {
      return { lane: 'wis', why: ['wisdom ' + Math.round(wisdom * 100)] };
    }
    if (!best || best[1] < 2) return { lane: 'misc', why: [] };
    return { lane: best[0], why: why[best[0]].slice(0, 4) };
  }

  // ─── reading posts out of the page ───────────────────────────────────
  const isRepost = (b) => /^repost$/i.test((b.innerText || '').trim()) || /^repost\b/i.test(b.getAttribute('aria-label') || '');
  function findPosts() {
    const reposts = [...document.querySelectorAll('button')].filter(isRepost);
    const out = new Set();
    for (const btn of reposts) {
      let node = btn, post = null;
      while (node.parentElement && node.parentElement !== document.body) {
        const parent = node.parentElement;
        if (parent.tagName === 'MAIN' || parent.id === 'ls-overlay' ||
            reposts.filter((b) => parent.contains(b)).length > 1) break;
        node = post = parent;
      }
      if (post) out.add(post);
    }
    return [...out];
  }

  function textOf(post) {
    const known = post.querySelector('.update-components-text, .feed-shared-inline-show-more-text, [data-testid*="commentary"]');
    if (known) return known.innerText.trim();
    let best = '', bestLen = 0;
    for (const el of post.querySelectorAll('[dir="ltr"], p, div, span')) {
      if ([...el.querySelectorAll('button')].some((b) => !/^…?\s*(see )?more$/i.test((b.innerText || '').trim()))) continue;
      if (el.closest('a[href*="/in/"], a[href*="/company/"]')) continue;
      const t = (el.innerText || '').trim();
      if (t.length > bestLen && el.children.length < 60) { best = t; bestLen = t.length; }
    }
    return best.replace(/…\s*more$/i, '').trim();
  }

  function extract(post) {
    const text = textOf(post);
    const author = post.querySelector('a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]');
    const authorLines = author ? author.innerText.split('\n').map((s) => s.trim()).filter(Boolean) : [];
    let name = authorLines[0] || '';
    if (!name) {
      const named = [...post.querySelectorAll('a[href*="/in/"], a[href*="/company/"]')].find((a) => (a.innerText || '').trim());
      name = named ? named.innerText.split('\n')[0].trim() : 'Someone';
    }
    const imgs = [...post.querySelectorAll('img')];
    const avatar = imgs.find((i) => (i.width || 0) <= 80 && i.src && !i.src.startsWith('data:'));
    const picture = imgs.find((i) => (i.naturalWidth || i.width || 0) > 250 && i.src && !i.src.startsWith('data:'));
    const head = (post.innerText || '').slice(0, 300);
    const promoted = /\bPromoted\b/.test(head) || /\bSponsored\b/.test(head);
    const all = (post.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const at = all.indexOf(name);
    const headline = all.slice(at + 1, at + 5).find((l) => l !== name && l.length > 3 && l.length < 140 &&
      !text.includes(l) && !/^(Follow|Promoted|Like|Comment|Repost|Send|•|\d+[hdwmy]\b|\W*\d+(st|nd|rd)\b)/i.test(l) &&
      !/(Like|Comment)(Repost|Send)/.test(l)) || '';
    const permalink = post.querySelector('a[href*="/feed/update/"], a[href*="/posts/"]');
    return { text, name, headline, promoted, avatar: avatar && avatar.src, picture: picture && picture.src,
             link: permalink && permalink.href, el: post };
  }

  const DEADLINE = /\b(?:deadline|apply by|due|closes?|until|before)\b[^.\n]{0,25}?\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*)/i;

  // ─── the board ───────────────────────────────────────────────────────
  const seen = new Set();
  const counts = {};
  let overlay, laneEls = {}, binCount, binPile, status, binList, binItems = [];

  const mk = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function buildBoard() {
    overlay = mk('div'); overlay.id = 'ls-overlay';
    const top = mk('div', 'ls-top');
    const title = mk('div', 'ls-title', 'Your LinkedIn, sorted');
    status = mk('div', 'ls-status', '');
    const actions = mk('div', 'ls-actions');
    const more = mk('button', null, 'Sort loaded posts');
    more.addEventListener('click', () => sortLoadedPosts());
    const copy = mk('button', null, '📋 Copy opportunities');
    copy.addEventListener('click', copyOpps);
    const close = mk('button', null, '✕');
    close.addEventListener('click', () => overlay.classList.remove('open'));
    actions.append(more, copy, close);
    top.append(title, status, actions);

    const board = mk('div', 'ls-board');
    for (const lane of LANES) {
      const col = mk('div', 'ls-lane');
      col.style.setProperty('--c', lane.color);
      const h = mk('div', 'ls-lane-h');
      const n = mk('span', 'ls-n', '0');
      h.append(mk('span', null, `${lane.icon} ${lane.name}`), n);
      const body = mk('div', 'ls-cards');
      col.append(h, mk('div', 'ls-hint', lane.hint || ' '), body);
      board.append(col);
      laneEls[lane.id] = { body, n, col };
      // Drop a card on a lane to re-sort it.
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('ls-over'); });
      col.addEventListener('dragleave', () => col.classList.remove('ls-over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('ls-over');
        const d = dragging; if (!d || d.lane === lane.id) return;
        body.prepend(d.card); move(d, lane.id);
      });
    }

    // The bin: drag cards here.
    const bin = mk('div', 'ls-bin');
    binPile = mk('div', 'ls-pile');
    const can = mk('div', 'ls-can');
    can.append(mk('div', 'ls-lid'), mk('div', 'ls-bucket'));
    binCount = mk('div', 'ls-bin-n', 'Bin · 0');
    bin.append(binPile, can, binCount, mk('div', 'ls-bin-hint', 'drag cards here'));
    bin.addEventListener('click', () => binList.classList.toggle('open'));
    bin.addEventListener('dragover', (e) => { e.preventDefault(); bin.classList.add('ls-open'); });
    bin.addEventListener('dragleave', () => bin.classList.remove('ls-open'));
    bin.addEventListener('drop', (e) => {
      e.preventDefault();
      if (dragging) trash(dragging, e.clientX, e.clientY);
      setTimeout(() => bin.classList.remove('ls-open'), 500);
    });
    binList = mk('div', 'ls-binlist');
    binList.append(mk('div', 'ls-binhead', 'In the bin'));

    overlay.append(top, board, bin, binList);
    document.body.appendChild(overlay);
  }

  let dragging = null, wisTotal = 0;
  const binned = [];

  function move(d, to) {
    counts[d.lane]--; laneEls[d.lane].n.textContent = counts[d.lane];
    d.lane = to;
    counts[to] = (counts[to] || 0) + 1; laneEls[to].n.textContent = counts[to];
    renderStatus();
  }

  function trash(d, x, y) {
    counts[d.lane]--; laneEls[d.lane].n.textContent = counts[d.lane];
    // A crumpled copy flies from where you dropped it into the can.
    const r = d.card.getBoundingClientRect();
    const ghost = d.card.cloneNode(true);
    ghost.className = 'ls-card ls-crumple';
    Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' });
    const binR = binPile.getBoundingClientRect();
    ghost.style.setProperty('--tx', `${binR.left + binR.width / 2 - r.left - r.width / 2}px`);
    ghost.style.setProperty('--ty', `${binR.top - r.top - 40}px`);
    overlay.append(ghost);
    d.card.remove();
    binned.push(d.p);
    setTimeout(() => {
      ghost.remove();
      const ball = mk('div', 'ls-ball');
      ball.style.setProperty('--r', `${(Math.random() * 360) | 0}deg`);
      ball.style.setProperty('--x', `${(Math.random() * 70 - 35) | 0}px`);
      ball.style.bottom = `${(binPile.children.length % 3) * 12}px`;
      binPile.append(ball);
      binCount.textContent = `Bin · ${binned.length}`;
      const row = mk('div', 'ls-binrow');
      row.append(mk('b', null, d.p.name + ': '), document.createTextNode(d.p.text.replace(/\s+/g, ' ').slice(0, 160) + '…'));
      binList.append(row);
      renderStatus();
    }, 900);
  }

  function card(p, verdict) {
    const c = mk('div', 'ls-card');
    const who = mk('div', 'ls-who');
    if (p.avatar) { const i = mk('img'); i.src = p.avatar; who.append(i); }
    const names = mk('div');
    names.append(mk('div', 'ls-name', p.name), mk('div', 'ls-headline', p.headline));
    who.append(names);
    c.append(who);
    const first = p.text.split(/(?<=[.!?])\s|\n/)[0] || '';
    c.append(mk('div', 'ls-lead', first.slice(0, 140)));
    const rest = p.text.slice(first.length).trim();
    if (rest) c.append(mk('div', 'ls-text', rest.slice(0, 220) + (rest.length > 220 ? '…' : '')));
    if (p.picture) { const i = mk('img', 'ls-pic'); i.src = p.picture; c.append(i); }
    const chips = mk('div', 'ls-chips');
    const dl = verdict.lane === 'opp' && p.text.match(DEADLINE);
    if (dl) chips.append(mk('span', 'ls-chip ls-deadline', '⏰ ' + dl[1]));
    for (const w of verdict.why) chips.append(mk('span', 'ls-chip', w));
    c.append(chips);
    c.draggable = true;
    c.addEventListener('dragstart', (e) => {
      dragging = c._d; c.classList.add('ls-dragging');
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.name);
    });
    c.addEventListener('dragend', () => { c.classList.remove('ls-dragging'); dragging = null; });
    c.addEventListener('click', () => {
      if (p.link) { window.open(p.link, '_blank'); return; }
      overlay.classList.remove('open');
      p.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      p.el.classList.add('ls-flash');
      setTimeout(() => p.el.classList.remove('ls-flash'), 2200);
    });
    return c;
  }

  function place(p) {
    const key = (p.name + '|' + p.text.slice(0, 120));
    if (!p.text || seen.has(key)) return;
    seen.add(key);
    const v = classify(p.text, p.promoted);
    counts[v.lane] = (counts[v.lane] || 0) + 1;
    if (v.lane === 'wis') wisTotal++;

    const c = card(p, v);
    c._d = { card: c, p, lane: v.lane };
    c.classList.add('ls-in');
    laneEls[v.lane].body.prepend(c);
    laneEls[v.lane].n.textContent = counts[v.lane];
    renderStatus();
  }

  function renderStatus(extra) {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const read = seen.size, wis = wisTotal;
    status.textContent = (extra ? extra + ' · ' : '') +
      `${read} posts read · ${read ? Math.round((wis / read) * 100) : 0}% of your feed was wisdom · ${binned.length} binned`;
  }

  function sortLoadedPosts() {
    const startCount = seen.size;
    for (const post of findPosts()) {
      if (post.dataset.lsDone) continue;
      const p = extract(post);
      if (!p.text) continue;
      place(p);
      post.dataset.lsDone = '1';
    }
    const added = seen.size - startCount;
    renderStatus(added ? `sorted ${added} loaded posts` : 'scroll the feed to load more posts');
  }

  async function copyOpps() {
    const opps = [...laneEls.opp.body.querySelectorAll('.ls-card')].map((c) => c.innerText.replace(/\n+/g, ' — '));
    try { await navigator.clipboard.writeText(opps.join('\n\n')); renderStatus(`copied ${opps.length} opportunities`); }
    catch { renderStatus('copy failed'); }
  }

  // ─── look ────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
    #ls-launch { all: unset; cursor: pointer; }
    #ls-launch { position: fixed; left: 16px; bottom: 16px; z-index: 9998; padding: 12px 18px; border-radius: 14px;
                 background: #1d1b17; color: #f6eedd; font: 700 14px system-ui, sans-serif;
                 box-shadow: 0 8px 30px rgba(0,0,0,0.3); }
    #ls-overlay { position: fixed; inset: 0; z-index: 99999; display: none; flex-direction: column;
                  background: radial-gradient(ellipse at top, #2a2620, #14120f); color: #f2ead8;
                  font: 13px/1.45 system-ui, -apple-system, sans-serif; }
    #ls-overlay.open { display: flex; }
    .ls-top { display: flex; align-items: center; gap: 18px; padding: 16px 24px; }
    .ls-title { font: 700 24px Georgia, serif; }
    .ls-status { flex: 1; opacity: 0.65; }
    .ls-actions { display: flex; gap: 8px; }
    .ls-actions button { all: unset; cursor: pointer; padding: 7px 12px; border-radius: 9px; background: rgba(255,255,255,0.08); }
    .ls-board { flex: 1; min-height: 0; display: flex; gap: 14px; padding: 0 24px 24px; overflow-x: auto;
                scrollbar-color: rgba(255,255,255,0.25) transparent; }
    .ls-board::after { content: ""; flex: 0 0 200px; }
    .ls-lane { flex: 0 0 290px; display: flex; flex-direction: column; min-height: 0; border-radius: 16px; padding: 12px;
               background: rgba(255,255,255,0.04); border-top: 4px solid var(--c); }
    .ls-lane-h { display: flex; justify-content: space-between; font-weight: 700; font-size: 15px; }
    .ls-n { background: var(--c); border-radius: 10px; padding: 0 8px; font-size: 12px; line-height: 20px; }
    .ls-hint { opacity: 0.45; font-size: 11px; margin: 2px 0 10px; }
    .ls-cards { overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding-right: 4px; }
    .ls-card { background: #fbf7ee; color: #1d1b17; border-radius: 12px; padding: 12px; cursor: pointer;
               box-shadow: 0 4px 14px rgba(0,0,0,0.3); transition: transform 0.15s; flex-shrink: 0; }
    .ls-card:hover { transform: translateY(-2px) rotate(-0.4deg); }
    .ls-who { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
    .ls-who img { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
    .ls-name { font-weight: 700; }
    .ls-headline { font-size: 11px; opacity: 0.6; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
    .ls-lead { font: 600 15px/1.35 Georgia, serif; margin-bottom: 4px; }
    .ls-text { font-size: 12px; opacity: 0.75; }
    .ls-pic { width: 100%; max-height: 140px; object-fit: cover; border-radius: 8px; margin-top: 8px; }
    .ls-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
    .ls-chip { font-size: 10px; padding: 1px 7px; border-radius: 8px; background: rgba(0,0,0,0.07); }
    .ls-deadline { background: #ffe1a8; font-weight: 700; }
    .ls-in { animation: ls-in 0.5s cubic-bezier(.2,1.4,.4,1) both; }
    @keyframes ls-in { from { transform: translateY(-60px) scale(0.85) rotate(-6deg); opacity: 0; } }

    /* The bin */
    .ls-bin { position: absolute; right: 24px; bottom: 24px; width: 170px; text-align: center; cursor: pointer; z-index: 10;
              padding: 14px 0 8px; border-radius: 20px; transition: background 0.2s, transform 0.2s; }
    .ls-bin.ls-open { background: rgba(232, 96, 80, 0.18); transform: scale(1.08); }
    .ls-bin.ls-open .ls-lid { transform: rotate(-35deg) translateY(-6px); }
    .ls-bin-hint { font-size: 11px; opacity: 0.5; }
    .ls-lane.ls-over { background: rgba(255,255,255,0.1); }
    .ls-dragging { opacity: 0.4; }
    .ls-card { cursor: grab; }
    .ls-crumple { position: fixed; z-index: 20; pointer-events: none; margin: 0;
                  animation: ls-crumple2 0.9s cubic-bezier(.5,0,.8,.6) forwards; }
    @keyframes ls-crumple2 {
      30% { transform: scale(0.75) rotate(10deg); filter: grayscale(1) contrast(1.3);
            clip-path: polygon(10% 5%, 40% 0, 70% 8%, 100% 0, 92% 40%, 100% 75%, 80% 100%, 45% 90%, 15% 100%, 0 70%, 8% 35%); }
      60% { transform: scale(0.2) rotate(200deg); border-radius: 50%; }
      100% { transform: translate(var(--tx), var(--ty)) scale(0.08) rotate(560deg); border-radius: 50%; opacity: 0.6; }
    }
    .ls-binhead { font-weight: 700; margin-bottom: 6px; }
    .ls-can { position: relative; width: 120px; height: 140px; margin: 0 auto; }
    .ls-lid { position: absolute; top: 0; left: -8px; right: -8px; height: 14px; border-radius: 6px; background: #8d8a80;
              transform-origin: left center; transition: transform 0.3s; }
    .ls-bin:hover .ls-lid { transform: rotate(-25deg); }
    .ls-bucket { position: absolute; top: 16px; left: 6px; right: 6px; bottom: 0;
                 background: repeating-linear-gradient(90deg, #77746b 0 6px, #6a675f 6px 14px);
                 clip-path: polygon(0 0, 100% 0, 90% 100%, 10% 100%); }
    .ls-pile { position: absolute; left: 0; right: 0; bottom: 152px; height: 0; z-index: 2; }
    .ls-ball { position: absolute; left: calc(50% + var(--x)); bottom: 0; width: 26px; height: 22px; margin-left: -13px;
               background: #e8e1d0; border-radius: 45% 55% 50% 40%; transform: rotate(var(--r));
               box-shadow: inset -4px -4px 0 rgba(0,0,0,0.12), inset 3px 2px 0 rgba(255,255,255,0.6);
               animation: ls-drop 0.4s ease-in both; }
    .ls-ball:nth-child(n+16) { display: none; }
    @keyframes ls-drop { from { transform: translateY(-80px) rotate(var(--r)); opacity: 0; } }
    .ls-bin-n { margin-top: 8px; font-weight: 700; }
    .ls-throw { position: absolute; left: 50%; top: 40%; width: 260px; margin-left: -130px; z-index: 5;
                animation: ls-crumple 1.3s ease-in forwards; pointer-events: none; }
    @keyframes ls-crumple {
      0%   { transform: scale(0.8); opacity: 0; }
      20%  { transform: scale(1); opacity: 1; filter: none; }
      45%  { transform: scale(0.7) rotate(8deg); filter: grayscale(1) contrast(1.4);
             clip-path: polygon(10% 5%, 40% 0, 70% 8%, 100% 0, 92% 40%, 100% 75%, 80% 100%, 45% 90%, 15% 100%, 0 70%, 8% 35%); }
      65%  { transform: scale(0.25) rotate(160deg); border-radius: 50%; }
      100% { transform: translate(calc(50vw - 110px), calc(50vh - 120px)) scale(0.1) rotate(540deg); opacity: 0.8;
             border-radius: 50%; }
    }
    .ls-binlist { position: absolute; right: 210px; bottom: 24px; width: 360px; max-height: 50vh; overflow-y: auto;
                  display: none; background: #e8e1d0; color: #333; border-radius: 12px; padding: 12px;
                  font: 12px/1.45 Georgia, serif; box-shadow: 0 10px 30px rgba(0,0,0,0.4); }
    .ls-binlist.open { display: block; }
    .ls-binrow { padding: 6px 0; border-bottom: 1px dashed rgba(0,0,0,0.15); transform: rotate(-0.3deg); }
    .ls-flash { outline: 4px solid #e8b04a !important; outline-offset: 2px; transition: outline 0.3s; }
  `;
  document.head.appendChild(css);

  const launch = mk('button', null, '🗂 Sort my feed');
  launch.id = 'ls-launch';
  launch.addEventListener('click', () => {
    if (!overlay) buildBoard();
    overlay.classList.add('open');
    renderStatus('reading your feed…');
    sortLoadedPosts();
  });
  document.body.appendChild(launch);
})();
