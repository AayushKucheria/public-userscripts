// Renders the button on real, heavily styled sites. Run with LIVE=1. GM_* calls are stubbed,
// so nothing is sent to Charaiveti; this checks layout and isolation, not the API.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../save-to-charaiveti.user.js'), 'utf8');
const STUBS = `(() => {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: o.mode === 'closed' && this.localName === 'charaiveti-save' ? 'open' : o.mode }); };
  window.__sent = [];
  Object.assign(window, { GM_getValue: (k, d) => d, GM_setValue() {}, GM_registerMenuCommand: c => c, GM_unregisterMenuCommand() {}, GM_openInTab() {},
    GM_xmlhttpRequest: d => { window.__sent.push(d.url); setTimeout(() => d.onload({ status: 200, responseText: '[]' }), 50); } });
})();`;

const SITES = [
  ['github-dark', 'https://github.com/microsoft/playwright', 'dark'],
  ['greenhouse', 'https://job-boards.greenhouse.io/anthropic', 'light'],
  ['ashby', 'https://jobs.ashbyhq.com/openai', 'light'],
  ['linkedin-jobs', 'https://www.linkedin.com/jobs/', 'light'],
];

test.describe('live sites', () => {
  test.skip(!process.env.LIVE, 'set LIVE=1 to render on real sites');
  for (const [name, url, scheme] of SITES) {
    test(`renders isolated on ${name}`, async ({ page }, info) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript(`${STUBS}\nif (window.top === window) addEventListener('load', () => setTimeout(() => {\n${script}\n}, 0));`);
      await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      const dot = page.locator('charaiveti-save .dot');
      await expect(dot).toBeVisible();
      const b = await page.locator('charaiveti-save').boundingBox();
      const vw = page.viewportSize().width;
      expect(b).toMatchObject({ width: 28, height: 28, y: 12, x: vw - 40 });
      // The page's own elements are not on top of it.
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.localName, [b.x + 14, b.y + 14])).toBe('charaiveti-save');
      const clip = { x: vw - 420, y: 0, width: 420, height: 64 };
      await page.screenshot({ path: info.outputPath(`${name}-idle.png`), clip });
      await dot.hover();
      await page.waitForTimeout(300);
      await page.screenshot({ path: info.outputPath(`${name}-hover.png`), clip });
      await page.locator('charaiveti-save .pill', { hasText: 'Opportunities' }).click();
      await expect(page.locator('charaiveti-save .note')).toHaveText('Added to Opportunities');
      await page.screenshot({ path: info.outputPath(`${name}-done.png`), clip });
      expect(await page.evaluate(() => window.__sent)).toEqual(['https://tasks.aayush.world/api/capture', 'https://tasks.aayush.world/api/opportunities/from-inbox']);
    });
  }
});
