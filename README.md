# Public Userscripts

Browser userscripts shared by Aayush Kucheria. Install [Violentmonkey](https://violentmonkey.github.io/get-it/) to use them.

## Install

| Script | What it does | Version |
| --- | --- | --- |
| [Install Structure Notes for Google Docs](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/structure-notes.user.js) | Turns pasted notes into an editable draft for a purpose you describe, using Chrome’s on-device model. | 0.2.0 |

Confirm the install in Violentmonkey, then reload Google Docs. Open **Structure notes**, paste your notes, and describe what you want to make in your own words or start with an editable example. Choose **Structure with AI**, then review and copy the draft. **Group by line** is available for sorting pre-labeled notes without the model.

If the panel is missing, open `chrome://extensions`, choose **Details** for Violentmonkey, and enable **Allow User Scripts**. Then reload Google Docs. [Chrome extension documentation](https://developer.chrome.com/docs/extensions/reference/api/userScripts/#chrome_versions_138_and_newer_allow_user_scripts_toggle)

Tested in desktop Chrome. The AI option depends on Chrome’s on-device model and may need a first-run download. Both modes run on your device and require no API key.

With automatic updates enabled, Violentmonkey checks the published script at your configured interval. When the published `@version` is higher, it can install the new version. To check sooner, use the update control in the Violentmonkey dashboard. [Violentmonkey metadata reference](https://violentmonkey.github.io/api/metadata-block/#downloadurl)

If you already run a manually installed copy, migrate it when its public install link appears above. Use the existing script identity (`@name` and `@namespace`) to update it in place where possible. Check that the installed copy points to the public URL and that only one copy is enabled.

## Development scripts

The working scripts, specs, and tests are under `sites/`. The versions listed here describe the working copies. For everyday use, install from the links above.

| Site | Script | What it does | Version |
| --- | --- | --- | --- |
| YouTube | [Watch Later Home Feed](sites/youtube/watch-later/) | Replaces the home page with **My Collection**. Use the hover ✕ to remove a Watch Later video or dismiss an individual Home Mix video. Includes "+ Home Mix", Delete and Remove from library on the Playlists tab. | 0.8.0 |
| YouTube | [Subscription Sections](sites/youtube/subscription-sections/) | Browse recent uploads in custom sections and a three-column grid. Clear a section or page, hide known Watch Later videos, or unsubscribe from a video’s menu. | 0.6.0 |
| YouTube | [Clean Watch Page](sites/youtube/clean-watch/) | Hides recommendations, Join, merch shelves and end-screen suggestions; comments stay hidden until you click "Show comments". | 0.2.1 |
| YouTube | [Hide Shorts](sites/youtube/hide-shorts/) | Hides Shorts everywhere (sidebar, shelves, search, channel tab). | 0.1.0 |
| YouTube | [Sidebar](sites/youtube/sidebar/) | Collapsed sidebar becomes Home, Subscriptions, Playlists, with no hover pop-outs. | 0.1.0 |
| Any site | [Save to Charaiveti](sites/charaiveti/save-button/) | A small floating button that saves the page (and selected text) to Charaiveti's Inbox or Opportunities. | 0.1.0 |
| Google Docs | [Structure Notes](sites/google-docs/structure-notes/) | Turns pasted notes into an editable draft for a purpose you describe, using Chrome’s on-device model. | 0.2.0 |
| ChatGPT | [Side Threads](sites/chatgpt/ev-chatgpt/) | Highlight a passage in a reply to ask about it in a side-panel chat; pin messages and jump back. Works logged in and out (Chrome verified live). | 0.2.1 |
| Cricket | [Cricket Ad Mute](sites/cricket/ad-mute/) | Mutes detected ad breaks during a live stream. | 0.1.0 |
| X / Twitter | [X Places](sites/twitter/) | A board of lists ("places") with manual, click-only loading. | 0.7 |

Each script's folder has a `SPEC.md` with what it does, decisions taken, and what was verified live. [`sites/youtube/README.md`](sites/youtube/README.md) is the YouTube overview.

## Work on a script

```sh
npm ci
npm run browsers:install
npm run test:unit                          # jsdom checks (X Places)
npm run test:firefox -- sites/youtube      # one site, one browser
npm run test:browser -- --headed --project=firefox
npm test                                   # unit checks + both browsers
LIVE=1 npx playwright test sites/charaiveti/save-button/tests/live.spec.cjs  # render on real sites
```

Browser tests inject the script into fixture pages that mirror the live site's DOM. That verifies page behavior, not Violentmonkey installation, grants or injection timing; each SPEC notes which parts were checked live and through the manager. Failed runs save screenshots and traces in `test-results/`.

On macOS, automated Firefox gets its own app-data directory at `profiles/firefox-app-data/`, which works around a profile startup failure on macOS 27 with Playwright 1.64.1 ([upstream issue](https://github.com/microsoft/playwright/issues/42768)).

To build a new script, describe the site and the behavior you want to a coding agent in this repository. It follows `AGENTS.md`.

For a live preview, name the script and browser. The agent can use a separate development copy in your authorized Violentmonkey session, check it on the target tab, and restore the stable copy when the preview ends. [Browser preview procedure](docs/browser-auth.md#preview-with-violentmonkey)

## Publish a release

Edit and test the working copy under `sites/`. Use a separate test profile for changes that migrate or reset saved site data, or for automated live tests that need a dedicated account.

When a version is ready to share, copy the reviewed file to `scripts/<name>.user.js` and update its entry in the Install table. Use the same raw URL for installation and for both metadata fields:

```js
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/<name>.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/<name>.user.js
```

Keep the public filename, `@name`, and `@namespace` stable. For updates, bump `@version` above the version already published. Review the release diff before merging it, then check the raw link serves the expected version. Changes under `sites/` alone do not reach installed copies.
