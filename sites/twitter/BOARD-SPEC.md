# X List Board — passive-fetch rewrite spec

Goal: keep full control of the interface (the board), but **never make requests to X ourselves**. All network traffic comes from X's own web client, triggered by an explicit user click. The script only steers X's client and reads what it loads.

## Hard rules (non-negotiable)

1. **No request replay.** Delete `xget()`, request-template capture/storage (`xplaces.tpl`), header copying, the `ct0`/CSRF refresh, and any `fetch`/`XMLHttpRequest` the script originates to `x.com/i/api/*`.
2. **Read-only interception.** The fetch/XHR hooks may only *read responses* of requests X's client already made. They must never modify, delay, block, or re-send requests, and must not store request headers.
3. **Every load traces to a click.** No fetching on board open, no timers, no polling, no auto-refresh on cache expiry, nothing while the tab is hidden.
4. **One fetch at a time.** Fetch buttons disabled while one is in flight. Global stop on any HTTP 401/403/404/429 or a GraphQL `errors` array: show a banner, disable all fetching until page reload.

## How "Fetch" works

1. User clicks **Fetch** on a board for list `<id>`.
2. Script navigates X's SPA router to `/i/lists/<id>` the way a link click would (e.g. create an `<a href="/i/lists/<id>">` inside X's app root and `.click()` it, or `history.pushState` + `popstate` if that triggers X's router reliably — verify which works). No full page reload.
3. The board overlay stays on top the whole time (X's page underneath can be hidden via CSS: `visibility:hidden`, not `display:none`, so X still renders and paginates).
4. The read-only response hook sees X's own `ListLatestTweetsTimeline` response, extracts tweets, and writes them into that board's snapshot.
5. Fetch completes when the first timeline response for that list ID arrives, or times out after 15s with a "Couldn't load — try again" message (no automatic retry).

**Load more:** a button on the board that scrolls X's hidden timeline container to the bottom once, so X's client requests the next page itself. Same capture path. One click = one scroll.

## Snapshots

- Stored in `localStorage` (or IndexedDB if size demands), keyed by **logged-in account ID + list ID**.
- Each snapshot: `{ fetchedAt, tweets: [{ id, authorHandle, authorName, text, createdAt, mediaUrls, url }] }`. Keep only what the board renders. Cap at ~200 tweets per list.
- Boards start empty, or show the last snapshot with "fetched 2h ago". Expiry never triggers a fetch; it's display-only.
- **Clear** control: per board and global. On account switch, don't show the other account's snapshots.

## Keep from the current version

Board UI, drag/drop, tiers, renaming, local preferences, list discovery from already-loaded DOM, lazy media. These were rated low-risk in the review.

## Remove from the current version

`xget()`, template capture/storage, header capture, the request queue/scheduler (`pump()`), "Refresh all", per-feed refresh that bypasses cache, cache-expiry auto-load, the 250 ms timer, and any render triggered from `setRequestHeader`.

## Tests

Update `tests/userscript.cjs` (it already expects passive capture + zero replay). Add assertions:
- Script never calls `fetch`/XHR to `/i/api/` itself (spy on originals; count calls initiated outside X's code path = 0).
- Opening the board triggers zero navigations and zero requests.
- Fetch on a board triggers exactly one router navigation.
- A mocked 429 / 404 / GraphQL error disables all Fetch buttons.
- Snapshots are scoped by account ID.

## Acceptance check (live)

Use Playwright in the user's selected browser to open the board and confirm it originates no timeline requests. X may independently request timelines; compare request initiators and action timing. Click Fetch on one list and confirm X's native client loads `ListLatestTweetsTimeline`, the board fills, and X's UI stays hidden. A transaction header alone does not prove request provenance. Live-site and userscript-manager verification remain outstanding; the automated browser suite currently uses a controlled fixture.

## 2026-12-27, v0.7.1

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/x-places.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

The X Places unit checks and Firefox fixture passed. The live X routing and Violentmonkey installation remain unverified.
