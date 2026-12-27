// Live regression test: ChatGPT Side Threads in the signed-in test Chrome (see docs/browser-auth.md).
// Runs only with REAL_CHROME=1 (npm run test:live-chrome -- sites/chatgpt). Opens ONE new tab in the
// existing window, creates ONE side-thread chat in the test account, and closes the tab afterwards.
// The script is injected by Playwright, not by a userscript manager.
const { test, expect } = require('@playwright/test');
const path = require('node:path');
const rc = require('../../../../tools/real-chrome.cjs');

const SCRIPT = path.join(__dirname, '..', 'ev-chatgpt.user.js');
const KEY = 'ct-threads:v1';
const REPLY = '[data-markdown-text-style="assistant-message"]';
const SNIP = 'air molecules scatter sunlight';
const shot = (page, name) => page.screenshot({ path: test.info().outputPath(name + '.png') }).catch(() => {});
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const rectOf = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
const state = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), KEY);

rc.describeLive('ChatGPT Side Threads (logged in, real Chrome)', () => {
  let page;
  test.setTimeout(240000);

  test.beforeAll(async () => {
    ({ page } = await rc.openSite('https://chatgpt.com/', { userscript: SCRIPT, resetKeys: [KEY] }));
    const href = await page.locator('nav a[href^="/c/"]').filter({ hasText: 'Explain Blue Sky' }).first().getAttribute('href', { timeout: 20000 });
    await page.goto('https://chatgpt.com' + href);
    await page.locator(REPLY + ' p').first().waitFor({ timeout: 25000 });
    await page.waitForTimeout(1500);
  });
  test.afterEach(async ({}, info) => { if (info.status !== info.expectedStatus) await shot(page, 'failure-' + info.title.replace(/\W+/g, '-')); });

  test('launcher shows thread and pin counts', async () => {
    await expect(page.locator('.ct-launch')).toContainText(/0\s*threads?/);
    await expect(page.locator('.ct-launch')).toContainText(/0\s*pins?/);
  });

  test('pin button appears on hover, stays off the text, toggles and persists', async () => {
    const reply = page.locator(REPLY).first();
    const box = await rectOf(reply);
    await page.mouse.move(box.left + 40, box.top + 20);
    const pin = page.locator('.ct-pinbtn');
    await expect(pin).toBeVisible();
    const pr = await rectOf(pin);
    expect(overlap(pr, box), 'pin button must not cover the reply text').toBe(false);
    await shot(page, 'pin-hover');
    await expect(pin).toHaveAttribute('aria-label', 'Pin');
    await pin.click();
    await expect(page.locator('.ct-launch')).toContainText(/1\s*pin\b/);
    expect((await state(page)).pins).toBeTruthy();
    expect(Object.values((await state(page)).pins).flat().length).toBe(1);
    await expect(pin).toHaveAttribute('aria-label', 'Unpin');
    await page.reload();
    await page.locator(REPLY + ' p').first().waitFor({ timeout: 25000 });
    await expect(page.locator('.ct-launch')).toContainText(/1\s*pin\b/, { timeout: 15000 });
    // unpin again
    const box2 = await rectOf(page.locator(REPLY).first());
    await page.mouse.move(box2.left + 40, box2.top + 20);
    await expect(page.locator('.ct-pinbtn')).toBeVisible();
    await page.locator('.ct-pinbtn').click();
    await expect(page.locator('.ct-launch')).toContainText(/0\s*pins?/);
  });

  test('selecting text shows our bubble without covering ChatGPT\'s popup', async () => {
    await page.evaluate((snip) => [...document.querySelectorAll('[data-markdown-text-style="assistant-message"] p')].find((p) => p.textContent.includes(snip)).scrollIntoView({ block: 'center' }), SNIP);
    // scrolling may move things; recompute after the scroll settled
    await page.waitForTimeout(500);
    const pt = await page.evaluate((snip) => {
      const el = [...document.querySelectorAll('[data-markdown-text-style="assistant-message"] p')].find((p) => p.textContent.includes(snip));
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && !t.nodeValue.includes(snip));
      const i = t.nodeValue.indexOf(snip), j = i + snip.length;
      const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); const a = r.getBoundingClientRect();
      r.setStart(t, j - 1); r.setEnd(t, j); const b = r.getBoundingClientRect();
      return { x1: a.left + 1, y1: a.top + a.height / 2, x2: b.right - 1, y2: b.top + b.height / 2 };
    }, SNIP);
    await page.mouse.move(pt.x1, pt.y1); await page.mouse.down();
    await page.mouse.move(pt.x2, pt.y2, { steps: 8 }); await page.mouse.up();
    const bubble = page.locator('.ct-bubble');
    await expect(bubble).toBeVisible();
    await page.waitForTimeout(800);
    const br = await rectOf(bubble);
    const sel = await page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    expect(br.top, 'bubble sits below the selection').toBeGreaterThanOrEqual(sel.bottom);
    const ask = page.getByText('Ask ChatGPT', { exact: false }).first();
    if (await ask.isVisible().catch(() => false)) {
      const popup = await rectOf(ask);
      expect(overlap(br, popup), 'bubble must not overlap ChatGPT\'s own selection popup').toBe(false);
    } else console.log('note: ChatGPT popup not detected in this run');
    await shot(page, 'bubble');
  });

  test('submitting opens the panel, seeds + sends, thread gets a url; layout fits; highlight; close restores', async () => {
    const mainBefore = await rectOf(page.locator(REPLY).first());
    await page.locator('.ct-bubble input').fill('Why does shorter wavelength scatter more? One sentence.');
    await page.locator('.ct-bubble input').press('Enter');
    await expect(page.locator('.ct-panel.ct-on')).toBeVisible();
    await expect.poll(async () => {
      const t = Object.values((await state(page)).threads || {})[0];
      return !!(t && t.seeded && t.url);
    }, { timeout: 90000, intervals: [1000] }).toBe(true);
    const frame = page.frames().find((f) => f.name().startsWith('ct-thread:'));
    expect(frame).toBeTruthy();
    // the seeded prompt was actually sent: a user message and (eventually) an assistant message exist in the frame
    await expect.poll(() => frame.evaluate(() => [...document.querySelectorAll('[data-chatgpt-search-unit-key]')].map((e) => e.dataset.chatgptSearchUnitKey.split(':').pop()).join(',')), { timeout: 90000 }).toContain('user');
    await page.waitForTimeout(1500);

    // layout: reply column and composer end left of the panel
    const panelL = (await rectOf(page.locator('.ct-panel'))).left;
    expect((await rectOf(page.locator(REPLY).first())).right).toBeLessThanOrEqual(panelL + 0.5);
    const composer = page.locator('div[contenteditable][data-composer-markdown]').first();
    if (await composer.count()) expect((await rectOf(composer)).right).toBeLessThanOrEqual(panelL + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // highlight for the active thread
    expect(await page.evaluate(() => CSS.highlights.has('ct-thread-active') && CSS.highlights.get('ct-thread-active').size)).toBeGreaterThan(0);
    await expect(page.locator('.ct-frame')).toBeVisible();
    expect(await frame.evaluate(() => !!document.querySelector('main header') && getComputedStyle(document.querySelector('main header')).display === 'none'), 'frame chrome header hidden').toBe(true);
    await shot(page, 'panel-open');

    // close restores layout
    await page.locator('.ct-panel button[title^="Close panel"]').click();
    await expect(page.locator('.ct-panel.ct-on')).toHaveCount(0);
    await page.waitForTimeout(500);
    const mainAfter = await rectOf(page.locator(REPLY).first());
    expect(Math.abs(mainAfter.right - mainBefore.right)).toBeLessThan(2);
    await expect(page.locator('.ct-launch')).toContainText(/1\s*thread\b/);
    await shot(page, 'panel-closed');
  });
});
