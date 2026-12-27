// ==UserScript==
// @name         Hacker News Landscape
// @namespace    aayush.world
// @version      0.2.1
// @description  Walk the HN front page as a landscape. A trail leads from the long tail at the edge up to the #1 summit. Big stories are mountains, small ones cabins, flame wars swamps. Every place you visit goes in your journal.
// @match        https://news.ycombinator.com/
// @match        https://news.ycombinator.com/news*
// @match        https://news.ycombinator.com/front*
// @match        https://news.ycombinator.com/best*
// @match        https://news.ycombinator.com/newest*
// @match        https://news.ycombinator.com/ask*
// @match        https://news.ycombinator.com/show*
// @require      https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/hacker-news-landscape.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/hacker-news-landscape.user.js
// ==/UserScript==

/* global THREE */
(function () {
  'use strict';

  // ─── read the front page ─────────────────────────────────────────────
  const posts = [...document.querySelectorAll('tr.athing')].map((tr, i) => {
    const a = tr.querySelector('.titleline > a');
    const site = tr.querySelector('.sitestr');
    const sub = tr.nextElementSibling && tr.nextElementSibling.querySelector('.subtext');
    const pts = sub ? parseInt((sub.querySelector('.score') || {}).textContent) || 0 : 0;
    const cm = sub ? [...sub.querySelectorAll('a')].find((l) => /comment|discuss/.test(l.textContent)) : null;
    const comments = cm ? parseInt(cm.textContent) || 0 : 0;
    const age = sub && sub.querySelector('.age') ? sub.querySelector('.age').textContent : '';
    const kind = comments >= 40 && comments > pts * 0.9 ? 'swamp' : pts < 40 ? 'cabin' : 'mountain';
    return { rank: i + 1, id: tr.id, title: a ? a.textContent : '?', url: a ? a.href : '#',
             site: site ? site.textContent : 'news.ycombinator.com', age,
             hn: 'https://news.ycombinator.com/item?id=' + tr.id, pts, comments, kind, visited: false };
  });
  if (!posts.length) return;

  // Golden-angle spiral: #1 in the centre, the long tail at the edges.
  posts.forEach((p, i) => {
    const r = 22 + 30 * Math.sqrt(i);
    const a = i * 2.39996 + 0.5;
    p.x = Math.cos(a) * r;
    p.z = Math.sin(a) * r;
    if (p.kind === 'mountain') { p.h = 8 + 8 * Math.log2(p.pts / 40 + 1); p.sigma = 9 + p.h * 0.3; }
    else if (p.kind === 'swamp') { p.h = -6; p.sigma = 12 + Math.min(14, p.comments / 40); }
    else { p.h = 0; p.sigma = 0; }
  });

  function heightAt(x, z) {
    let y = 2 + Math.sin(x * 0.03) * Math.cos(z * 0.025) * 1.4 + Math.sin(x * 0.11 + z * 0.07) * 0.4;
    for (const p of posts) {
      if (!p.sigma) continue;
      const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
      y += p.h * Math.exp(-d2 / (2 * p.sigma * p.sigma));
    }
    return y;
  }

  // The trail: from the last-ranked story at the edge, inward through every signpost, to #1.
  const order = [...posts].reverse();
  const edge = 30 * Math.sqrt(posts.length) + 60;
  const start = { x: 0, z: edge };
  let prev = start;
  for (const p of order) {
    const dx = prev.x - p.x, dz = prev.z - p.z, d = Math.hypot(dx, dz) || 1;
    const off = p.kind === 'cabin' ? 6 : p.sigma * 1.05 + 3;   // signpost at the foot, facing the way you came
    p.sx = p.x + (dx / d) * off;
    p.sz = p.z + (dz / d) * off;
    prev = { x: p.sx, z: p.sz };
  }
  const trail = [start, ...order.map((p) => ({ x: p.sx, z: p.sz }))];
  const top = posts[0];
  trail.push({ x: top.x, z: top.z });

  function distToTrail(x, z) {
    let best = Infinity;
    for (let i = 0; i < trail.length - 1; i++) {
      const a = trail[i], b = trail[i + 1];
      const vx = b.x - a.x, vz = b.z - a.z, l2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2));
      best = Math.min(best, Math.hypot(x - a.x - vx * t, z - a.z - vz * t));
    }
    return best;
  }

  // ─── the button ──────────────────────────────────────────────────────
  const btn = document.createElement('a');
  btn.textContent = ' | 🏔 walk the front page';
  btn.href = '#';
  btn.addEventListener('click', (e) => { e.preventDefault(); open(); });
  const nav = document.querySelector('.pagetop');
  if (nav) nav.appendChild(btn);

  let overlay = null, running = false, started = false;

  function open() {
    if (!overlay) build();
    overlay.style.display = 'block';
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  }
  function close() { running = false; overlay.style.display = 'none'; }

  // ─── the world ───────────────────────────────────────────────────────
  let renderer, scene, camera, ui = {}, clock = 0, last = 0;
  const signs = [], beacons = [], bubbles = [], keys = {};
  const player = { x: start.x, z: start.z, yaw: 0, pitch: -0.05, y: 10, fly: false };
  const fogDry = new THREE.Color(0xd6e4f0), fogSwamp = new THREE.Color(0x6f7a4a);
  let near = null, target = null, toastTimer = null;

  function build() {
    overlay = el('div', { position: 'fixed', inset: '0', zIndex: 99999, background: '#d6e4f0',
                          font: '14px/1.45 Verdana, Geneva, sans-serif', color: '#222' });
    document.body.appendChild(overlay);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight);
    overlay.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = fogDry.clone();
    scene.fog = new THREE.Fog(fogDry.clone(), 90, 560);
    camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 2000);
    scene.add(new THREE.HemisphereLight(0xe4eeff, 0x5a4a32, 0.85));
    const sun = new THREE.DirectionalLight(0xffe9c4, 0.95);
    sun.position.set(-200, 260, 120);
    scene.add(sun);

    buildTerrain();
    for (const p of posts) {
      if (p.kind === 'cabin') addCabin(p);
      if (p.kind === 'swamp') addSwamp(p);
      addSign(p);
      addBeacon(p);
    }
    addTrees();
    buildUI();
    bindInput();
  }

  function buildTerrain() {
    const size = 1000, seg = 240;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, colors = [], c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = heightAt(x, z);
      pos.setY(i, y);
      if (y < -0.5) c.set(0x4b4a2c);
      else if (y < 6) c.set(0x86a85c);
      else if (y < 18) c.set(0x527d40);
      else if (y < 32) c.set(0x8a7d6b);
      else c.set(0xf4f6f8);
      if (y > -0.5 && distToTrail(x, z) < 2.2) c.set(0xc9a66b);       // the dirt trail
      c.offsetHSL(0, 0, Math.sin(x * 1.3) * Math.cos(z * 1.7) * 0.03);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));

    const water = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshLambertMaterial({ color: 0x3d4a26, transparent: true, opacity: 0.85 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -1.2;
    scene.add(water);
  }

  function addCabin(p) {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 4), new THREE.MeshLambertMaterial({ color: 0x8b5a2b }));
    wall.position.y = 1.5;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.4, 4), new THREE.MeshLambertMaterial({ color: 0x9e2b25 }));
    roof.position.y = 4.2; roof.rotation.y = Math.PI / 4;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    win.position.set(0, 1.8, 2.01);
    g.add(wall, roof, win);
    g.position.set(p.x, heightAt(p.x, p.z) - 0.2, p.z);
    g.lookAt(p.sx, g.position.y, p.sz);
    scene.add(g);
  }

  function addSwamp(p) {
    const trunk = new THREE.MeshLambertMaterial({ color: 0x2b2418 });
    for (let i = 0; i < 7; i++) {
      const a = i * 1.7 + (p.rank % 5), r = p.sigma * (0.35 + (i % 3) * 0.25);
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.35, 7, 5), trunk);
      t.position.set(x, heightAt(x, z) + 3, z);
      t.rotation.z = (i % 2 ? 1 : -1) * 0.25;
      scene.add(t);
    }
    const mat = new THREE.MeshLambertMaterial({ color: 0x9fb06a, transparent: true, opacity: 0.8 });
    for (let i = 0; i < Math.min(30, p.comments / 25); i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.4 + Math.random() * 0.5, 8, 6), mat);
      b.userData = { x: p.x + (Math.random() - 0.5) * p.sigma, z: p.z + (Math.random() - 0.5) * p.sigma,
                     phase: Math.random() * 3, speed: 0.6 + Math.random() };
      scene.add(b);
      bubbles.push(b);
    }
  }

  function addTrees() {
    const leaf = new THREE.MeshLambertMaterial({ color: 0x3e6b34 });
    for (let i = 0; i < 320; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 460;
      const z = (Math.sin(i * 78.233) * 12345.6789 % 1) * 460;
      const y = heightAt(x, z);
      if (y < 1 || y > 16 || distToTrail(x, z) < 5) continue;
      const t = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5, 6), leaf);
      t.position.set(x, y + 2.3, z);
      scene.add(t);
    }
  }

  // A wooden signpost at eye level, at the foot of each place, facing the trail.
  function signTexture(p, visited) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = visited ? '#d9b65a' : '#a8743f';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 18; y < 512; y += 36) g.fillRect(0, y, 1024, 3);           // wood grain
    g.strokeStyle = '#5a3a1c'; g.lineWidth = 16; g.strokeRect(8, 8, 1008, 496);
    g.fillStyle = '#2a1a0c';
    g.font = 'bold 54px Verdana, sans-serif';
    const icon = p.kind === 'swamp' ? '🟫' : p.kind === 'cabin' ? '🏠' : '⛰';
    g.fillText(`${icon}  #${p.rank}${visited ? '   ✓ visited' : ''}`, 44, 90);
    g.font = 'bold 60px Georgia, serif';
    let line = '', y = 180, n = 0;
    for (const w of p.title.split(' ')) {
      if (g.measureText(line + w).width > 930) {
        if (n === 2) { line = line.trim() + '…'; break; }
        g.fillText(line, 44, y); line = ''; y += 72; n++;
      }
      line += w + ' ';
    }
    g.fillText(line, 44, y);
    g.font = '42px Verdana, sans-serif';
    g.fillText(`▲ ${p.pts}   💬 ${p.comments}   ·   ${p.site}`, 44, 470);
    return new THREE.CanvasTexture(cv);
  }

  function addSign(p) {
    const gy = Math.max(heightAt(p.sx, p.sz), -1.2);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4, 6),
                                new THREE.MeshLambertMaterial({ color: 0x5a3a1c }));
    post.position.set(p.sx, gy + 1.5, p.sz);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5),
                                 new THREE.MeshBasicMaterial({ map: signTexture(p, false), side: THREE.DoubleSide }));
    board.position.set(p.sx, gy + 4.6, p.sz);
    const i = posts.indexOf(p), nxt = order[order.indexOf(p) - 1] || null;
    // Face the board back down the trail, toward whoever is walking up.
    const back = order[order.indexOf(p) + 1];
    const from = back ? { x: back.sx, z: back.sz } : start;
    board.lookAt(from.x, gy + 4.6, from.z);
    board.userData.post = p;
    scene.add(post, board);
    signs.push(board);
    p.board = board;
    void i; void nxt;
  }

  // Columns of light over places you haven't visited yet, so you can see where to go from anywhere.
  function addBeacon(p) {
    const baseY = p.kind === 'mountain' ? heightAt(p.x, p.z) : Math.max(heightAt(p.x, p.z), -1.2);
    const color = p.kind === 'swamp' ? 0x9fb06a : p.kind === 'cabin' ? 0xffc46b : 0xff6600;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 140, 8, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, fog: false }));
    m.position.set(p.x, baseY + 70, p.z);
    scene.add(m);
    p.beacon = m;
    beacons.push(m);
  }

  // ─── UI ──────────────────────────────────────────────────────────────
  function el(tag, style, text) {
    const e = document.createElement(tag);
    if (style) Object.assign(e.style, style);
    if (text != null) e.textContent = text;
    return e;
  }
  const glass = { background: 'rgba(250,248,240,0.9)', borderRadius: '14px', boxShadow: '0 6px 24px rgba(0,0,0,0.18)' };

  function buildUI() {
    // Compass: where the trail goes next.
    ui.compass = el('div', { ...glass, position: 'absolute', top: '16px', left: '50%', transform: 'translateX(-50%)',
      padding: '8px 16px', display: 'flex', gap: '12px', alignItems: 'center', maxWidth: '70vw' });
    ui.arrow = el('div', { fontSize: '26px', color: '#ff6600', transition: 'transform 0.15s' }, '⬆');
    ui.next = el('div', { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
    ui.compass.append(ui.arrow, ui.next);

    // Progress
    ui.progress = el('div', { ...glass, position: 'absolute', top: '16px', left: '16px', padding: '10px 14px', width: '220px' });

    // The card for the place you're standing at.
    ui.card = el('div', { ...glass, position: 'absolute', left: '50%', bottom: '24px', transform: 'translateX(-50%)',
      padding: '16px 20px', width: 'min(620px, 80vw)', display: 'none' });

    // Minimap
    ui.map = el('canvas', { ...glass, position: 'absolute', right: '16px', bottom: '16px', width: '200px', height: '200px' });
    ui.map.width = 400; ui.map.height = 400;

    // Journal of places visited — your walk becomes a reading list.
    ui.journal = el('div', { ...glass, position: 'absolute', right: '16px', top: '16px', padding: '10px 14px',
      width: '260px', maxHeight: '40vh', overflowY: 'auto', fontSize: '12px' });

    ui.toast = el('div', { position: 'absolute', top: '30%', left: '50%', transform: 'translateX(-50%)',
      font: 'bold 30px Georgia, serif', color: '#fff', textShadow: '0 2px 12px rgba(0,0,0,0.6)',
      opacity: '0', transition: 'opacity 0.6s', pointerEvents: 'none', textAlign: 'center' });

    // Welcome
    ui.intro = el('div', { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(30,25,15,0.45)' });
    const box = el('div', { ...glass, padding: '28px 32px', width: 'min(520px, 86vw)' });
    box.append(
      el('div', { font: 'bold 28px Georgia, serif', marginBottom: '8px' }, 'The Front Page, as land'),
      el('div', { marginBottom: '14px', opacity: '0.8' },
        `Today's ${posts.length} stories have become a valley. The quiet ones are cabins at the edge. ` +
        `The big ones rise into mountains toward the centre, and #1 is the highest summit. ` +
        `Where the arguments got out of hand, the ground turned to swamp.`),
      el('div', { marginBottom: '6px' }, '🟠 Follow the dirt trail and the compass. Each signpost is a story.'),
      el('div', { marginBottom: '6px' }, '📖 Walk up to a sign to read it. It goes in your journal.'),
      el('div', { marginBottom: '18px' }, '⛰ Climb the mountains. Wade into the swamps if you dare.'),
      el('div', { fontSize: '12px', opacity: '0.7', marginBottom: '18px' },
        'W/↑ walk · A/D step · ←/→ or drag to turn · Shift run · Space hop to next sign · F fly · Enter read discussion · O open link · Esc leave'),
    );
    const go = el('button', { all: 'unset', cursor: 'pointer', padding: '10px 20px', borderRadius: '10px',
      background: '#ff6600', color: '#fff', fontWeight: 'bold' }, 'Start walking →');
    go.addEventListener('click', () => { ui.intro.remove(); started = true; });
    box.append(go);
    ui.intro.append(box);

    overlay.append(ui.compass, ui.progress, ui.journal, ui.card, ui.map, ui.toast, ui.intro);
    renderProgress();
  }

  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast.style.opacity = '0'; }, 2600);
  }

  function renderProgress() {
    const v = posts.filter((p) => p.visited).length;
    const summits = posts.filter((p) => p.summited).length;
    const mountains = posts.filter((p) => p.kind === 'mountain').length;
    ui.progress.replaceChildren(
      el('div', { fontWeight: 'bold' }, `📖 ${v} / ${posts.length} stories read`),
      el('div', { height: '6px', background: 'rgba(0,0,0,0.1)', borderRadius: '3px', margin: '6px 0' }),
      el('div', { fontSize: '12px', opacity: '0.75' }, `⛰ ${summits} / ${mountains} summits climbed`));
    const bar = el('div', { height: '100%', width: `${(v / posts.length) * 100}%`, background: '#ff6600', borderRadius: '3px' });
    ui.progress.children[1].append(bar);

    ui.journal.replaceChildren(el('div', { fontWeight: 'bold', marginBottom: '6px' }, '🗒 Your walk'));
    const seen = posts.filter((p) => p.visited).sort((a, b) => a.visitedAt - b.visitedAt);
    if (!seen.length) ui.journal.append(el('div', { opacity: '0.6' }, 'Stories you pass will be listed here, to read later.'));
    for (const p of seen) {
      const row = el('div', { margin: '6px 0' });
      const a = el('a', { color: '#222' }, `#${p.rank} ${p.title}`); a.href = p.url; a.target = '_blank';
      const c = el('a', { color: '#ff6600', marginLeft: '6px' }, `💬${p.comments}`); c.href = p.hn; c.target = '_blank';
      row.append(a, c);
      ui.journal.append(row);
    }
  }

  function renderCard(p) {
    const verdict = p.kind === 'swamp'
      ? `You're up to your knees in a flame war: ${p.comments} comments on ${p.pts} points.`
      : p.kind === 'cabin' ? 'A quiet little place. Few people have stopped by.'
      : `Mount #${p.rank}: ${p.pts} people pushed this one up. ${p.summited ? 'You have stood on top.' : 'The summit is up the slope.'}`;
    ui.card.replaceChildren(
      el('div', { fontSize: '12px', opacity: '0.6' }, `#${p.rank} · ${p.site} · ${p.age}`),
      el('div', { font: 'bold 20px Georgia, serif', margin: '4px 0 6px' }, p.title),
      el('div', { fontSize: '13px', opacity: '0.8', marginBottom: '10px' }, verdict),
      el('div', { fontSize: '13px' }, '⏎ Enter: read the discussion   ·   O: open the link   ·   Space: on to the next sign'));
    ui.card.style.display = 'block';
  }

  function drawMap() {
    const g = ui.map.getContext('2d'), W = 400, R = edge + 40, s = W / (2 * R);
    const X = (x) => W / 2 + x * s, Z = (z) => W / 2 + z * s;
    g.clearRect(0, 0, W, W);
    g.strokeStyle = '#c9a66b'; g.lineWidth = 4; g.beginPath();
    trail.forEach((t, i) => (i ? g.lineTo(X(t.x), Z(t.z)) : g.moveTo(X(t.x), Z(t.z))));
    g.stroke();
    for (const p of posts) {
      g.fillStyle = p.kind === 'swamp' ? '#6b7a3a' : p.kind === 'cabin' ? '#a8743f' : '#ff6600';
      g.globalAlpha = p.visited ? 0.35 : 1;
      const r = p.kind === 'mountain' ? 6 + p.h / 6 : p.kind === 'swamp' ? 9 : 5;
      g.beginPath(); g.arc(X(p.x), Z(p.z), r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    if (target) { g.strokeStyle = '#ff6600'; g.lineWidth = 3; g.beginPath(); g.arc(X(target.x), Z(target.z), 16, 0, 7); g.stroke(); }
    g.save();
    g.translate(X(player.x), Z(player.z));
    g.rotate(-player.yaw);
    g.fillStyle = '#1a1a1a';
    g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(-9, 10); g.closePath(); g.fill();
    g.restore();
  }

  // ─── input ───────────────────────────────────────────────────────────
  function bindInput() {
    addEventListener('keydown', (e) => {
      if (!running) return;
      const k = e.key.toLowerCase();
      keys[k] = true;
      if (k === 'escape') close();
      if (k === 'f') player.fly = !player.fly;
      if (k === 'enter' && near) window.open(near.hn, '_blank');
      if (k === 'o' && near) window.open(near.url, '_blank');
      if (k === ' ' && target) hopTo(target);
      if (started || k === 'escape') { e.preventDefault(); e.stopPropagation(); }
      if (!started && (k === 'enter' || k === ' ')) { ui.intro.remove(); started = true; }
    }, true);
    addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; }, true);

    let drag = null;
    renderer.domElement.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; });
    addEventListener('mouseup', (e) => { if (drag && drag.moved < 4 && running) clickPick(e); drag = null; });
    addEventListener('mousemove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      player.yaw -= dx * 0.004;
      player.pitch = Math.max(-1.2, Math.min(1.0, player.pitch - dy * 0.003));
      drag.x = e.clientX; drag.y = e.clientY;
    });
    addEventListener('resize', () => {
      renderer.setSize(innerWidth, innerHeight);
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    });
  }

  const ray = new THREE.Raycaster();
  function clickPick(e) {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
    const hit = ray.intersectObjects(signs)[0];
    if (hit) window.open(hit.object.userData.post.hn, '_blank');
  }

  // Glide to a few steps in front of a sign, facing it.
  let hop = null;
  function hopTo(p) {
    const back = order[order.indexOf(p) + 1];
    const from = back ? { x: back.sx, z: back.sz } : start;
    const dx = from.x - p.sx, dz = from.z - p.sz, d = Math.hypot(dx, dz) || 1;
    const tx = p.sx + (dx / d) * 9, tz = p.sz + (dz / d) * 9;
    hop = { fx: player.x, fz: player.z, tx, tz, t: 0, yaw: Math.atan2(-(p.sx - tx), -(p.sz - tz)) };
  }

  // ─── loop ────────────────────────────────────────────────────────────
  function visit(p) {
    if (p.visited) return;
    p.visited = true;
    p.visitedAt = Date.now();
    p.board.material.map = signTexture(p, true);
    p.board.material.needsUpdate = true;
    p.beacon.visible = false;
    renderProgress();
    if (posts.every((q) => q.visited)) toast('You have walked the whole front page. 🌄');
  }

  function loop(t) {
    if (!running) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t; clock += dt;

    if (hop) {
      hop.t = Math.min(1, hop.t + dt / 1.2);
      const e = hop.t < 0.5 ? 2 * hop.t * hop.t : 1 - (-2 * hop.t + 2) ** 2 / 2;
      player.x = hop.fx + (hop.tx - hop.fx) * e;
      player.z = hop.fz + (hop.tz - hop.fz) * e;
      let dy = hop.yaw - player.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      player.yaw += dy * Math.min(1, dt * 6);
      player.pitch += (-0.05 - player.pitch) * Math.min(1, dt * 4);
      if (hop.t >= 1) hop = null;
    } else if (started) {
      const speed = (keys.shift ? 70 : 22) * dt;
      const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
      const side = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
      if (keys.arrowleft) player.yaw += 1.8 * dt;
      if (keys.arrowright) player.yaw -= 1.8 * dt;
      player.x += (-Math.sin(player.yaw) * fwd + Math.cos(player.yaw) * side) * speed;
      player.z += (-Math.cos(player.yaw) * fwd - Math.sin(player.yaw) * side) * speed;
    }
    const groundRaw = heightAt(player.x, player.z);
    const ground = Math.max(groundRaw, -1.2) + 3;
    const wantY = player.fly ? ground + 80 : ground;
    player.y += (wantY - player.y) * Math.min(1, dt * (player.fly ? 2 : 8));
    camera.position.set(player.x, player.y, player.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(player.pitch, player.yaw, 0);

    // Swamps: the air goes thick and green.
    const inSwamp = groundRaw < -1.2 && !player.fly;
    scene.fog.color.lerp(inSwamp ? fogSwamp : fogDry, dt * 2);
    scene.background.copy(scene.fog.color);
    scene.fog.far += ((inSwamp ? 120 : 560) - scene.fog.far) * dt * 2;
    scene.fog.near += ((inSwamp ? 5 : 90) - scene.fog.near) * dt * 2;

    for (const b of bubbles) {
      const u = b.userData, k = ((clock * u.speed + u.phase) % 3) / 3;
      b.position.set(u.x, -1.4 + k * 2.2, u.z);
      b.scale.setScalar(k < 0.85 ? 1 : (1 - k) * 6);
    }
    target = order.find((p) => !p.visited) || null;
    for (const p of posts) {
      if (!p.beacon.visible) continue;
      p.beacon.material.opacity = p === target ? 0.3 + Math.sin(clock * 3) * 0.12 : 0.12;
    }

    // Where am I?
    near = null;
    let best = Infinity;
    for (const p of posts) {
      const ds = Math.hypot(player.x - p.sx, player.z - p.sz);
      const dc = Math.hypot(player.x - p.x, player.z - p.z);
      const d = Math.min(ds, dc - (p.sigma || 4));
      if (d < 14 && d < best) { best = d; near = p; }
      if (ds < 12) visit(p);
      if (p.kind === 'mountain' && !p.summited && !player.fly && dc < 5) {
        p.summited = true;
        p.visited || visit(p);
        toast(`⛰ Summit of #${p.rank}\n${p.pts} points beneath your feet`);
        renderProgress();
      }
      if (p.kind === 'swamp' && !p.waded && dc < p.sigma * 0.6 && !player.fly) {
        p.waded = true;
        toast(`🟫 Into the flame war\n${p.comments} comments deep`);
      }
    }
    if (near) renderCard(near); else ui.card.style.display = 'none';

    if (target) {
      const ang = Math.atan2(target.sx - player.x, target.sz - player.z);
      const rel = Math.PI - ang + player.yaw;
      ui.arrow.style.transform = `rotate(${-rel}rad)`;
      const dist = Math.round(Math.hypot(target.sx - player.x, target.sz - player.z));
      ui.next.textContent = `Next: #${target.rank} “${target.title}” · ${dist}m  (Space to hop there)`;
    } else ui.next.textContent = 'Every story visited. Climb to the #1 summit at the centre.';

    drawMap();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
})();
