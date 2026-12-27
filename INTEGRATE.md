# Integrate these userscripts

Ask which behavior the adopter wants, their browser/userscript manager, and whether they want to install a script or adapt its logic. Read `AGENTS.md` for repository conventions, treating its recorded Zen preference as the author's setup rather than the adopter's choice. Install only requested scripts.

## Pick the smallest useful component

The README catalogue links to each script. YouTube scripts live under `sites/youtube/<script>/`; X Places is `sites/twitter/userscript.js`; ChatGPT Side Threads is `sites/chatgpt/ev-chatgpt/ev-chatgpt.user.js` (no network calls of its own; state in the site's localStorage). Start with each script's metadata and SPEC: `@match`, `@run-at`, `@grant`, storage and SPA behavior determine where code works. For an app integration, extract the relevant UI/CSS or action handling and replace site-specific DOM/API assumptions with the destination's APIs.

Hacker News Landscape loads Three.js r128 through its pinned `@require` and needs WebGL. Twitter Weather Radio uses Web Audio to synthesize sounds from visible posts after the user presses Play. LinkedIn, Sorted works with posts already loaded in the page. YouTube Body Swap performs one search per explicit topic action. See each script’s SPEC for the verification scope.

`sites/charaiveti/save-button/save-to-charaiveti.user.js` requires a compatible backend. It defaults to `https://tasks.aayush.world`, the author's deployment, not a general hosted service. Change `ORIGIN` and the corresponding `@connect`/`@exclude` metadata to the adopter's backend. It POSTs captures to `/api/capture`; Opportunities additionally calls `/api/opportunities/from-inbox`. A 401 opens `/capture#...` with the capture content. Preserve or implement this contract and verify cookie/auth behavior through the actual userscript manager before saving personal content. Do not add the author's cookies or credentials.

Structure Notes for Google Docs lives at `sites/google-docs/structure-notes/structure-notes.user.js`. It accepts pasted text in a side panel, then uses Chrome’s on-device Prompt API for an English draft or groups lines locally by labels. It needs no credentials or server. Drafts are held in memory until reload. Use the README’s public catalogue link to install the published copy. For a fork, point both update metadata fields at the fork’s own stable raw script URL. The live test uses `STRUCTURE_NOTES_TEST_DOC` for the adopter’s test document. See the [script specification](sites/google-docs/structure-notes/SPEC.md) for verified behavior.

## Credentials and installation

YouTube and X scripts use the adopter's existing browser session. Inspect each script's network requests and storage before enabling it. No server API key is bundled. `.auth/`, `profiles/` and account exports are ignored. An ignored test session is still a credential; create a dedicated test account/session only with the adopter's authorization. `docs/browser-auth.md` records one historical setup and local paths, which must be adapted.

Install published scripts from the [website groups in the README](README.md#install). For a fork, keep a separate working copy in `sites/` and release file in `scripts/`, with update and download URLs under the adopter’s control. Verify metadata, grants, injection timing and manager sandbox behavior in the actual userscript manager. See [the README workflow](README.md#work-on-a-script) for previews and releases.

## Verify

For developer checks, run `npm ci` and `npm run test:unit`. Install the selected Playwright browser and use `npm run test:firefox -- sites/<site>` or the Chromium equivalent. Fixture tests should run without personal account state. Live tests and save/remove actions need separate explicit authorization and a test account. Signed-in Chromium live tests (`*.live-chrome.spec.cjs`) attach to a real Chrome started by `npm run chrome:test` (macOS `open`; adapt the launcher elsewhere) with its own profile in ignored `profiles/chrome-test/`; the adopter signs in there by hand, and the tests skip unless `REAL_CHROME=1`. The ChatGPT live test sends real prompts and creates chats in that account. Read the relevant SPEC for known limitations; do not describe all scripts as fully live-verified based on fixture success. Share screenshots only after inspecting them for personal data.

## Reuse limits

Project code is covered by the [MIT License](LICENSE); third-party content and services retain their own terms. Site DOM/private APIs may change; verify against the adopter's current environment. Preserve one-action-at-a-time request and mutation behavior from `AGENTS.md` when adapting.
