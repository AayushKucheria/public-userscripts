const { test, expect } = require('@playwright/test');
const path = require('node:path');
const rc = require('../../../../tools/real-chrome.cjs');

rc.describeLive('Google Docs in real Chrome', () => {
  test('pastes rough notes and reviews a draft on the live page', async ({}, testInfo) => {
    const url = process.env.STRUCTURE_NOTES_TEST_DOC;
    test.skip(!url, 'Set STRUCTURE_NOTES_TEST_DOC to an accessible test document.');
    test.setTimeout(180_000);
    const { page, context } = await rc.openSite(url, {
      userscript: path.join(__dirname, '../structure-notes.user.js'),
    });
    await expect(page.locator('.kix-appview-editor').first()).toBeVisible();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://docs.google.com' });
    try {
      await page.getByRole('button', { name: 'Structure notes', exact: true }).click();
      const notes = 'Decision: keep the pilot on Thursday.\nTodo: Mina checks copy by Wednesday.\nWho covers support?';
      await page.evaluate((sample) => navigator.clipboard.writeText(sample), notes);
      const source = page.getByLabel('Rough notes');
      await source.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
      await expect(source).toHaveValue(notes);
      await page.getByRole('button', { name: 'Message', exact: true }).click();
      const request = page.getByLabel('What do you want to make from these notes?');
      await expect(request).toHaveValue('Draft a short message to [person] about [what I need from them].');
      await request.fill('Draft a short message to Sahil about the pilot date and what Mina will do.');
      await page.getByRole('button', { name: 'Group by line' }).click();
      const draft = page.getByLabel('Review and edit draft');
      await expect(draft).toHaveValue(/Decisions[\s\S]*Action items[\s\S]*Open questions/);
      if (process.env.STRUCTURE_NOTES_TEST_AI === '1') {
        await page.getByRole('button', { name: 'Structure with AI' }).click();
        await expect(page.getByRole('status')).toHaveText('Draft ready. Check the details before sharing.', { timeout: 155_000 });
        await expect(draft).toHaveValue(/Thursday/i);
        await expect(draft).toHaveValue(/Mina/i);
        await expect(draft).toHaveValue(/Sahil/i);
      }
      const result = await draft.inputValue();
      await page.getByRole('button', { name: 'Copy draft' }).click();
      await expect(page.getByRole('status')).toHaveText('Draft copied.');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(result);
      await page.getByRole('complementary', { name: 'Structure notes' }).screenshot({ path: testInfo.outputPath('notes-panel.png') });
    } finally {
      await context.clearPermissions();
    }
  });
});
