// ==UserScript==
// @name         Cricket Ad Mute
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.1.1
// @description  Mutes a live stream while the TV channel's logo is off screen (ad breaks) and unmutes when it comes back. Works on any site; only acts on a large playing video.
// @match        *://*/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/cricket-ad-mute.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/cricket-ad-mute.user.js
// ==/UserScript==

(() => {
  'use strict';

  // ── Tunables ───────────────────────────────────────────────
  // Everything runs in samples, so tests can shorten TICK_MS and play the fixture faster.
  const TEST = window.__cricketAdMuteTest || {};
  const TICK_MS = TEST.tickMs || 1000;      // one frame sample per second
  const CALIB_EVERY = 2;                     // calibration keeps every 2nd sample…
  const CALIB_FRAMES = 30;                   // …so it learns the logo over ~60s of play
  const MIN_VIDEO_PX = 360;                  // ignore thumbnails, previews and ad widgets
  // Edge correlation above this = logo on screen. Measured on 122 live cricbuzz frames (2026-11-18):
  // logo on screen 0.74–0.99 (lowest over bright sky / a white board), no logo ≤0.17.
  const PRESENT = 0.33;                      // midway between the two
  const ABSENT_TO_MUTE = 3;                  // 3 samples without the logo → ad break
  const PRESENT_TO_UNMUTE = 2;               // 2 samples with it → back to cricket
  const W = 320, H = 180;                    // sampling resolution
  const REGION_W = Math.round(W * 0.32), REGION_H = Math.round(H * 0.3); // top corners searched for a logo
  const STATIC = 40;                         // max luma range for a pixel to count as "didn't move"
  const EDGE = 35;                           // min luma step for a static pixel to count as a graphic's edge
  const MIN_LOGO_PX = 25;
  const MIN_MOTION = 0.3;                    // calibration needs ≥30% of the frame to have changed (camera cuts)

  const HOST = location.hostname;
  const disabledHosts = () => GM_getValue('disabledHosts', []);
  if (disabledHosts().includes(HOST)) {
    GM_registerMenuCommand('Turn Cricket Ad Mute on for ' + HOST, () => {
      GM_setValue('disabledHosts', disabledHosts().filter(h => h !== HOST)); location.reload();
    });
    return;
  }

  // ── Detector (pure, luma frames W×H) ──────────────────────
  function toLuma(rgba) {
    const out = new Uint8Array(W * H);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return out;
  }

  // Over a minute of play the picture cuts between cameras; only overlays stay still.
  // The logo is the largest cluster of still, sharp-edged pixels in a top corner.
  // A pixel's range is taken between its 10th and 90th percentile, so a few odd frames
  // (buffering, a flash, a cut through black) can't make the logo look like it moved.
  function calibrate(frames) {
    // Only the top band is searched, so only it is measured.
    const n = frames.length, lo = Math.floor(n * 0.1), hi = n - 1 - lo, N = (REGION_H + 1) * W;
    const min = new Uint8Array(N), max = new Uint8Array(N), mean = new Float32Array(N), col = new Uint8Array(n);
    let moving = 0;
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < n; k++) col[k] = frames[k][i];
      col.sort();
      min[i] = col[lo]; max[i] = col[hi]; mean[i] = col[n >> 1];
      if (max[i] - min[i] > STATIC) moving++;
    }
    if (moving / N < MIN_MOTION) return null;
    let best = null;
    for (const x0 of [W - REGION_W, 0]) {
      const edges = [];
      for (let y = 1; y < REGION_H; y++) for (let x = Math.max(1, x0); x < Math.min(W - 1, x0 + REGION_W); x++) {
        const i = y * W + x;
        if (max[i] - min[i] > STATIC) continue;
        const m = mean[i];
        if (Math.max(Math.abs(m - mean[i - 1]), Math.abs(m - mean[i + 1]), Math.abs(m - mean[i - W]), Math.abs(m - mean[i + W])) > EDGE) edges.push(i);
      }
      if (!best || edges.length > best.length) best = edges;
    }
    if (best.length < MIN_LOGO_PX) return null;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const i of best) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(1, x0 - 2); y0 = Math.max(1, y0 - 2); x1 = Math.min(W - 2, x1 + 2); y1 = Math.min(REGION_H, y1 + 2);
    const box = [x0, y0, x1, y1];
    return { box, tmpl: gradients(mean, box) };
  }

  // Horizontal and vertical luma steps inside the box. Comparing edges rather than brightness
  // ignores what's behind a translucent logo (bright sky, a white sponsor board).
  function gradients(img, [x0, y0, x1, y1]) {
    const out = new Float32Array((x1 - x0 + 1) * (y1 - y0 + 1) * 2);
    let k = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      out[k++] = img[i + 1] - img[i - 1]; out[k++] = img[i + W] - img[i - W];
    }
    return out;
  }

  // Black, white or faded frames say nothing about the logo.
  function isFlat(frame) {
    let s = 0, s2 = 0, n = 0;
    for (let i = 0; i < frame.length; i += 7) { s += frame[i]; s2 += frame[i] * frame[i]; n++; }
    return s2 / n - (s / n) ** 2 < 100;  // luma std-dev under 10
  }

  // Normalised cross-correlation of the box's edges with the logo's: ~1 when the logo is there, ~0 when not.
  function score(model, frame) {
    const a = gradients(frame, model.box), b = model.tmpl, n = a.length;
    let ma = 0, mb = 0;
    for (let k = 0; k < n; k++) { ma += a[k]; mb += b[k]; }
    ma /= n; mb /= n;
    let num = 0, da = 0, db = 0;
    for (let k = 0; k < n; k++) { const x = a[k] - ma, y = b[k] - mb; num += x * y; da += x * x; db += y * y; }
    return da && db ? num / Math.sqrt(da * db) : 0;
  }

  // ── State ──────────────────────────────────────────────────
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const st = { video: null, phase: 'learning', calib: [], tick: 0, model: null, absent: 0, present: 0, inAd: false, weMuted: false, settingMute: false, blocked: new WeakSet() };
  window.__cricketAdMute = st;               // read-only peek for tests and debugging

  function pickVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      if (st.blocked.has(v) || v.paused || v.ended || v.readyState < 2 || !v.videoWidth) continue;
      const r = v.getBoundingClientRect();
      if (r.width < MIN_VIDEO_PX) continue;
      if (r.width * r.height > area) { area = r.width * r.height; best = v; }
    }
    return best;
  }

  function sample(v) {
    g.drawImage(v, 0, 0, W, H);
    return toLuma(g.getImageData(0, 0, W, H).data);  // throws SecurityError on cross-origin video
  }

  function setMuted(v, muted) {
    st.settingMute = true;
    v.muted = muted;
    // volumechange fires async; clear the flag after it.
    setTimeout(() => { st.settingMute = false; }, 0);
  }

  function enterAd(v) {
    st.inAd = true;
    if (!v.muted) { setMuted(v, true); st.weMuted = true; }
    render();
  }

  function leaveAd(v) {
    st.inAd = false;
    if (st.weMuted && v.muted) setMuted(v, false);
    st.weMuted = false;
    render();
  }

  function reset(phase = 'learning') {
    if (st.inAd && st.video) leaveAd(st.video);
    Object.assign(st, { phase, calib: [], tick: 0, model: null, absent: 0, present: 0, inAd: false, weMuted: false });
    render();
  }

  function onVolumeChange(e) {
    if (st.settingMute || e.target !== st.video) return;
    // The user unmuted during a break: leave it alone until the next one.
    if (st.inAd && !e.target.muted) { st.weMuted = false; render(); }
  }

  function tick() {
    const v = pickVideo();
    if (v !== st.video) {
      if (st.video) { st.video.removeEventListener('volumechange', onVolumeChange); if (st.inAd) leaveAd(st.video); }
      st.video = v;
      if (!v) { reset('idle'); return; }
      v.addEventListener('volumechange', onVolumeChange);
      reset('learning');
    }
    if (!v) return;
    let frame;
    try { frame = sample(v); } catch {
      st.blocked.add(v); st.video = null; reset('unreadable'); return;
    }
    // A stalled stream repeats its last frame; a buffering one goes black. Neither is an ad.
    if (v.currentTime === st.lastTime || isFlat(frame)) return;
    st.lastTime = v.currentTime;
    st.tick++;
    if (!st.model) {
      if (st.tick % CALIB_EVERY) return;
      st.calib.push(frame);
      if (st.calib.length > CALIB_FRAMES) st.calib.shift();
      if (st.calib.length === CALIB_FRAMES) {
        st.model = calibrate(st.calib);
        if (st.model) { st.calib = []; st.phase = 'watching'; render(); }
      }
      return;
    }
    st.lastScore = score(st.model, frame);
    if (st.lastScore >= PRESENT) { st.present++; st.absent = 0; } else { st.absent++; st.present = 0; }
    if (!st.inAd && st.absent >= ABSENT_TO_MUTE) enterAd(v);
    else if (st.inAd && st.present >= PRESENT_TO_UNMUTE) leaveAd(v);
  }

  // ── Badge ──────────────────────────────────────────────────
  // Shown on the video only during a break, so it's clear why the sound went off.
  // Lives inside the player's own container so it stays visible in fullscreen.
  let host, label;
  function render() {
    const v = st.video;
    // Not on a stream the user had muted themselves: nothing changed, nothing to explain.
    const show = v && st.inAd && (st.weMuted || !v.muted);
    if (!show) { host?.remove(); return; }
    if (!host) {
      host = document.createElement('cricket-ad-mute');
      const root = host.attachShadow({ mode: 'open' });
      const css = document.createElement('style');
      css.textContent = `:host{all:initial;position:absolute;left:12px;bottom:56px;z-index:2147483647}
        button{font:600 13px/1 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.72);border:1px solid rgba(255,255,255,.35);
          border-radius:999px;padding:7px 12px;cursor:pointer}
        button:hover{background:rgba(0,0,0,.88)} button:focus-visible{outline:2px solid #fff;outline-offset:2px}`;
      label = document.createElement('button');
      label.addEventListener('click', e => {
        e.stopPropagation();
        const vv = st.video; if (!vv) return;
        if (st.weMuted) { st.weMuted = false; setMuted(vv, false); }
        else if (vv.muted === false) { setMuted(vv, true); st.weMuted = true; }
        render();
      });
      root.append(css, label);
    }
    label.textContent = st.weMuted ? '🔇 Ad break · muted' : '🔈 Ad break · sound on';
    label.title = st.weMuted ? 'Click to unmute this break' : 'Click to mute this break';
    const parent = v.parentElement;
    if (host.parentNode !== parent) {
      if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
      parent.append(host);
    }
  }

  GM_registerMenuCommand('Cricket Ad Mute: re-learn the channel logo', () => reset('learning'));
  GM_registerMenuCommand('Turn Cricket Ad Mute off for ' + HOST, () => {
    GM_setValue('disabledHosts', [...new Set([...disabledHosts(), HOST])]);
    reset('off'); clearInterval(timer);
  });

  const timer = setInterval(tick, TICK_MS);
})();
