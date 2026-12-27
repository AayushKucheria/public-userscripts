# X Places checks

Run from the workspace root:

```sh
npm test
npm run test:browser -- sites/twitter
```

`userscript.cjs` and `manual-fetch.cjs` use jsdom to check capture, account separation, manual loading, and request behavior. `browser.spec.cjs` runs in Chromium and Firefox through the shared Playwright configuration. It uses a controlled native-client fixture to check rendering, navigation events, passive capture, scroll pagination, and request counts. Each browser saves a screenshot under `test-results/`.

These checks do not verify X's live router, current endpoint names, or installation and execution through a userscript manager. The browser fixture injects the script after navigation.

To install X Places 0.7.1, [open the public release](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/x-places.user.js), confirm in Violentmonkey, and reload X. Open Places and click Fetch on a list. The overlay should remain visible and the snapshot should fill. Load more scrolls the native timeline once and appends the captured page. A 15-second timeout never retries automatically. Fetching is disabled if the logged-in numeric account ID cannot be read from X's `twid` cookie.

Opening the board should originate no timeline requests. X may independently request timelines while its app is running; compare initiators and action timing. A transaction header alone does not establish request provenance.

Old unscoped snapshots and stored request templates are removed. Board arrangement and preferences remain. Following and For you snapshots still populate through normal native Home browsing.
