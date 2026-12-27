// Runs the script on a real stream. Run with LIVE=1 (and LIVE_URL to pick a match page).
// The script is injected into every frame like Violentmonkey would; GM_* calls are stubbed.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../cricket-ad-mute.user.js'), 'utf8');
const URL = process.env.LIVE_URL || 'https://freehit.st/live/india-vs-new-zealand-free-live-stream';
const MINUTES = +(process.env.LIVE_MINUTES || 3);

test.describe('live stream', () => {
  test.skip(!process.env.LIVE, 'set LIVE=1 to run against a live stream');
  test.setTimeout((MINUTES + 2) * 60_000);

  test('learns the logo on the live player and logs every mute decision', async ({ page }, info) => {
    await page.addInitScript(`window.GM_getValue=(k,d)=>d;window.GM_setValue=()=>{};window.GM_registerMenuCommand=()=>{};
      addEventListener('DOMContentLoaded',()=>{\n${script}\n});`);
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    const vf = await (async () => {
      for (let i = 0; i < 30; i++) {
        for (const f of page.frames()) if (await f.evaluate(() => !!document.querySelector('video')?.videoWidth).catch(() => false)) return f;
        await page.waitForTimeout(1000);
      }
      throw new Error('no playing video found');
    })();
    // Unmute as a viewer would (freehit starts muted); the script only touches sound the user turned on.
    await vf.evaluate(() => {
      const v = document.querySelector('video'); v.muted = false; v.play();
      window.__log = [];
      v.addEventListener('volumechange', () => __log.push({ at: new Date().toISOString().slice(11, 19), muted: v.muted }));
    });
    const deadline = Date.now() + MINUTES * 60_000;
    let snap;
    while (Date.now() < deadline) {
      snap = await vf.evaluate(() => { const s = window.__cricketAdMute; return { phase: s.phase, tick: s.tick, calib: s.calib.length, inAd: s.inAd, score: s.lastScore, box: s.model?.box, log: window.__log }; });
      if (snap.phase === 'watching' && !info.attachments.some(a => a.name === 'watching')) {
        await page.screenshot({ path: info.outputPath('watching.png') });
        info.attachments.push({ name: 'watching', path: info.outputPath('watching.png'), contentType: 'image/png' });
      }
      await page.waitForTimeout(5000);
    }
    console.log(JSON.stringify(snap));
    expect(snap.phase).toBe('watching');
    // Logo found in a top corner of the 320x180 sample.
    expect(snap.box[1]).toBeLessThan(54);
  });
});
