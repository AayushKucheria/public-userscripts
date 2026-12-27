const { test, expect } = require('@playwright/test');
const path = require('node:path');
const script = path.join(__dirname, '../hacker-news-landscape.user.js');

test('adds the landscape launcher only on a page with stories', async ({ page }) => {
  await page.route('https://news.ycombinator.com/**', route => {
    const stories = new URL(route.request().url()).pathname === '/';
    return route.fulfill({ contentType: 'text/html', body: `
      <div class="pagetop">Hacker News</div>
      ${stories ? '<table><tr class="athing" id="1"><td class="titleline"><a href="/item?id=1">An example story</a></td></tr></table>' : ''}` });
  });
  await page.addInitScript(() => { window.THREE = { Color: class {} }; });
  await page.goto('https://news.ycombinator.com/');
  await page.addScriptTag({ path: script });
  await expect(page.getByRole('link', { name: /walk the front page/ })).toBeVisible();
  await page.goto('https://news.ycombinator.com/newest');
  await page.addScriptTag({ path: script });
  await expect(page.getByRole('link', { name: /walk the front page/ })).toHaveCount(0);
});
