const { test, expect } = require('@playwright/test');
const path = require('node:path');
const script = path.join(__dirname, '../linkedin-sorted.user.js');

test('sorts only loaded posts and leaves native loading to the reader', async ({ page }) => {
  await page.route('https://www.linkedin.com/**', route => route.fulfill({ contentType: 'text/html', body: `
    <main>
      <article><p class="update-components-text">Our team is hiring for an open role. Apply this month.</p><button>Repost</button></article>
      <button onclick="this.dataset.clicked = 'true'">Load more</button>
    </main>` }));
  await page.goto('https://www.linkedin.com/feed/');
  await page.addScriptTag({ path: script });
  await page.getByRole('button', { name: /Sort my feed/ }).click();
  await expect(page.locator('.ls-card')).toHaveCount(1);
  await expect(page.locator('.ls-card')).toContainText('Our team is hiring');
  await page.getByRole('button', { name: 'Sort loaded posts' }).click();
  await expect(page.locator('.ls-card')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Load more' })).not.toHaveAttribute('data-clicked', 'true');
});
