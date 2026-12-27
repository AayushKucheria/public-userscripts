const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../cricket-ad-mute.user.js'), 'utf8');
const fixture = path.join(__dirname, 'fixtures/broadcast.webm');
const hasFixture = fs.existsSync(fixture);
const VIDEO = hasFixture ? fs.readFileSync(fixture) : null;

test.skip(!hasFixture, 'Requires a local copy of fixtures/broadcast.webm');

// Fixture: 320x180 frames recorded from a live cricbuzz restream on freehit.st (2026-11-18), 10 fps,
// played with a 100ms sample tick so one video frame = one detector sample (10x real time).
// See fixtures/build-fixture.sh for how it is built. Segment start times in video seconds:
const SEG = { sky: 7.0, ad1: 8.2, play2: 10.2, ad2: 11.4, play3: 12.4, end: 13.4 };

// GM_* stand-ins; the store survives reloads via sessionStorage. Violentmonkey itself
// (grants, @match, frames, injection timing) is not exercised here.
const STUBS = `(() => {
  const load = () => JSON.parse(sessionStorage.getItem('__gm') || '{}');
  window.GM_getValue = (k, d) => k in load() ? load()[k] : d;
  window.GM_setValue = (k, v) => { const s = load(); s[k] = v; sessionStorage.setItem('__gm', JSON.stringify(s)); };
  window.__gmMenu = {};
  window.GM_registerMenuCommand = (c, fn) => { window.__gmMenu[c] = fn; return c; };
})();`;

const page$ = ({ src = '/broadcast.webm', width = 960, muted = false } = {}) => `<!doctype html><html><body style="margin:0;background:#111">
<div id="player" style="width:${width}px"><video id="v" src="${src}" style="width:${width}px;display:block" ${muted ? 'muted' : ''} playsinline></video></div>
<script>
  window.__events = [];
  v.addEventListener('volumechange', () => __events.push({ muted: v.muted, t: +v.currentTime.toFixed(2) }));
</script></body></html>`;

async function setup(page, { html = page$(), videoHost = 'https://stream.test', url = 'https://stream.test/live' } = {}) {
  await page.route('https://*.test/**', route => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('.webm')) return route.fulfill({ contentType: 'video/webm', body: VIDEO });
    return route.fulfill({ contentType: 'text/html', body: html });
  });
  await page.addInitScript(`window.__cricketAdMuteTest = { tickMs: 100 };\n${STUBS}\naddEventListener('DOMContentLoaded', () => {\n${script}\n});`);
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('v').readyState >= 2);
}

async function play(page, { muted } = {}) {
  await page.locator('#v').click();  // user activation for unmuted autoplay
  await page.evaluate(async m => {
    const v = document.getElementById('v');
    if (m !== undefined) v.muted = m;
    await v.play();
    await new Promise(r => setTimeout(r, 0));  // let the volumechange from our own setup land first
    window.__events.length = 0;
  }, muted);
}

const t = page => page.evaluate(() => document.getElementById('v').currentTime);
const events = page => page.evaluate(() => window.__events);
const state = page => page.evaluate(() => ({ phase: window.__cricketAdMute.phase, inAd: window.__cricketAdMute.inAd }));
const untilTime = (page, s) => page.waitForFunction(x => document.getElementById('v').currentTime >= x || document.getElementById('v').ended, s, { timeout: 20000 });
const badge = page => page.locator('cricket-ad-mute button');

test('learns the channel logo, mutes each ad break and unmutes when the logo returns', async ({ page }) => {
  await setup(page);
  await play(page);
  await untilTime(page, SEG.sky - 0.3);
  expect(await state(page)).toEqual({ phase: 'watching', inAd: false });
  await page.waitForFunction(() => document.getElementById('v').ended, null, { timeout: 20000 });
  const ev = await events(page);
  // Exactly two breaks: no false mutes on the white sponsor board, the stats overlay or the bright sky shot.
  expect(ev.map(e => e.muted)).toEqual([true, false, true, false]);
  const [m1, u1, m2, u2] = ev.map(e => e.t);
  expect(m1).toBeGreaterThanOrEqual(SEG.ad1); expect(m1).toBeLessThan(SEG.ad1 + 0.8);
  expect(u1).toBeGreaterThanOrEqual(SEG.play2); expect(u1).toBeLessThan(SEG.play2 + 0.6);
  expect(m2).toBeGreaterThanOrEqual(SEG.ad2); expect(m2).toBeLessThan(SEG.ad2 + 0.8);
  expect(u2).toBeGreaterThanOrEqual(SEG.play3); expect(u2).toBeLessThan(SEG.play3 + 0.6);
});

test('shows a badge on the player only during a break', async ({ page }, info) => {
  await setup(page);
  await play(page);
  await untilTime(page, SEG.ad1 - 0.2);
  await expect(badge(page)).toHaveCount(0);
  await expect(badge(page)).toHaveText('🔇 Ad break · muted', { timeout: 3000 });
  // Inside the player container (so it survives fullscreen), bottom-left of the video.
  expect(await page.evaluate(() => document.querySelector('cricket-ad-mute').parentElement.id)).toBe('player');
  const v = await page.locator('#v').boundingBox(), b = await badge(page).boundingBox();
  expect(b.x - v.x).toBeCloseTo(12, 0);
  expect(b.y).toBeGreaterThan(v.y + v.height / 2);
  await page.screenshot({ path: info.outputPath('badge.png') });
  await expect(badge(page)).toHaveCount(0, { timeout: 4000 });
  expect(await page.evaluate(() => document.getElementById('v').muted)).toBe(false);
});

test('a stream the user already muted stays muted and is never unmuted', async ({ page }) => {
  await setup(page);
  await play(page, { muted: true });
  await untilTime(page, SEG.ad1 + 1);
  expect((await state(page)).inAd).toBe(true);
  await expect(badge(page)).toHaveCount(0);
  await page.waitForFunction(() => document.getElementById('v').ended, null, { timeout: 20000 });
  expect(await events(page)).toEqual([]);
  expect(await page.evaluate(() => document.getElementById('v').muted)).toBe(true);
});

test('unmuting during a break (badge click) holds for that break; the next break mutes again', async ({ page }) => {
  await setup(page);
  await play(page);
  await expect(badge(page)).toHaveText('🔇 Ad break · muted', { timeout: 15000 });
  await badge(page).click();
  await expect(badge(page)).toHaveText('🔈 Ad break · sound on');
  expect(await page.evaluate(() => document.getElementById('v').muted)).toBe(false);
  await page.waitForFunction(() => document.getElementById('v').ended, null, { timeout: 20000 });
  const ev = await events(page);
  // mute(ad1) → user unmute → [no unmute needed at play2] → mute(ad2) → unmute(play3)
  expect(ev.map(e => e.muted)).toEqual([true, false, true, false]);
  expect(ev[2].t).toBeGreaterThanOrEqual(SEG.ad2);
});

test('unmuting with the player’s own control during a break also holds', async ({ page }) => {
  await setup(page);
  await play(page);
  await page.waitForFunction(() => window.__cricketAdMute.inAd, null, { timeout: 15000 });
  await page.evaluate(() => { document.getElementById('v').muted = false; });
  await untilTime(page, SEG.play2 + 0.6);
  expect(await page.evaluate(() => document.getElementById('v').muted)).toBe(false);
  expect((await state(page)).inAd).toBe(false);
});

test('a cross-origin video it cannot read is left alone', async ({ page }) => {
  await setup(page, { html: page$({ src: 'https://cdn.other.test/broadcast.webm' }) });
  await play(page);
  await untilTime(page, SEG.ad1 + 1);
  expect((await state(page)).phase).toBe('unreadable');
  expect(await events(page)).toEqual([]);
});

test('small videos (previews, ad widgets) are ignored', async ({ page }) => {
  await setup(page, { html: page$({ width: 300 }) });
  await play(page);
  await untilTime(page, SEG.ad1 + 1);
  expect(await page.evaluate(() => window.__cricketAdMute.video)).toBeNull();
  expect(await events(page)).toEqual([]);
});

test('menu: re-learn restarts calibration; turning it off for the site persists across reloads', async ({ page }) => {
  await setup(page);
  await play(page);
  await untilTime(page, SEG.sky);
  expect((await state(page)).phase).toBe('watching');
  await page.evaluate(() => window.__gmMenu['Cricket Ad Mute: re-learn the channel logo']());
  expect((await state(page)).phase).toBe('learning');
  await page.evaluate(() => window.__gmMenu['Turn Cricket Ad Mute off for stream.test']());
  await page.reload();
  await page.waitForFunction(() => document.getElementById('v').readyState >= 2);
  expect(await page.evaluate(() => [window.__cricketAdMute, Object.keys(window.__gmMenu)])).toEqual([undefined, ['Turn Cricket Ad Mute on for stream.test']]);
  await page.evaluate(() => window.__gmMenu['Turn Cricket Ad Mute on for stream.test']());
  await page.waitForFunction(() => window.__cricketAdMute?.phase);
});
