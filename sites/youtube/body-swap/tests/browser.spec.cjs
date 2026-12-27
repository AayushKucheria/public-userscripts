const { test, expect } = require('@playwright/test');
const path = require('node:path');
const script = path.join(__dirname, '../youtube-body-swap.user.js');

test('searches once per action and retries only when clicked', async ({ page }) => {
  const searches = [];
  await page.route('https://www.youtube.com/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/results') {
      return route.fulfill({ contentType: 'text/html', body: '<ytd-browse page-subtype="home"><div id="primary"></div></ytd-browse>' });
    }
    const topic = url.searchParams.get('search_query');
    searches.push(topic);
    if (searches.length === 2) return route.fulfill({ status: 503, body: '' });
    const data = { videoRenderer: { videoId: topic.replaceAll(' ', '-'), title: { simpleText: topic } } };
    return route.fulfill({ contentType: 'text/html', body: `<script>var ytInitialData = ${JSON.stringify(data)};</script>` });
  });
  await page.route('https://i.ytimg.com/**', route => route.fulfill({ status: 204 }));
  await page.goto('https://www.youtube.com/');
  await page.addScriptTag({ path: script });
  expect(searches).toEqual([]);
  await page.getByRole('button', { name: /See YouTube as/ }).click();
  await page.getByRole('button', { name: /Rajan/ }).click();
  await expect(page.getByRole('link', { name: 'malayalam news live' })).toBeVisible();
  expect(searches).toEqual(['malayalam news live']);
  await page.getByRole('button', { name: /Load topic: coconut farming/ }).click();
  const retry = page.getByRole('button', { name: /Retry: coconut farming/ });
  await expect(retry).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('yt-navigate-finish')));
  expect(searches).toHaveLength(2);
  await retry.click();
  await expect(page.getByRole('link', { name: 'coconut farming tips malayalam' })).toBeVisible();
  expect(searches).toEqual(['malayalam news live', 'coconut farming tips malayalam', 'coconut farming tips malayalam']);
  await page.getByRole('button', { name: /Living as/ }).click();
  await page.getByRole('button', { name: /Me again/ }).click();
  await expect(page.locator('#bs-feed')).toHaveCount(0);
});
