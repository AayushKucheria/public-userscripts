const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../save-to-charaiveti.user.js'), 'utf8');
const ORIGIN = 'https://tasks.aayush.world';
const ID = /^[a-zA-Z0-9-]{8,100}$/;

// GM_* stand-ins. Violentmonkey itself (grants, @match/@exclude/@noframes, injection timing) is not
// exercised here; the script's own runtime guards for frames and the Charaiveti origin are.
const STUBS = `(() => {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: 'open' }); };  // let tests see in
  const store = () => (window.__gmStore ||= {});  // the fixture page defines it after this runs
  window.__gmMenu = {};
  window.GM_getValue = (k, d) => k in store() ? JSON.parse(JSON.stringify(store()[k])) : d;
  window.GM_setValue = (k, v) => { store()[k] = v; window.__gmSet(k, v); };
  window.GM_registerMenuCommand = (caption, fn) => { window.__gmMenu[caption] = fn; return caption; };
  window.GM_unregisterMenuCommand = id => { delete window.__gmMenu[id]; };
  window.GM_openInTab = (url, opts) => { window.__gmTab(url, opts); };
  window.GM_xmlhttpRequest = d => { window.__gmXhr({ method: d.method, url: d.url, headers: d.headers, data: d.data })
    .then(r => r.status === 0 ? d.onerror({}) : d.onload({ status: r.status, responseText: r.body })); };
})();`;

const page$ = ({ title = '  A Senior Engineer role — Acme  ', head = '', body = '' } = {}) => store => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<script>window.__gmStore=${JSON.stringify(store)}</script>${head}</head>
<body><h1>Senior Engineer</h1><p id="desc">Build calm tools for focused people. Apply by 30 November.</p>${body}
<div style="height:2000px"></div></body></html>`;

async function setup(page, { url = 'https://jobs.example.com/acme/123?ref=x', html = page$(), store = {}, csp, server } = {}) {
  const ctx = { store, requests: [], tabs: [], server: server || (() => ({ status: 201, json: { id: 'x', text: 'x' } })) };
  await page.exposeFunction('__gmSet', (k, v) => { ctx.store[k] = v; });
  await page.exposeFunction('__gmTab', (u, opts) => { ctx.tabs.push({ url: u, opts }); });
  await page.exposeFunction('__gmXhr', async d => {
    const req = { ...d, path: d.url.replace(ORIGIN, ''), body: JSON.parse(d.data) };
    ctx.requests.push(req);
    const r = await ctx.server(req, ctx.requests.length);
    return { status: r.status, body: r.json === undefined ? '' : JSON.stringify(r.json) };
  });
  await page.addInitScript(`${STUBS}\ndocument.addEventListener('DOMContentLoaded', () => setTimeout(() => {\n${script}\n}, 0));`);
  await page.route(/^https?:\/\/[^/]*\.(com|test|world)\//, r => r.fulfill({
    contentType: 'text/html', body: typeof html === 'function' ? html(ctx.store) : html, headers: csp ? { 'Content-Security-Policy': csp } : {},
  }));
  await page.goto(url);
  await expect(page.locator('charaiveti-save .dot')).toBeVisible();
  return ctx;
}

const dot = page => page.locator('charaiveti-save .dot');
const pill = (page, name) => page.locator('charaiveti-save .pill', { hasText: name });
const note = page => page.locator('charaiveti-save .note');
const box = page => page.locator('charaiveti-save').boundingBox();
const selectDesc = page => page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('desc')); getSelection().removeAllRanges(); getSelection().addRange(r); });
const menu = (page, caption) => page.evaluate(c => window.__gmMenu[c](), caption);
const menuCaptions = page => page.evaluate(() => Object.keys(window.__gmMenu));

test('idle: one faint 28px circle 12px from the top-right; hover reveals Inbox and Opportunities', async ({ page }) => {
  await setup(page);
  const b = await box(page);
  expect(b).toMatchObject({ width: 28, height: 28, y: 12 });
  expect(1440 - b.x - b.width).toBe(12);
  expect(Number(await dot(page).evaluate(e => getComputedStyle(e).opacity))).toBeCloseTo(0.55);
  expect(await page.locator('charaiveti-save').evaluate(e => getComputedStyle(e).zIndex)).toBe('2147483647');
  await expect(pill(page, 'Inbox')).toBeHidden();
  await dot(page).hover();
  await expect(pill(page, 'Inbox')).toBeVisible();
  await expect(pill(page, 'Opportunities')).toBeVisible();
  // Pills open toward the page (left of the circle) and stay on screen.
  const p = await pill(page, 'Opportunities').boundingBox();
  expect(p.x).toBeGreaterThan(0);
  expect(p.x + p.width).toBeLessThan(b.x);
  await expect(dot(page)).toHaveAttribute('aria-label', 'Save this page to Charaiveti Inbox');
});

test('clicking the circle saves the page and the selection (snapshotted before the click clears it) to Inbox', async ({ page }) => {
  const ctx = await setup(page);
  // Whether a click on the widget clears the page selection differs by browser; force the worst case.
  await page.evaluate(() => document.addEventListener('mousedown', () => getSelection().removeAllRanges(), true));
  await selectDesc(page);
  await dot(page).click();
  await expect(note(page)).toHaveText('Saved to Inbox');
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
  expect(ctx.requests).toHaveLength(1);
  const [r] = ctx.requests;
  expect(r).toMatchObject({ method: 'POST', url: `${ORIGIN}/api/capture`, headers: { 'Content-Type': 'application/json' } });
  expect(r.body).toEqual({ id: expect.stringMatching(ID), url: 'https://jobs.example.com/acme/123?ref=x', title: 'A Senior Engineer role — Acme', text: 'Build calm tools for focused people. Apply by 30 November.' });
  await page.waitForTimeout(1700);
  await expect(note(page)).toBeHidden();
  await expect(dot(page)).toHaveAttribute('aria-label', 'Save this page to Charaiveti Inbox');
  // A new save gets a new id.
  await dot(page).click();
  await expect(note(page)).toHaveText('Saved to Inbox');
  expect(ctx.requests[1].body.id).not.toBe(r.body.id);
  expect(ctx.requests[1].body.text).toBe('');
});

test('Opportunities pill: capture, then from-inbox with the same id', async ({ page }) => {
  let release;
  const gate = new Promise(r => { release = r; });
  const ctx = await setup(page, { server: async req => { if (req.path.endsWith('from-inbox')) { await gate; return { status: 200, json: [{ id: 'opp-1' }] }; } return { status: 201, json: {} }; } });
  await dot(page).hover();
  await pill(page, 'Opportunities').click();
  await expect(page.locator('charaiveti-save .spin')).toBeVisible();
  await expect(dot(page)).toHaveAttribute('aria-label', 'Saving to Charaiveti…');
  release();
  await expect(note(page)).toHaveText('Added to Opportunities');
  expect(ctx.requests.map(r => r.path)).toEqual(['/api/capture', '/api/opportunities/from-inbox']);
  expect(ctx.requests[1].body).toEqual({ ids: [ctx.requests[0].body.id] });
});

test('409 shows the server message on a coral dot; retry repeats both calls with the same id', async ({ page }) => {
  const ctx = await setup(page, { server: (req, n) => req.path.endsWith('from-inbox') && n === 2 ? { status: 409, json: { error: 'A selected capture has moved. Refresh Inbox and select again.' } } : { status: 200, json: [] } });
  await selectDesc(page);
  await dot(page).hover();
  await pill(page, 'Opportunities').click();
  await expect(page.locator('charaiveti-save .coral')).toBeVisible();
  await expect(dot(page)).toHaveAttribute('title', 'A selected capture has moved. Refresh Inbox and select again.');
  await expect(note(page)).toHaveText('A selected capture has moved. Refresh Inbox and select again. · Click to retry');
  await expect(pill(page, 'Inbox')).toBeHidden();
  await dot(page).click();
  await expect(note(page)).toHaveText('Added to Opportunities');
  expect(ctx.requests.map(r => r.path)).toEqual(['/api/capture', '/api/opportunities/from-inbox', '/api/capture', '/api/opportunities/from-inbox']);
  expect(ctx.requests[2].body).toEqual(ctx.requests[0].body);  // same id, url, title and selection
  expect(ctx.requests[3].body).toEqual(ctx.requests[1].body);
});

test('400 and network failure show their messages; retry reuses the id', async ({ page }) => {
  const ctx = await setup(page, { server: (_, n) => n === 1 ? { status: 400, json: { error: 'Only http and https links can be captured.' } } : n === 2 ? { status: 0 } : { status: 201, json: {} } });
  await dot(page).click();
  await expect(dot(page)).toHaveAttribute('title', 'Only http and https links can be captured.');
  await dot(page).click();
  await expect(dot(page)).toHaveAttribute('title', 'Couldn’t reach Charaiveti');
  await dot(page).click();
  await expect(note(page)).toHaveText('Saved to Inbox');
  expect(new Set(ctx.requests.map(r => r.body.id)).size).toBe(1);
  expect(ctx.requests).toHaveLength(3);
});

test('401 opens /capture with the same id in the fragment, so nothing is lost', async ({ page }) => {
  const ctx = await setup(page, { server: () => ({ status: 401, json: { error: 'Sign in required.' } }) });
  await selectDesc(page);
  await dot(page).click();
  await expect(note(page)).toHaveText('Sign in to finish saving');
  expect(ctx.tabs).toHaveLength(1);
  const u = new URL(ctx.tabs[0].url);
  expect(u.origin + u.pathname).toBe(`${ORIGIN}/capture`);
  expect(ctx.tabs[0].opts).toEqual({ active: true });
  expect(Object.fromEntries(new URLSearchParams(u.hash.slice(1)))).toEqual(ctx.requests[0].body);
  await page.waitForTimeout(4200);
  await expect(note(page)).toBeHidden();

  await dot(page).hover();
  await pill(page, 'Opportunities').click();
  await expect(note(page)).toHaveText('Saved to Inbox after sign-in. Move it to Opportunities there.');
  expect(ctx.requests.at(-1).path).toBe('/api/capture');  // never reaches from-inbox
  expect(ctx.tabs).toHaveLength(2);
  expect(new URLSearchParams(new URL(ctx.tabs[1].url).hash.slice(1)).get('id')).toBe(ctx.requests.at(-1).body.id);
});

test('drag moves the button without saving, persists per hostname, and clamps on resize', async ({ page }) => {
  const ctx = await setup(page);
  const b = await box(page);
  await page.mouse.move(b.x + 14, b.y + 14);
  await page.mouse.down();
  await page.mouse.move(b.x - 300, b.y + 200, { steps: 8 });
  await page.mouse.move(b.x - 386, b.y + 286, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect(ctx.requests).toHaveLength(0);
  await expect(note(page)).toBeHidden();
  expect(await box(page)).toMatchObject({ x: b.x - 400, y: b.y + 272 });
  expect(ctx.store.position).toEqual({ 'jobs.example.com': { right: 412, top: 284 } });

  // Same host after reload: restored. A plain click afterwards still saves.
  await page.reload();
  await expect(dot(page)).toBeVisible();
  expect(await box(page)).toMatchObject({ x: b.x - 400, y: b.y + 272 });
  await page.setViewportSize({ width: 300, height: 200 });
  await expect.poll(() => box(page)).toMatchObject({ x: 0, y: 172 });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect.poll(() => box(page)).toMatchObject({ x: b.x - 400, y: b.y + 272 });
  await dot(page).click();
  await expect(note(page)).toHaveText('Saved to Inbox');

  // Dragged to the left half, the pills (and messages) open to the right instead.
  await expect(note(page)).toBeHidden();
  await page.mouse.move((await box(page)).x + 14, (await box(page)).y + 14);
  await page.mouse.down();
  await page.mouse.move(40, 500, { steps: 10 });
  await page.mouse.up();
  await dot(page).hover();
  const d = await box(page), p = await pill(page, 'Inbox').boundingBox();
  expect(p.x).toBeGreaterThan(d.x + d.width);
  await dot(page).click();
  await expect(note(page)).toHaveText('Saved to Inbox');
  expect((await note(page).boundingBox()).height).toBeLessThan(28);  // one line, not wrapped

  await menu(page, 'Reset button position');
  expect(await box(page)).toMatchObject({ x: b.x, y: 12 });
  expect(ctx.store.position).toEqual({});
});

test('position and hiding are per hostname', async ({ page }) => {
  const store = { position: { 'jobs.example.com': { right: 500, top: 500 } }, hidden: { 'jobs.example.com': true } };
  await setup(page, { url: 'https://other.example.com/', store });
  expect(await box(page)).toMatchObject({ x: 1400, y: 12 });
  store.hidden = {};
  await page.goto('https://jobs.example.com/');
  await expect(dot(page)).toBeVisible();
  expect(await box(page)).toMatchObject({ x: 1440 - 500 - 28, y: 500 });
});

test('menu: hide/show on this site; save commands still work while hidden', async ({ page }) => {
  const ctx = await setup(page);
  expect(await menuCaptions(page)).toEqual(['Hide button on this site', 'Reset button position', 'Save this page to Inbox', 'Save this page to Opportunities']);
  await menu(page, 'Hide button on this site');
  await expect(page.locator('charaiveti-save')).toBeHidden();
  expect(ctx.store.hidden).toEqual({ 'jobs.example.com': true });
  expect(await menuCaptions(page)).toEqual(['Show button on this site', 'Reset button position', 'Save this page to Inbox', 'Save this page to Opportunities']);

  await page.reload();
  await page.waitForFunction(() => window.__gmMenu['Show button on this site']);
  await expect(page.locator('charaiveti-save')).toBeHidden();
  await selectDesc(page);
  await menu(page, 'Save this page to Opportunities');
  await expect(note(page)).toHaveText('Added to Opportunities');  // feedback shows briefly, then hides again
  expect(ctx.requests.map(r => r.path)).toEqual(['/api/capture', '/api/opportunities/from-inbox']);
  expect(ctx.requests[0].body.text).toBe('Build calm tools for focused people. Apply by 30 November.');
  await expect(page.locator('charaiveti-save')).toBeHidden({ timeout: 3000 });

  await menu(page, 'Show button on this site');
  await expect(dot(page)).toBeVisible();
  expect(ctx.store.hidden).toEqual({});
});

test('keyboard: Tab reveals the pills with a visible focus ring; Enter saves', async ({ page }) => {
  const ctx = await setup(page);
  await page.keyboard.press('Tab');
  await expect(dot(page)).toBeFocused();
  await expect(pill(page, 'Inbox')).toBeVisible();
  expect(await dot(page).evaluate(e => getComputedStyle(e).outlineStyle)).toBe('solid');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(pill(page, 'Opportunities')).toBeFocused();
  await expect(pill(page, 'Opportunities')).toHaveAttribute('aria-label', 'Add this page to Charaiveti Opportunities');
  await page.keyboard.press('Enter');
  await expect(note(page)).toHaveText('Added to Opportunities');
  await expect(page.locator('charaiveti-save [role=status]')).toHaveText('Added to Opportunities');
  expect(ctx.requests).toHaveLength(2);
});

test('hidden in fullscreen', async ({ page }) => {
  await setup(page, { html: page$({ body: '<button id="fs" onclick="document.documentElement.requestFullscreen()">fs</button>' }) });
  await page.click('#fs');
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(page.locator('charaiveti-save')).toBeHidden();
  await page.evaluate(() => document.exitFullscreen());
  await expect(dot(page)).toBeVisible();
});

test('not injected in iframes or on Charaiveti itself', async ({ page }) => {
  await setup(page, { html: page$({ body: '<iframe src="https://embed.example.com/frame"></iframe>' }) });
  const frame = page.frame({ url: /embed\.example\.com/ });
  await frame.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(300);
  expect(await frame.locator('charaiveti-save').count()).toBe(0);
  expect(await page.locator('charaiveti-save').count()).toBe(1);

  const own = await page.context().newPage();
  await own.addInitScript(`${STUBS}\ndocument.addEventListener('DOMContentLoaded', () => {\n${script}\n});`);
  await own.route(`${ORIGIN}/**`, r => r.fulfill({ contentType: 'text/html', body: '<title>Charaiveti</title><p>app</p>' }));
  await own.goto(`${ORIGIN}/inbox`);
  await own.waitForTimeout(300);
  expect(await own.locator('charaiveti-save').count()).toBe(0);
});

test('comes back when the page re-renders the whole document (as Greenhouse does after a hydration error)', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => { const { head, body } = document; document.documentElement.replaceChildren(head, body); });
  await expect(dot(page)).toBeVisible();
  await page.evaluate(() => { const html = document.createElement('html'); html.append(document.createElement('body')); document.documentElement.replaceWith(html); });
  await expect(dot(page)).toBeVisible();
  expect(await page.locator('charaiveti-save').count()).toBe(1);
});

test('plain-http pages (no crypto.randomUUID) still get a valid id', async ({ page }) => {
  const ctx = await setup(page, { url: 'http://intranet.example.com/post' });
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
  await dot(page).click();
  await expect(note(page)).toHaveText('Saved to Inbox');
  expect(ctx.requests[0].body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

const HOSTILE = `<style>
  * { all: unset !important; font-size: 40px !important; }
  html, body { display: block !important; background: #0d1117 !important; color: #e6edf3 !important; }
  div, span, button { display: none !important; opacity: 0 !important; }
  button { background: red !important; border: 9px solid yellow !important; }
  svg { width: 300px !important; height: 300px !important; fill: red !important; }
  [class] { color: red !important; }
  *, *::before { z-index: 99999999 !important; }
</style>`;

test('page CSS cannot restyle it (hostile, dark page) and it works under a strict CSP', async ({ page }, info) => {
  await setup(page, { html: page$({ head: HOSTILE }), csp: "default-src 'none'; style-src 'self'; script-src 'self'" });
  expect(await box(page)).toMatchObject({ width: 28, height: 28, y: 12 });
  const style = await dot(page).evaluate(e => { const s = getComputedStyle(e); return { bg: s.backgroundColor, radius: s.borderRadius, w: s.width, svg: getComputedStyle(e.querySelector('svg')).width }; });
  expect(style).toEqual({ bg: 'rgb(250, 246, 239)', radius: '50%', w: '28px', svg: '15px' });
  await dot(page).hover();
  await expect(pill(page, 'Opportunities')).toBeVisible();
  expect(await pill(page, 'Opportunities').evaluate(e => getComputedStyle(e).fontSize)).toBe('12px');
  await page.screenshot({ path: info.outputPath('hostile-dark-hover.png'), clip: { x: 1040, y: 0, width: 400, height: 60 } });
  await pill(page, 'Opportunities').click();
  await expect(note(page)).toHaveText('Added to Opportunities');
  await page.screenshot({ path: info.outputPath('hostile-dark-done.png'), clip: { x: 1040, y: 0, width: 400, height: 60 } });
});

test('reduced motion turns transitions off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page);
  expect(await page.locator('charaiveti-save .row').evaluate(e => getComputedStyle(e).transitionDuration)).toMatch(/^0s/);
});
