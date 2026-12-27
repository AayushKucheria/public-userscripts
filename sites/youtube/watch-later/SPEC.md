# Watch Later home feed

Status: v0.8.1. See the dated verification notes below.

## Test account session

- User chose a separate Google test account and completed sign-in through regular Zen using `profiles/youtube-zen-test/`.
- Google rejected direct sign-in through the Playwright Firefox browser. Regular Zen sign-in succeeded.
- Confirmed by measurement: a fresh automated Firefox context loaded YouTube cookies from `.auth/youtube-test.json`, reported `LOGGED_IN: true`, and rendered 17 Watch Later cards. No removal was performed.
- The saved state contains only YouTube-domain cookies, is excluded from Git, and has owner-only file permissions. It remains sensitive session data and may expire.
- The active Zen cookie database was locked. A temporary local snapshot of the database and write-ahead log passed SQLite integrity checking before cookie extraction; the snapshot was deleted afterward. Cookie expiry values were capped at the browser automation timestamp limit.

## Requested behavior

- Target YouTube desktop in Zen Browser (Firefox).
- Userscript manager: Violentmonkey, confirmed by the user. Reusable authentication procedure: [browser authentication notes](../../../docs/browser-auth.md).
- Preserve the familiar homepage layout, showing shuffled Watch Later videos in the main video grid.
- Put a clearly labeled “Remove from Watch Later” button on each card. Successful removal updates the actual playlist and removes the card.
- Focus this version on Watch Later; mixing in recommendations is deferred.

## Proposed details

- Show a random batch of 12 from the first Watch Later page (one request per home visit, like opening the playlist). "Show more" replaces the batch with unseen videos; only when loaded videos run out does it fetch one more page. Randomness covers loaded pages only, by design (see AGENTS.md "Behave like a person"). Superseded: shuffling the complete list (crawled every page at load; user flagged it as bot-like on 2026-10-17). Preserve order and scroll position when returning from a video through in-page navigation (cards dispatch YouTube's own `yt-navigate`).
- Preserve thumbnails, titles, channel names, durations, and ordinary video links where source data provides them.
- Disable a remove button while its request runs. Hide the card only after confirmed success; show an inline retryable error on failure.
- Provide explicit signed-out, empty, loading, and failed states. Limit replacement to the homepage.
- Keep account-specific data in memory and clear it on account changes. No external service is proposed.
- Log load, Show more page fetch, and removal phase boundaries with elapsed times in the browser console; exclude credentials and playlist contents. This userscript has no server.

## Evidence and unresolved access

- Confirmed by measurement: repository inspection found existing Twitter work and a shared Playwright config, with Firefox and Chromium projects. YouTube work is new.
- Confirmed by measurement: an initially signed-out Playwright Firefox context reached the live Watch Later URL on 2026-10-17 and showed “Sign in” and “The playlist does not exist.” Subsequent session import verified authenticated access to 17 video cards; removal remains unverified.
- Confirmed from official documentation: the public YouTube Data API lists `watchLaterNotAccessible`; it cannot supply this playlist. Source: https://developers.google.com/youtube/data/docs/playlistItems/list?hl=en
- Hypothesis: the signed-in website's own playlist data and actions can support loading, pagination, and removal from a userscript. Verify against the authenticated website before committing to an adapter.
- Firefox launch, authenticated live navigation, and manual Zen sign-in succeeded. Script compatibility and Violentmonkey execution remain untested.
- The test account rendered 17 video cards. Full playlist pagination and the user's eventual main-account playlist size remain unverified.

## Implementation notes (measured 2026-10-17)

- Load: GET `/playlist?list=WL`, parse `ytInitialData`. On "Show more" only, follow one `continuationCommand.token` via POST `/youtubei/v1/browse`. Live titles/bylines use `runs`, not `simpleText`.
- Remove: POST `/youtubei/v1/browse/edit_playlist` with `{playlistId:'WL', actions:[{action:'ACTION_REMOVE_VIDEO', setVideoId}]}` and a `SAPISIDHASH` Authorization header; success is `status: STATUS_SUCCEEDED`. Verified live, then the video was re-added with `ACTION_ADD_VIDEO`.
- Layout: `#wl-feed` must stretch inside flex `ytd-browse`; the masthead's frosted band covers ~56px below it, so the feed has 80px top padding. YouTube's inline `ytd-video-preview` and the chip bar are hidden while the feed is active.

## Randomness research (measured 2026-10-18)

User asked for a uniform pick across the whole list instead of the newest ~100. Read-only, single-request options all failed:

- **Sort order is a write.** The playlist "Sort" menu sends `edit_playlist` `ACTION_SET_PLAYLIST_VIDEO_ORDER` (0 manual, 1 added newest, 2 added oldest, 3 popular, 4 published newest, 5 published oldest). It changes the account's saved order, so per-visit random sort is off the table (AGENTS.md: mutations only on direct click).
- **Shuffle is not server-side.** The playlist page's `shufflePlayButton` picks a start video; on an 826-video playlist it landed at positions 24–70 across 4 loads, i.e. within the first ~100. `/next` returns ~99 videos around it in normal order.
- **Window by index doesn't work.** `/next` with `playlistId` + `index` ignores the index without a matching `videoId`, and snaps to the real position of any `videoId` given.
- Remaining option, not built (user declined for now): cache one extra page per home visit until the whole list is known, then sample uniformly.

## Watched videos

`playlistVideoRenderer.thumbnailOverlays[].thumbnailOverlayResumePlaybackRenderer.percentDurationWatched` is present for watched videos. v0.3.0 hid ≥90% videos; the user reversed that on 2026-10-18: watched videos are shown normally with YouTube's red progress bar. The data stays available for future use.

## v0.4.0 — My Collection (decided 2026-10-18)

- **Daily batch, like bazaar.aayush.world:** the first home visit of the day (local midnight boundary) re-sorts Watch Later to a random order (`ACTION_SET_PLAYLIST_VIDEO_ORDER` 1–5), loads its first page, and loads one random Home Mix source. It deals 8 Watch Later + 4 Home Mix videos into one grid with no source labels. The batch is stored and reused all day with zero requests; "Show more" deals from what's loaded and fetches one more Watch Later page only when that runs out.
- **Approved exception to the no-bot rule:** the daily re-sort changes the account's saved Watch Later order without a click. The user has no manual order they care about and approved once per day.
- **Home Mix:** an "Add to Home Mix" / "Remove from Home Mix" toggle in the channel header (next to Subscribe) and the playlist header. Sources:
  - Channels: `/channel/<id>/videos`, then a random Latest/Popular/Oldest chip (read-only continuation).
  - Your own playlists: `playlistVideoRenderer` with a remove action, so cards get "Remove from playlist".
  - Other people's playlists: `lockupViewModel`, so cards get "Save to Watch Later".
  - Every Home Mix card also gets "Remove channel/playlist from Home Mix". Nothing is hidden or remembered locally beyond the source list.
- **⚠ Storage flag:** the Home Mix list and the day's batch live in youtube.com `localStorage` (keys `wl-feed:*`) in Zen only, and don't sync to other browsers. The user accepted this because they use YouTube only on their laptop. Clearing YouTube's site data clears them.
- **Regression note (2026-10-18):** v0.4.0 used `@grant GM_getValue/GM_setValue` and did not run in the user's Violentmonkey; v0.2.0 (`@inject-into page`, `@grant none`) did. v0.4.2 returns to that exact metadata. Playwright page injection can't catch this class of bug, and Violentmonkey's install page isn't reachable from automation, so the manager install must be confirmed by the user.
- **One-click save:** a "+ Watch later" button on the thumbnail of YouTube's own video cards (`yt-lockup-view-model`, `ytd-video-renderer`, legacy grid/compact renderers), skipping playlist lockups. It sends one `ACTION_ADD_VIDEO` per click; adding twice doesn't duplicate (measured). YouTube has its own hover-only Watch Later button in the same spot.
- **Verified live (test account):**
  - The first visit made 3 requests (sort, WL page, one source); the reload made 0.
  - Each source type produced the right buttons. "Remove from playlist" really removed a video from a private test playlist (created and deleted for the test).
  - Subscriptions showed 86 save buttons; saving didn't navigate.
  - Channel and playlist header buttons were inspected visually.

## v0.5.0 — layout and button fixes (2026-10-18)

- **Show more** sits at the far right of the "My Collection" heading row. It deals the next batch from what's already loaded (see above), so it stays.
- **Card actions are corner icons on hover** instead of text buttons under the title (the buttons' heights varied with 1- vs 2-line titles). ✕ removes from Watch Later (or from your own Home Mix playlist), a clock saves other people's videos to Watch Later, and a ⊘ removes the card's channel/playlist from Home Mix. Each has a tooltip.
- **Save button vs. YouTube's hover preview:** the preview player is mounted under `ytd-app`, outside the card. On search results it covered our thumbnail button completely, because the results sit in their own stacking context (`ytd-search` has `z-index: 0`). The preview now gets its own "+ Watch later" button in the same corner. It reads the preview's current video when clicked, because YouTube reuses one preview element for every card. Saved state is shared with the card underneath.
- **Preview controls tidied:** mute stays and moves below our button; the subtitles button is hidden; `disablePictureInPicture` is set on preview videos, which removes Firefox's picture-in-picture toggle. (Playwright's Firefox doesn't draw that toggle, so its removal is unverified.)
- **"+ Home Mix" chip on playlist cards** (e.g. `/feed/playlists`, and anywhere else a playlist card appears): shows on hover, stays visible once the playlist is in the mix. Watch Later, Liked videos and auto-generated mixes (`RD…`) are skipped.
- **Live check (test account):** subscriptions and search hover showed our button on the preview with mute below it, CC hidden, and PiP disabled. A Playlists-page chip toggled a playlist in and out of Home Mix without navigating. The home grid showed the hover ✕ with its tooltip and Show more at the far right. No saves or removals were sent live in this round.

## v0.5.1 — hover previews (2026-10-18)

- **Bug:** on playlist cards, YouTube's preview plays the playlist's first video, and v0.5.0 gave that preview a "+ Watch later" button that covered the "+ Home Mix" chip and would have saved only that first video. Previews of playlist cards (`list=` in the preview link) now get no button.
- **User wants no hover previews anywhere.** YouTube's own account setting does this at the source: Settings → Playback and performance → "Video previews" off. Measured on the test account: no preview and 0 googlevideo requests on hover on Subscriptions, the Playlists tab and Search (setting restored afterwards). Script alternatives were worse: blocking hover events on thumbnails didn't stop previews, and hiding the preview with CSS would still stream video in the background.

## v0.6.0 — rely on YouTube's own Watch Later button (2026-10-18)

- **Removed our "+ Watch later" button** from video cards and hover previews. With video previews turned off (user did this in YouTube settings), YouTube shows its own hover Watch Later and Add to queue buttons in the same corner, so ours was a duplicate.
- **Can't make YouTube's button permanent:** its `yt-thumbnail-hover-overlay-toggle-actions-view-model` is only created the first time a card is hovered. Measured live: 1 of 86 Subscriptions cards had it, 0 on a channel page and on Search. Faking hovers on every card to make YouTube build them would be bot-like, so it stays hover-only.
- **Playlist cards:** the "+ Home Mix" chip is always visible, and the hover "Play all" overlay (`thumbnail-hover-overlay-view-model` inside `yt-collection-thumbnail-view-model`) is hidden.
- **Video previews setting is per browser:** it's stored in YouTube's cookies, not on the account, so a fresh Playwright context from `.auth/youtube-test.json` starts with previews on. Live checks switch it off first.
- **Live check:** 7 chips visible on the test account's Playlists tab without hovering; no "Play all" on hover; no script buttons on Subscriptions.

## v0.7.0 — Delete / Remove from library on the Playlists tab (2026-10-18)

- On `/feed/playlists`, hovering a playlist shows a button in the thumbnail's top-left corner (Home Mix stays top-right):
  - **Delete** for your own playlists. Ownership comes from YouTube's own `deletePlaylistEndpoint` in `ytd-rich-item-renderer.data`. Sends `POST /youtubei/v1/playlist/delete {playlistId}`, the same request as YouTube's ⋮ → Delete.
  - **Remove from library** for playlists saved from other people. YouTube has no ⋮ menu for these on the Playlists tab; its playlist-page toggle sends `POST /youtubei/v1/like/removelike {target:{playlistId}, params}`. `params` is YouTube's removeLikeParams, protobuf `{1:{2:id}}` base64 + URL-encoded; ours matched the live value byte for byte.
  - Watch Later and Liked videos get no button.
- **Confirm step:** the first click arms it ("Click again to delete/remove", red). A second click within 4 s sends one request; moving the mouse away disarms it. On success the card hides and the playlist leaves Home Mix; on failure the card stays with "Failed. Retry".
- **Hover-only, on purpose:** unlike the Home Mix chip, it only shows on hover, because it's destructive.
- **Verified live (test account, throwaway items):** a private playlist created for the test was deleted with the button (200); a Numberphile playlist saved for the test was removed with the button (200). After a reload neither was in the library, and the library was otherwise unchanged.

## Viewing preferences for future iterations (2026-12-27)

- **My Collection** is the usual starting point. Videos around 20 minutes or longer are welcome there. Keep the satisfying one-click removal from Watch Later and the explicit “Show more” interaction.
- **Home Mix feedback:** add a way to dismiss one video from My Collection while keeping its channel or playlist in Home Mix. A candidate is a local dismissal remembered by video ID with a brief Undo action. Keep this distinct from removing a source or editing a playlist.
- **Subscriptions** are for keeping up with cricket and familiar personalities, with occasional film trailers and clips from familiar shows. Harsha Bhogle and Cricbuzz are regular draws. The Grade Cricketer and Flagrant Clips are draws in part because of the people and their chemistry. Interest varies by upload even within a favorite channel.
- **Mixed-output channels:** some trailer channels have enough worthwhile uploads to keep but add clutter. Consider an optional spotlight for favorite channels or a reversible per-channel filter on Subscriptions, such as a trailer-only view with a way to reveal other uploads. Work with the cards YouTube has loaded.
- **Subscriptions layout feedback:** replace YouTube’s “Latest” and “Most relevant” sections with sections the user can create, name, reorder, and populate with channels. Remove the per-section “Show more” buttons from the custom view. A favorite channel can go in a section like Cricket, and a title rule can admit trailers from mixed-output channels. An optional “Everything else” section and a single explicit load-more control are proposals to evaluate. Use the already-loaded feed as the starting point.
- **Subscription review:** for a channel that no longer earns a place in Subscriptions, save any promising individual videos to Watch Later, unsubscribe, and reconsider after watching. Use Watch Later for sampling and Home Mix for creators or playlists worth revisiting. Reserve subscriptions for channels whose new uploads are worth seeing regularly.
- **Discovery:** explore film craft and visual storytelling alongside cricket. The user cited Every Frame a Painting and Thomas Flight, plus curiosity about Interface Studies despite rarely feeling ready to start it. Other positive examples include 3Blue1Brown, Bon Appétit, The Strength Side, and India’s Got Latent Clips. Bring in adjacent topics and occasional surprises. Explore a bounded way to catch up on favorites alongside the longer collection without assuming the user wants fewer updates.

## v0.8.0 — Dismiss an individual Home Mix video (2026-12-27)

- The ✕ on a Home Mix card dismisses that video from My Collection. The channel or playlist stays in Home Mix. An owned playlist has a separate trash icon for removing the actual playlist entry.
- Dismissals are stored locally by video ID under the script’s existing account key. They apply across Home Mix sources and future batches. A Watch Later copy can still appear. The latest dismissal has an Undo button until another dismissal, a new daily batch, or a reload. Dismissing and undoing make no YouTube requests.
- **Firefox fixtures:** verified dismissal from channels and owned playlists, keyboard Undo, reload and next-day persistence, Show more, source retention, and Watch Later copies. Inspected hover controls and Undo in rendered Firefox fixtures. All 28 YouTube tests passed via `npm run test:firefox -- sites/youtube`.
- **Live:** the saved Firefox test session reached YouTube’s consent screen and reported signed out after consent. Signed-in dismissal and installation through Violentmonkey remain unverified.

## 2026-12-27, v0.8.1

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/watch-later.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

Firefox fixtures passed for My Collection, Home Mix and playlist actions. Signed-in YouTube and Violentmonkey installation were not rechecked for this release.
