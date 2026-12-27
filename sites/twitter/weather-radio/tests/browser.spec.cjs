const { test, expect } = require('@playwright/test');
const path = require('node:path');
const script = path.join(__dirname, '../twitter-weather-radio.user.js');

test('plays a visible post with no automatic scrolling and can stop', async ({ page }) => {
  await page.route('https://x.com/**', route => route.fulfill({ contentType: 'text/html', body: `
    <article data-testid="tweet">
      <a href="/example/status/123">Link</a><p data-testid="tweetText">A beautiful day</p>
    </article>
    <div style="height:3000px"></div>` }));
  await page.goto('https://x.com/home');
  await page.addScriptTag({ path: script });
  await page.getByRole('button', { name: /Play/ }).click();
  await page.getByTitle('Show legend and now playing').click();
  await expect(page.locator('#wr-now')).toContainText('A beautiful day');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole('button', { name: /Stop/ }).click();
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
});
