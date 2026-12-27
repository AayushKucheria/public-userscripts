# Reusing browser test sessions

## Preview with Violentmonkey

The owner's everyday Zen and everyday Google Chrome both returned their script lists over separate read-only Violentmonkey MCP connections. The Chrome verification used the regular Chrome launch, without the `--user-data-dir` for the shared test profile. The checks verified pairing and script listing. Script writes, toggles, and tab reloads still need an end-to-end check.

1. Use the browser requested for the task. Default to Zen for the owner's scripts and use Chrome when the intended user runs Chrome. Use Playwright fixtures for regression tests and the dedicated profiles below for authenticated automation.
2. To preview in the owner's everyday browser, start a local Violentmonkey MCP server for that browser on its own loopback port and open its pairing page in that browser. On macOS, launch regular Chrome with `/Applications/Google Chrome.app` and no custom user-data directory. Keep the two connections and any pairing files separate. Request approval only when the connection requires it. Tab access is separate and is needed for agent-controlled reloads and tab inspection. Keep connection URLs, tokens, and pairing files out of the repo and logs.
3. Use a write-enabled connection for the named preview. Read the installed script identity and enabled state, then load the working file from `sites/` as a distinct development copy with automatic updates disabled. Preserve the stable copy, disable it before enabling the development copy, and verify only one is enabled. Reload the granted target tab and check the requested behavior. Use a separate profile if the script changes saved site data in a way that could affect the stable copy.
4. When previewing is finished, disable the development copy and restore the stable copy to its original state. Do the same if switching fails partway through. Reload the target tab if it was granted. Report any behavior that could only be checked in fixtures.
5. On a release request, follow [the release steps](../README.md#publish-a-release). For a first release, help migrate the existing local install in the named browser to the stable public URL. Verify the metadata, preserve the existing script identity and settings where possible, and verify only one copy is enabled. Keep the public release URL stable for subsequent updates.

Violentmonkey 2.50.0 worked for the read-only check. Remembered approval across server restarts requires 2.50.4 or newer and a private pairing file. The stable version can pair again when needed. [Violentmonkey MCP tools and pairing](https://github.com/violentmonkey/mcp#tools)

## Real Chrome test profile (all sites, set up 2026-11-19)

One dedicated Chrome profile, `profiles/chrome-test/` (git-ignored, mode `700`), holds the user's test logins for any site. Real Chrome is used because sites (OpenAI, Google) often reject logins in Playwright-launched browsers; the user signs in by hand once, and automation attaches afterwards over a DevTools port bound to `127.0.0.1`.

| Step | Command |
| --- | --- |
| Start it (opens URLs given) | `npm run chrome:test -- https://chatgpt.com/` |
| Check it's reachable | `npm run chrome:status` |
| Run live tests against it | `npm run test:live-chrome` (or add a path filter after `--`) |

- Live tests are files named `*.live-chrome.spec.cjs` that wrap their tests in `describeLive()` from `tools/real-chrome.cjs`. They skip unless `REAL_CHROME=1` and the test Chrome is running, so the normal `npm test` never touches it.
- `openSite(url, { userscript, resetKeys })` opens a **new tab in the existing window** of the shared profile (no fresh context, which would spawn a new window), so the tab uses the profile's real session. It injects the userscript into every frame of that tab at its `@run-at` timing. `resetKeys` lists localStorage keys (the script's own state) to delete first, so tests start clean without touching the login. `cleanup()` closes only the tabs it opened; the real Chrome window and the user's other tabs are never touched.
- Sign-in, MFA and expired sessions: ask the user to log in in that window. Never ask for passwords.
- Chrome 136+ ignores `--remote-debugging-port` on the default profile, which is another reason this profile is separate from the user's everyday Chrome.
- Only visit the site the task is about. The profile may hold several sites' sessions; tabs share the profile, so open only the site's own URLs and never read other tabs.
- This verifies page behavior in real Chrome with a real session, not the userscript manager (grants, sandbox, `@match`, injection).

| Site | Signed in? | Verified |
| --- | --- | --- |
| chatgpt.com | signed in (test account) | 2026-11-19 |

## Firefox / Zen (YouTube)

Recorded during the YouTube task on 2026-10-17. Browser preference: Zen (Firefox). Userscript manager: Violentmonkey.

## Working YouTube setup

| Item | Location or result |
| --- | --- |
| Regular browser | `/Applications/Zen.app` |
| Dedicated test profile | `profiles/youtube-zen-test/` |
| Reusable Playwright state | `.auth/youtube-test.json` |
| Export scope | Cookies for `youtube.com` and its subdomains only |
| Verification | Fresh Playwright Firefox context reported `LOGGED_IN: true` and rendered 17 Watch Later cards |
| File protection | State file mode `600`; `.auth/` and dedicated profile directory mode `700`; both paths ignored by Git |

The user chose a spare Google test account and completed sign-in personally. No password was collected by the agent. No videos were removed during authentication verification. The 17-card result proves authenticated playlist access at that time; it does not establish removal, pagination, or userscript manager compatibility.

## Procedure for future sessions

1. Read the site's notes and check for its saved state. For YouTube, start with `.auth/youtube-test.json`. Load it in a fresh context and check the site's signed-in indicator and requested private page. Avoid printing cookie values, account identities, or private page contents.
2. If state is missing or expired, use the dedicated regular browser profile. For this installation, the command below opens the YouTube test profile. If it is already open, use that window. Ask the user to complete sign-in there.
3. Export only the necessary site's session data to an ignored `.auth/` file with mode `600`. In this experiment, YouTube cookies alone were sufficient. Other sites may need local storage or IndexedDB; verify each site separately.
4. Launch the selected test browser using the repository's launch options, then create a fresh context with the saved state. Verify authenticated access again. Saved state does not make every test authenticated automatically: each relevant context must explicitly load it.
5. Reuse the state for authorized tests until it expires. Request user help again only when an interactive account step is needed. Keep authentication browsing free of traces, screenshots, and verbose network logs that could capture secrets.

```sh
open -n /Applications/Zen.app --args -no-remote \
  -profile "$PWD/profiles/youtube-zen-test" \
  https://www.youtube.com/
```

From the repository root, Playwright setup is:

```js
const { firefox } = require('@playwright/test');
const config = require('./playwright.config.cjs');
const options = config.projects.find(p => p.name === 'firefox').use.launchOptions;
const browser = await firefox.launch(options);
const context = await browser.newContext({
  storageState: '.auth/youtube-test.json',
});
// Visit the target page and verify authenticated access; close browser afterward.
```

## Cookie export details from this experiment

Zen stores cookies in the profile's `cookies.sqlite`. Read fields `name`, `value`, `host`, `path`, `expiry`, `isSecure`, `isHttpOnly`, and `sameSite` from `moz_cookies`. Filter hosts using `host = 'youtube.com' OR host LIKE '%.youtube.com'` and exclude expired cookies.

Map rows into Playwright's `{cookies: [...], origins: []}` storage-state format. Map `host` to `domain`, `expiry` to `expires`, secure and HTTP-only fields to booleans, and SameSite values `0/1/2` to `None/Lax/Strict`. Represent session expiry as `-1`; cap positive expiry at `253402300799` seconds. Preserve cookie values without logging them.

The live database was locked. We copied `cookies.sqlite` and its `-wal` file into an owner-only temporary directory, opened the copy with SQLite, and required `PRAGMA integrity_check` to return `ok`. The temporary directory was deleted after export. A live file copy is not an atomic snapshot; if it fails or produces inconsistent session results, close only the dedicated test browser gracefully before exporting again. Never modify the source database.

## What failed and what it taught us

| Attempt | Observed result | Follow-up |
| --- | --- | --- |
| Fresh Firefox without saved state | Consent page, then “Sign in” and “The playlist does not exist” | A fresh context does not inherit Zen's login; this did not mean the user's playlist was missing. |
| Sign-in inside Playwright Firefox with `profiles/youtube-test/` | Google displayed “This browser or app may not be secure” | User signed in through regular Zen with a separate profile. Exact rejection cause was not established. No security settings were disabled. |
| Read active Zen cookie database directly | SQLite `database is locked` | Used a temporary database plus WAL snapshot as described above. |
| Import raw cookie expiry values | Playwright rejected invalid `expires` values | Capped expiry values at the accepted timestamp limit. |
| First one-off inspection script | JavaScript syntax error | Corrected the script before measurement; this was unrelated to authentication. |

Regular Zen sign-in followed by YouTube-only session import succeeded in automated Firefox. This is a verified result for this site and account, not a guarantee for every login provider. Google may expire or reject reused sessions.

## Boundaries

Saved cookies provide account access and are sensitive. Keep state and profiles local, ignored by Git, and out of logs, screenshots, issue bodies, and documents. Reuse the dedicated test account for the authorized site; the user's everyday browser profile is separate. Authentication permits access but does not authorize unrelated account mutations.

Firefox page testing and actual Violentmonkey installation are distinct checks. Successful authentication verifies neither userscript grants nor sandbox behavior, injection timing, metadata matches, or Zen UI compatibility.

References: [Google supported-browser sign-in guidance](https://support.google.com/accounts/answer/7675428?hl=en), [YouTube specification](../sites/youtube/watch-later/SPEC.md).
