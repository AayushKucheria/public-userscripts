# Userscript workspace

This repository (`AayushKucheria/public-userscripts`) holds working userscript files in `sites/` and approved releases in `scripts/`. [README.md](README.md) is the human overview and script catalogue.

## Layout

- One script per folder: `sites/<website>/<script>/` holds the `.user.js` file, `SPEC.md` (behavior, decisions, live evidence), an optional `PLAN.md`, and `tests/*.spec.cjs`. `sites/<website>/README.md` indexes a site's scripts. X Places predates this layout and remains at `sites/twitter/userscript.js`.
- New scripts use `@namespace https://github.com/AayushKucheria/userscripts` (X Places keeps its original `aayush.world`, so Violentmonkey still treats updates as the same script).

## Saved browser preferences and authentication

- User uses Zen (Firefox) with Violentmonkey, confirmed during the YouTube task. Use these choices unless the user specifies otherwise.
- Read [browser authentication notes](docs/browser-auth.md) before authenticated browser work. Reuse the site's saved test session when available and verify it in a fresh context before asking the user to sign in again.
- The user wants reusable local test-account sessions. YouTube's verified state is `.auth/youtube-test.json`, sourced from the dedicated `profiles/youtube-zen-test/` profile. Keep reuse scoped to the account and site authorized for the task.
- For automated Chromium live tests, use the shared real-Chrome test profile (`npm run chrome:test`, `profiles/chrome-test/`, live tests in `*.live-chrome.spec.cjs`). For user-requested previews in everyday Chrome or Zen, use the separate Violentmonkey connection for that browser. See [the preview procedure](docs/browser-auth.md#preview-with-violentmonkey).
- Request user involvement for expired sessions, account creation, MFA, or other interactive sign-in checks. Never request passwords in chat or export the user's everyday browser profile by default.

## Behave like a person, not a bot

Scripts must keep each site's traffic looking like ordinary human use, so accounts are never flagged or blocked.

- Fetch only what the user is about to see. Prefer one request per user action or page visit, matching what the site itself would load (e.g., one playlist page, not the whole playlist).
- Never crawl, paginate through everything, or prefetch in the background. Load more only when the user explicitly asks ("Show more"); avoid infinite scroll that triggers requests on its own.
- No rapid loops, parallel bursts, retries without user action, or polling. Mutations (remove, like, follow) happen only on a direct user click, one at a time.
- Design features around this limit (e.g., "random" means random within what's loaded so far), and state the trade-off in the site's SPEC.

## Starting a script

1. Ask which browser the user will use: Chromium or Firefox (or both if requested). Ask which userscript manager the user uses if it is unknown. Continue independent setup while awaiting the answer; wait for browser selection before running browser checks. Do not ask again when the current task already specifies these choices.
2. Read the site's existing files. Keep scripts, specifications, prototypes, fixtures, and tests under `sites/<website>/`. For multiple independent scripts on one site, use named subfolders and keep their tests alongside them.
3. Share the root npm dependencies and Playwright configuration. Add browser tests as `tests/*.spec.cjs` within the site's folder; the root config discovers them automatically.

## Required verification

- Use Playwright to launch the browser selected by the user. Chromium and Firefox are both available; test only the selected browser, and run both only when requested. Browser support must be checked by running tests, not inferred from reading code.
- Write meaningful regression tests for script behavior. Exercise the actual controls, navigation, DOM updates, and persistence relevant to the task. Run checks yourself and fix failures before handoff.
- Test against the real target website when accessible. Use controlled fixtures for repeatable edge cases. Clearly distinguish fixture results from live website results.
- Injection into a Playwright page verifies page behavior. It does not verify userscript manager installation, sandbox behavior, metadata matching, grants, or injection timing. Verify those through the actual manager when required; identify any unverified parts explicitly.
- For document-start scripts, cover execution before the page is ready. Test SPA navigation (navigation without a full page reload) when relevant.
- Use fresh browser contexts. Keep authentication state in `.auth/` and profiles in `profiles/`, both ignored by git. If login is required, ask the user to log in through the browser rather than sharing credentials.
- Capture screenshots and traces for failures. Inspect rendered UI for visual changes. Report the commands run, browsers checked, and any concrete blockers or coverage limits.
- Do not hand routine testing back to the user. Request their help only for access or interactions unavailable to automation.

## Shipping a change

1. Bump `@version` in the script (patch for fixes, minor for features).
2. Add a dated section to the script's `SPEC.md`: what changed, why, and what was verified live vs. in fixtures.
3. Update the version and description in the README catalogue (and the site README if behavior changed).
4. Run the site's tests in the selected browser; all must pass.
5. Tell the user which scripts to update in Violentmonkey and to reload the tab afterwards.

## Publishing a release

Edit working versions under `sites/`. Change the corresponding file in `scripts/` only on a deliberate release request. The Install table in README links to `scripts/`; keep those URLs stable so installed copies continue to update. Review the exact release diff and follow [the README release steps](README.md#publish-a-release).

## Commands

- Setup: `npm ci` then `npm run browsers:install`.
- Unit checks: `npm run test:unit`.
- Both browsers and unit checks (when requested): `npm test`.
- Both browsers (when requested): `npm run test:browser`.
- Selected browser: `npm run test:chromium` or `npm run test:firefox`.
- Signed-in live tests in real Chrome: `npm run chrome:test`, then `npm run test:live-chrome`.
- One site in the selected browser: `npm run test:firefox -- sites/twitter` (or `test:chromium`).
- Visible browser: `npm run test:browser -- --headed --project=firefox`.

Add new unit test suites to `test:unit` as sites are added. Keep dependencies locked in `package-lock.json`.

## Reuse status

Stealable, last reviewed 2026-12-27 for the public catalogue and browser workflow through `d55169e`.

| Dimension | Status | Evidence |
| --- | --- | --- |
| Adoption docs | Current | Website-grouped [install links](README.md#install), [integration guide](INTEGRATE.md), and [browser preview procedure](docs/browser-auth.md#preview-with-violentmonkey). |
| Current-file privacy | Release files and docs reviewed | Redacted secret scan. Browser backups, recorded cricket footage, and signed-in test sessions are local. |
| History privacy | Public refs scanned | Gitleaks found no matches in the public checkout’s available history. The old private checkout and hosted artifacts were outside this review. |
| Setup verification | Tested with stated limits | Clean install, unit tests and four new Firefox fixtures passed. Full Firefox suite had 72 passes with the local cricket fixture. Live Hacker News canvas and the 12 Zen migrations were verified separately. |
| License | MIT | [LICENSE](LICENSE). Third-party dependencies and content retain their terms. |
| Demo | Fixture screenshots | Existing Hide Shorts captures in `docs/demos/`. |
