// Drive the repo's signed-in test Chrome (started by tools/real-chrome.sh) from Playwright.
// See docs/browser-auth.md. Never closes the real browser, only the tabs it opened.
//
// In a test:
//   const { test, expect } = require('@playwright/test');
//   const rc = require('../../../../tools/real-chrome.cjs');
//   rc.describeLive('ChatGPT logged in', () => {
//     test('...', async () => {
//       const { page } = await rc.openSite('https://chatgpt.com/', { userscript: __dirname + '/../x.user.js', resetKeys: ['my-script-state'] });
//   (opens a new tab in the existing window of the shared profile; rc.cleanup() closes it)
//       ...
//     });
//   });
//
// CLI: node tools/real-chrome.cjs status

const fs = require('node:fs');
const { chromium, test } = require('@playwright/test');

const PORT = +(process.env.REAL_CHROME_PORT || 9222);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
let browserP = null;

async function isRunning() {
  try { return (await fetch(ENDPOINT + '/json/version')).ok; } catch { return false; }
}

async function connect() {
  if (!browserP) browserP = chromium.connectOverCDP(ENDPOINT);
  return browserP;
}

// Live tests only run when REAL_CHROME=1 (npm run test:live-chrome) and the test Chrome is up.
function describeLive(title, fn) {
  test.describe(title, () => {
    test.describe.configure({ mode: 'serial' });
    test.beforeAll(async () => {
      test.skip(process.env.REAL_CHROME !== '1', 'set REAL_CHROME=1 (npm run test:live-chrome)');
      test.skip(!(await isRunning()), 'test Chrome not running: npm run chrome:test');
    });
    test.afterAll(async () => { await cleanup(); });
    fn();
  });
}

// Each call opens a new tab in the user's existing window (a new context would open a new
// window in real Chrome) and cleanup() closes it. Tabs share the profile's real session.
// resetKeys: localStorage keys to delete first (a script's own state), so tests start clean
// without touching the login. The userscript is injected into every frame of that tab only.
const opened = [];
async function openSite(url, { userscript, runAt = 'document-idle', resetKeys = [] } = {}) {
  const browser = await connect();
  const context = browser.contexts()[0];
  const page = await context.newPage();
  opened.push(page);
  if (resetKeys.length) {
    await gotoRetry(page, new URL(url).origin + '/robots.txt');
    await page.evaluate((keys) => keys.forEach((k) => localStorage.removeItem(k)), resetKeys);
  }
  if (userscript) await page.addInitScript(wrapUserscript(fs.readFileSync(userscript, 'utf8'), runAt));
  await gotoRetry(page, url);
  return { browser, context, page };
}

// ChatGPT sometimes aborts the first navigation of a new tab (its own client-side redirect).
async function gotoRetry(page, url) {
  try { await page.goto(url, { waitUntil: 'domcontentloaded' }); }
  catch (e) {
    if (!/ERR_ABORTED/.test(e.message)) throw e;
    await page.waitForTimeout(1000);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
  }
}

// Approximates the manager's injection timing; runs in every frame (like @noframes absent).
// This verifies page behavior only, not the manager's sandbox, grants or @match handling.
function wrapUserscript(src, runAt) {
  const body = `(function(){${src}\n})();`;
  if (runAt === 'document-start') return body;
  const [ev, ready] = runAt === 'document-end'
    ? ['DOMContentLoaded', "document.readyState!=='loading'"]
    : ['load', "document.readyState==='complete'"];
  return `(function(){const run=()=>{${body}};if(${ready})run();else window.addEventListener('${ev}',run,{once:true});})();`;
}

async function cleanup() {
  while (opened.length) { try { await opened.pop().close(); } catch { /* already closed */ } }
  if (browserP) {
    // connectOverCDP's close() only disconnects; the real Chrome keeps running.
    try { await (await browserP).close(); } catch { /* ignore */ }
    browserP = null;
  }
}

module.exports = { ENDPOINT, isRunning, connect, describeLive, openSite, wrapUserscript, cleanup };

if (require.main === module) {
  (async () => {
    if (!(await isRunning())) { console.log('Test Chrome is not running. Start it: npm run chrome:test'); process.exit(1); }
    const b = await connect();
    const pages = b.contexts().flatMap((c) => c.pages());
    console.log(`Connected to test Chrome on ${ENDPOINT}: ${pages.length} tab(s).`);
    for (const p of pages) { try { console.log(' -', new URL(p.url()).host || p.url()); } catch { console.log(' -', p.url()); } }
    await cleanup();
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
