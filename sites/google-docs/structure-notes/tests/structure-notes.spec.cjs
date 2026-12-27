const { test, expect } = require('@playwright/test');
const path = require('node:path');
const script = path.join(__dirname, '../structure-notes.user.js');
const url = 'https://docs.google.com/document/d/fixture/edit';

test.use({ channel: 'chrome' });
test.skip(({ browserName }) => browserName !== 'chromium', 'Structure Notes uses desktop Chrome');

async function open(page) {
  await page.route('https://docs.google.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    headers: { 'Content-Security-Policy': "require-trusted-types-for 'script'" },
    body: '<main>Unchanged source document</main>',
  }));
  await page.addInitScript({ path: script });
  await page.goto(url);
  await page.getByRole('button', { name: 'Structure notes', exact: true }).click();
}

test('groups rough lines, allows editing and copies the reviewed draft', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { window.LanguageModel = undefined; });
  await open(page);
  await expect(page.getByRole('button', { name: 'Structure with AI' })).toBeDisabled();
  await page.getByLabel('Rough notes').fill('pilot Thursday\n- Decision: keep the current date\nTodo: Mina checks copy\nWho covers support?');
  await page.getByRole('button', { name: 'Group by line' }).click();
  const draft = page.getByLabel('Review and edit draft');
  await expect(draft).toHaveValue('Updates\n• pilot Thursday\n\nDecisions\n• Decision: keep the current date\n\nAction items\n• Todo: Mina checks copy\n\nOpen questions\n• Who covers support?');
  await draft.fill('Reviewed draft');
  await page.getByRole('button', { name: 'Copy draft' }).click();
  await expect(page.getByRole('status')).toHaveText('Draft copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Reviewed draft');
  await page.getByRole('button', { name: 'Close notes panel' }).click();
  await page.getByRole('button', { name: 'Structure notes', exact: true }).click();
  await expect(draft).toHaveValue('Reviewed draft');
  await expect(page.locator('main')).toHaveText('Unchanged source document');
});

test('drafts from the same notes with different requests and handles cancellation', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.LanguageModel = {
      async create({ initialPrompts }) {
        window.modelInstructions = initialPrompts;
        return {
          prompt(input, { signal }) {
            const { request } = JSON.parse(input);
            (window.modelInputs ??= []).push(JSON.parse(input));
            if (request === 'Make a checklist of next steps for me.') {
              return Promise.resolve('• Ask Sahil about the intro.');
            }
            if (request === 'Draft a short message to Sahil asking for feedback on the intro.') {
              return Promise.resolve('Hey Sahil, could you give me feedback on the intro?');
            }
            return new Promise((_, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            });
          },
          destroy() { window.modelDestroyed = (window.modelDestroyed || 0) + 1; },
        };
      },
    };
  });
  await open(page);
  const source = page.getByLabel('Rough notes');
  const request = page.getByLabel('What do you want to make from these notes?');
  const generate = page.getByRole('button', { name: 'Structure with AI' });
  const notes = 'Maybe open with the customer story.\nAsk Sahil about the intro.';
  await source.fill(notes);
  await expect(generate).toBeDisabled();
  await request.fill('   ');
  await expect(generate).toBeDisabled();
  await page.getByRole('button', { name: 'Checklist', exact: true }).click();
  await expect(request).toHaveValue('Make a checklist of next steps for me.');
  await expect(request).toBeFocused();
  await generate.click();
  const draft = page.getByLabel('Review and edit draft');
  await expect(draft).toHaveValue('• Ask Sahil about the intro.');
  await page.getByRole('button', { name: 'Message', exact: true }).click();
  await expect(request).toHaveValue('Draft a short message to [person] about [what I need from them].');
  const messageRequest = 'Draft a short message to Sahil asking for feedback on the intro.';
  const messageDraft = 'Hey Sahil, could you give me feedback on the intro?';
  await request.fill(messageRequest);
  await generate.click();
  await expect(draft).toHaveValue(messageDraft);
  await expect(source).toHaveValue(notes);
  expect(await page.evaluate(() => window.modelInputs)).toEqual([
    { request: 'Make a checklist of next steps for me.', notes },
    { request: messageRequest, notes },
  ]);
  await page.getByRole('complementary', { name: 'Structure notes' }).screenshot({ path: testInfo.outputPath('request-and-draft.png') });
  expect(await page.evaluate(() => window.modelInstructions[0].role)).toBe('system');
  await request.fill('Cancel this');
  await generate.click();
  await expect(page.getByRole('status')).toHaveText('Structuring notes…');
  await expect(request).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: 'Blog outline' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toHaveText('Stopped.');
  await expect(draft).toHaveValue(messageDraft);
  await expect(generate).toBeEnabled();
  expect(await page.evaluate(() => window.modelDestroyed)).toBe(3);
});

test('offers line grouping when Chrome reports that the model is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    window.LanguageModel = { availability: async () => 'unavailable' };
  });
  await open(page);
  await page.getByLabel('Rough notes').fill('Who can review?');
  await expect(page.getByRole('status')).toHaveText(/model is unavailable/);
  await expect(page.getByRole('button', { name: 'Structure with AI' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Group by line' })).toBeEnabled();
});
