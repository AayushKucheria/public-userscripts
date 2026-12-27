// ==UserScript==
// @name         Twitter Weather Radio
// @namespace    aayush.world
// @version      0.4.0
// @description  Listen to your Twitter/X feed as background music. One button. Each tweet is a note; its colour tells you what kind.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/twitter-weather-radio.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/twitter-weather-radio.user.js
// ==/UserScript==

(function () {
  'use strict';

  const BPM = 132;
  const VIRAL_LIKES = 20000;

  // What each kind of tweet sounds like, and its colour on screen.
  const KINDS = {
    pos: { label: 'warm',       color: '#e8c25a', hint: 'soft high chime' },
    neg: { label: 'heated',     color: '#e0604f', hint: 'short buzzy stab' },
    neu: { label: 'neutral',    color: '#7fa6c9', hint: 'gentle pluck' },
    img: { label: 'image only', color: '#a68bd6', hint: 'low thump' },
  };

  const POS = new Set(('love loved lovely beautiful great good amazing wonderful happy joy ' +
    'thanks thank grateful excited awesome brilliant kind gentle calm proud congrats ' +
    'congratulations win won best delight delightful fun funny lol haha nice cool sweet ' +
    'hope hopeful peace celebrate glad yay incredible fantastic warm wholesome').split(' '));
  const NEG = new Set(('hate hated awful terrible horrible bad worst angry rage furious ' +
    'stupid idiot idiots disgusting pathetic evil corrupt liar lies lying fraud scam ' +
    'disaster crisis war dead death kill killed attack attacked shame shameful outrage ' +
    'insane ridiculous trash garbage fail failed failure broken sick sad worse fear ' +
    'dangerous threat destroy destroyed clown clowns wtf collapse crash').split(' '));
  const MAJOR = [0, 2, 4, 7, 9, 12, 14, 16];
  const MINOR = [0, 3, 5, 7, 10, 12, 15, 17];

  let ctx, master, reverbIn, noiseBuf;
  let playing = false, nextBeat = 0, beatCount = 0, loopIdx = 0;
  const played = new Set(), queue = [], visible = new Map(), observed = new WeakSet();

  // ─── reading a tweet ─────────────────────────────────────────────────
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Math.abs(h);
  }

  function toNote(article) {
    const link = article.querySelector('a[href*="/status/"]');
    const textEl = article.querySelector('[data-testid="tweetText"]');
    const text = textEl ? textEl.innerText.trim() : '';
    const id = (link && link.getAttribute('href')) || text.slice(0, 80);
    if (!id) return null;

    const words = text.toLowerCase().match(/[a-z']+/g) || [];
    let s = 0;
    for (const w of words) { if (POS.has(w)) s++; if (NEG.has(w)) s--; }
    const letters = (text.match(/[a-zA-Z]/g) || []).length;
    const shouty = letters > 8 && (text.match(/[A-Z]/g) || []).length / letters > 0.5;
    const intensity = Math.min(1, (shouty ? 0.5 : 0) + (text.match(/!/g) || []).length * 0.15 + Math.abs(s) * 0.2);
    const kind = !words.length ? 'img' : s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu';

    const btn = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
    const m = ((btn && btn.getAttribute('aria-label')) || '').match(/([\d,]+)/);
    const likes = m ? parseInt(m[1].replace(/,/g, ''), 10) : 0;

    const scale = kind === 'neg' ? MINOR : MAJOR;
    const base = { pos: 523.25, neg: 220, neu: 329.63, img: 110 }[kind];
    return {
      id, article, kind, intensity, likes,
      freq: base * Math.pow(2, scale[hash(id) % scale.length] / 12),
      question: /\?$/.test(text),
      loud: Math.min(1, Math.log10(likes + 1) / 5),
      unusual: likes >= VIRAL_LIKES || (kind === 'neg' && intensity >= 0.7),
      snippet: text ? text.replace(/\s+/g, ' ').slice(0, 60) : '(image / video)',
    };
  }

  // ─── sound ───────────────────────────────────────────────────────────
  function initAudio() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);

    const conv = ctx.createConvolver();
    const len = ctx.sampleRate * 1.6;            // shorter room: no long hanging tones
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    conv.buffer = buf;
    const wet = ctx.createGain(); wet.gain.value = 0.3;
    reverbIn = conv;
    conv.connect(wet).connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }

  function voice({ start, freq, type, peak, dur, cutoff, bend, detune }) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff;
    f.connect(g); g.connect(master); g.connect(reverbIn);
    for (const dt of detune ? [-detune, detune] : [0]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, start);
      o.detune.value = dt;
      if (bend) o.frequency.exponentialRampToValueAtTime(freq * 1.12, start + dur * 0.7);
      o.connect(f); o.start(start); o.stop(start + dur + 0.05);
    }
  }

  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.1);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.3);
  }

  function hat(t, level) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(hp).connect(g).connect(master); src.start(t); src.stop(t + 0.05);
  }

  function sound(n, t, fresh) {
    const peak = (0.06 + 0.24 * n.loud) * (fresh ? 1 : 0.45);
    if (n.kind === 'pos') voice({ start: t, freq: n.freq, type: 'sine', peak, dur: 0.6, cutoff: 3000, bend: n.question });
    else if (n.kind === 'neg') voice({ start: t, freq: n.freq, type: 'sawtooth', peak: peak * 0.75,
      dur: 0.18, cutoff: 800 + n.intensity * 3000, detune: 20 + n.intensity * 30, bend: n.question });
    else if (n.kind === 'neu') voice({ start: t, freq: n.freq, type: 'triangle', peak, dur: 0.35, cutoff: 1600, bend: n.question });
    else voice({ start: t, freq: n.freq, type: 'sine', peak: peak * 0.9, dur: 0.25, cutoff: 300 });

    if (fresh && n.unusual) {
      voice({ start: t, freq: 1567.98, type: 'sine', peak: 0.12, dur: 1.5, cutoff: 8000 });
      voice({ start: t, freq: 1567.98 * 2.76, type: 'sine', peak: 0.03, dur: 0.8, cutoff: 9000 });
    }

    setTimeout(() => {
      const c = KINDS[n.kind].color;
      n.article.style.boxShadow = `inset ${fresh ? 5 : 2}px 0 0 ${c}`;
      setTimeout(() => { n.article.style.boxShadow = ''; }, fresh ? 600 : 220);
      if (fresh) showNowPlaying(n);
      if (fresh && n.unusual) {
        n.article.classList.add('wr-unusual');
        setTimeout(() => n.article.classList.remove('wr-unusual'), 8000);
      }
    }, Math.max(0, (t - ctx.currentTime) * 1000));
  }

  // One step per eighth note: new tweets first, otherwise loop what's on screen.
  function step(t) {
    if (beatCount % 4 === 0) kick(t);
    hat(t, beatCount % 2 ? 0.04 : 0.02);
    if (queue.length) sound(queue.shift(), t, true);
    else if (visible.size && beatCount % 3 !== 2) {
      const notes = [...visible.values()];
      sound(notes[loopIdx++ % notes.length], t, false);
    }
    beatCount++;
  }

  setInterval(() => {
    if (!playing) return;
    const stepLen = 60 / BPM / 2;
    if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.05;
    while (nextBeat < ctx.currentTime + 0.12) { step(nextBeat); nextBeat += stepLen; }
  }, 25);

  // ─── watching the feed ───────────────────────────────────────────────
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) { visible.delete(e.target); continue; }
      const n = toNote(e.target);
      if (!n) continue;
      visible.set(e.target, n);
      if (!played.has(n.id) && playing) { played.add(n.id); queue.push(n); }
    }
    if (queue.length > 12) queue.splice(0, queue.length - 12);
  }, { threshold: 0.4 });

  setInterval(() => {
    document.querySelectorAll('article[data-testid="tweet"]').forEach((a) => {
      if (!observed.has(a)) { observed.add(a); io.observe(a); }
    });
    for (const a of visible.keys()) if (!a.isConnected) visible.delete(a);
  }, 500);

  // ─── UI: one button, a "now playing" line, a legend ──────────────────
  const style = document.createElement('style');
  style.textContent = `
    #wr { position: fixed; left: 16px; bottom: 16px; z-index: 99999;
          padding: 6px; border-radius: 14px; background: rgba(18,18,18,0.9); color: #ddd;
          backdrop-filter: blur(10px); font: 13px/1.4 system-ui, sans-serif; }
    #wr.open { width: 290px; padding: 10px; }
    #wr-bar { display: flex; gap: 4px; align-items: center; }
    #wr-bar button { all: unset; cursor: pointer; padding: 5px 10px; border-radius: 9px;
                     background: rgba(255,255,255,0.07); }
    #wr-bar button.on, #wr-play { background: #e8d48a !important; color: #111; font-weight: 600; }
    #wr-details { display: none; }
    #wr.open #wr-details { display: block; }
    #wr-now { margin-top: 10px; min-height: 38px; display: none; }
    body.wr-hide article[data-testid="tweet"] { filter: blur(12px); opacity: 0.15;
                                                transition: filter 0.8s, opacity 0.8s; }
    body.wr-hide article.wr-unusual { filter: none; opacity: 1;
                                      outline: 2px solid #e8d48a; outline-offset: -2px; }
    #wr-now .k { font-weight: 600; }
    #wr-now .s { opacity: 0.7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #wr-legend { margin-top: 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px;
                 font-size: 12px; opacity: 0.75; }
    #wr-legend .dot, #wr-now .dot { display: inline-block; width: 8px; height: 8px;
                                    border-radius: 50%; margin-right: 6px; }
  `;
  document.head.appendChild(style);

  const mk = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const dot = (color) => { const d = mk('span', 'dot'); d.style.background = color; return d; };

  const panel = mk('div'); panel.id = 'wr';
  const bar = mk('div'); bar.id = 'wr-bar';
  const playBtn = mk('button', null, '▶ Play'); playBtn.id = 'wr-play';
  const hideBtn = mk('button', null, '👁'); hideBtn.title = 'Hide the feed (only bells show)';
  const moreBtn = mk('button', null, '▾'); moreBtn.title = 'Show legend and now playing';
  bar.append(playBtn, hideBtn, moreBtn);
  const details = mk('div'); details.id = 'wr-details';
  hideBtn.addEventListener('click', () => {
    const on = document.body.classList.toggle('wr-hide');
    hideBtn.classList.toggle('on', on);
  });
  moreBtn.addEventListener('click', () => {
    const open = panel.classList.toggle('open');
    moreBtn.textContent = open ? '▴' : '▾';
  });
  const now = mk('div'); now.id = 'wr-now';
  const legend = mk('div'); legend.id = 'wr-legend';
  for (const k of Object.values(KINDS)) {
    const row = mk('div');
    row.title = k.hint;
    row.append(dot(k.color), document.createTextNode(`${k.label} — ${k.hint}`));
    legend.append(row);
  }
  const bellRow = mk('div', null, '🔔 bell = viral or very heated');
  bellRow.style.gridColumn = '1 / -1';
  legend.append(bellRow);
  details.append(now, legend);
  panel.append(bar, details);
  document.body.appendChild(panel);

  function showNowPlaying(n) {
    const k = KINDS[n.kind];
    const head = mk('div', 'k');
    head.append(dot(k.color), document.createTextNode(
      k.label + (n.unusual ? ' 🔔' : '') + (n.likes ? ` · ${n.likes.toLocaleString()} likes` : '')));
    head.style.color = k.color;
    now.replaceChildren(head, mk('div', 's', n.snippet));
    now.style.display = 'block';
  }

  playBtn.addEventListener('click', () => {
    if (!ctx) initAudio();
    playing = !playing;
    if (playing) {
      ctx.resume();
      master.gain.setTargetAtTime(0.7, ctx.currentTime, 0.2);
      for (const n of visible.values()) if (!played.has(n.id)) { played.add(n.id); queue.push(n); }
    } else {
      master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
    }
    playBtn.textContent = playing ? '■ Stop' : '▶ Play';
  });

})();
