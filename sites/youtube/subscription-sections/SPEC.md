# YouTube Subscription Sections

## v0.6.0 (2026-12-27)

- **Clear section** dismisses all loaded videos in a named section, including cards offscreen to the right. A video assigned to multiple sections disappears from each of them. Undo restores exactly that batch. The action is local and uses the existing 14-day dismissal list.
- **Clear page** in Everything else still applies to the current page. Firefox fixtures verify section clearing, Undo, shared items, and reload persistence. The saved live test account was signed out in the preceding live check.

## v0.5.0 (2026-12-27)

- A confirmed **Save to Watch Later** clears that video from all custom sections. It uses the existing 14-day dismissal list so it stays hidden after reload. A failed save keeps the card available for retry.
- Subscription Sections also filters IDs from the Watch Later pages My Collection has already loaded for the same account. It reads the shared browser cache and updates the feed when that cache changes. It makes no playlist requests to discover additional Watch Later entries.
- Firefox fixtures verify save failure and retry, hiding after success and reload, same-account filtering, and cache updates from another tab without a Watch Later fetch. The saved Firefox test account was signed out in the preceding live check, so the filtering and save flow were verified in fixtures.

## v0.4.2 (2026-12-27)

- **Everything else** uses three columns sized to match the horizontal sections at desktop widths. The page still has three rows, so **Clear page** now dismisses up to nine videos.
- All 41 Firefox fixture tests passed. The layout test measures matching card widths, and the pagination test covers nine-video pages, Clear page, and Undo. Inspected both sections together in Firefox. The saved test session was signed out in the preceding live check, so the layout was verified using fixtures.

## v0.4.1 (2026-12-27)

- Preserve the visible channel byline when a card has a name but no channel link or ID. Every card has a three-dot menu. Cards without a verified channel target offer a link to open the video in a new tab.
- When YouTube supplies a fresh native feed snapshot, replace cached cards and continuation tokens with the new feed. Ignore uploads from a channel when the card data explicitly identifies it as unsubscribed. A missing byline or missing subscription metadata is insufficient to classify a channel.
- Firefox fixtures cover text-only bylines, the video-level menu, explicit unsubscribed metadata, and replacement of stale cards when the native feed updates. The saved Firefox session remained signed out during live checking.

## v0.4.0 (2026-12-27)

- The whole custom feed defaults to the last 7 days, with **Last 14 days** available under **Edit sections → Show videos from**. Videos without a recognizable publish age are omitted. The cutoff uses the relative age YouTube supplies.
- Dismissal IDs expire after 14 days and are pruned on reuse. IDs saved by older versions lacked dates, so the first visit after updating starts their 14-day clock. Clear page and Undo still act locally.
- The **Everything else** next arrow pages through loaded items first. On the final page, it fetches one continuation on click, if available. A partial page fills before further paging. If Everything else is disabled, **Load more videos** is available at the bottom of the named sections.
- **Unsubscribe from channel** in a video’s menu opens a confirmation. It acts on the displayed channel using YouTube’s unsubscribe endpoint. The script resolves an ID only if the card supplies just a channel URL. It hides the channel’s loaded uploads after success and keeps any saved section assignment. [Endpoint reference](https://github.com/LuanRT/YouTube.js/blob/main/src/core/managers/InteractionManager.ts#L726-L747)
- All 39 YouTube Firefox fixture tests passed. The fixtures cover age limits, expiry and migration, continuation paging, and unsubscribe confirmation, cancellation, failure, and retry. Inspected both dialogs in dark mode. The live test account was signed out, so authenticated behavior and installation through Violentmonkey remain unverified.

## v0.3.0 (2026-12-27)

- **Everything else** shows up to 12 loaded uploads at a time in four columns, newest first where the source exposes recognizable publish ages. The arrows or Left and Right keys within the section page through loaded uploads. **Load older videos** still fetches another batch only on click.
- **Clear page** dismisses exactly the videos shown on the current Everything else page. Undo restores those IDs as a group and returns to their page. Individual dismissals and page clears use the same local list of unique video IDs. Clearing 10,000 distinct videos would use about 140 KB of serialized text for the list. The action stores no titles or thumbnails and sends no YouTube request.
- Firefox fixtures verify the layout, keyboard paging, the last partial page, exact dismissal and Undo boundaries, and persistence. The saved Firefox test session was signed out during the live check.

## v0.2.1 (2026-12-27)

- Named sections remain horizontal rows. **Everything else** appears beneath them as a responsive grid that wraps onto additional rows.
- All 36 YouTube Firefox fixture tests passed. The layout test checks horizontal scrolling for a named section and vertical wrapping for Everything else. Inspected both together in a dark-mode fixture. The saved live test session was signed out, so the layout was verified in fixtures.

## v0.2.0 (2026-12-27)

- Each section is one horizontal row with a clearly visible heading. Scroll directly or use the arrow buttons that appear when the row overflows. Titles, channels, and time labels use explicit light and dark colors.
- Removed **All subscriptions** and **YouTube view** from the header. The thumbnail’s **More actions** menu holds **Choose sections** and **Open channel**.
- The thumbnail’s ✕ dismisses that video from all custom sections. Dismissals are saved by video ID under the browser account slot, persist on reload, and keep the channel’s other videos eligible. The dismissal notice offers Undo. Dismissal and Undo make no YouTube requests.
- The clock saves to YouTube’s **Watch Later** playlist. A click makes one playlist edit request. The script confirms success from YouTube and offers manual retry after failure.
- Firefox fixtures verify legibility with YouTube’s dark flag and conflicting inherited colors, an overflowing nine-video row, section navigation, save success and retry, and dismissal across sections and older batches. The signed-in test session was unavailable during live verification.

## v0.1.0 (2026-12-27)

- The custom Subscriptions view groups videos into sections the user names and orders. **Edit sections** adds, renames, reorders, and removes sections. The ⊕ on a video card assigns its channel to existing sections or creates a new one.
- **Title contains** is an optional case-insensitive substring filter for a section. A channel can appear in more than one section. Unassigned channels go in **Everything else**, which can be turned off in **Edit sections**. Filtered uploads from assigned channels stay hidden.
- The view deduplicates videos across YouTube's shelves. Cards with recognizable English relative publish times are sorted newest first within each section. Cards without a recognizable time follow in feed order.
- **All subscriptions** opens YouTube's channel management page. **YouTube view** switches back to the native feed and its original card menus for the current page. **Use custom sections** switches back.
- Settings live in YouTube local storage under the browser's YouTube account slot. The script does not add or remove any subscriptions.
- Initial cards come from the feed data or rendered cards YouTube has already loaded. **Load older videos** sends one read-only browse request using a continuation supplied by YouTube. The button appears when there is a continuation available. There is no script-driven prefetch, polling, or automatic retry.
- Firefox fixtures verify document-start mounting, SPA navigation, both card data shapes and the rendered fallback, deduplication, section edits and persistence, title filtering, the original feed switch, and one request per paging click including manual retry. Reviewed the rendered feed and editor in Firefox.
- The live Subscriptions route preserved YouTube's signed-out view. The dedicated test session was signed out after consent, so signed-in feed data, live paging, and Violentmonkey installation are unverified.

## 2026-12-27, v0.6.1

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/subscription-sections.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

Firefox fixtures passed for section management, paging and video actions. Signed-in YouTube and Violentmonkey installation were not rechecked for this release.
