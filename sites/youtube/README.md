# YouTube scripts

Independent scripts for YouTube. The first five start at `document-start`; Body Swap starts after the page loads. See each specification for which parts of the site it changes.

| Script | Install | Touches | Requests |
| --- | --- | --- | --- |
| [Watch Later Home Feed](watch-later/SPEC.md) | [0.8.1](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/watch-later.user.js) | Home page, channel and playlist headers, Playlists tab cards | First home visit of the day: re-sort Watch Later, one Watch Later page, one Home Mix source. Otherwise only on click. |
| [Subscription Sections](subscription-sections/SPEC.md) | [0.6.1](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/subscription-sections.user.js) | Recent uploads in horizontal sections and a three-column Everything else grid | Fetches one batch on demand. Saving or confirming unsubscribe acts on one item. Dismissal is local. |
| [Clean Watch Page](clean-watch/SPEC.md) | [0.2.2](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/clean-watch.user.js) | Watch page | None |
| [Hide Shorts](hide-shorts/SPEC.md) | [0.1.1](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/hide-shorts.user.js) | Everywhere Shorts appear | None |
| [Sidebar](sidebar/SPEC.md) | [0.1.1](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/sidebar.user.js) | Collapsed left sidebar | None |
| [YouTube Body Swap](body-swap/SPEC.md) | [0.2.0](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/youtube-body-swap.user.js) | Home feed | One search on a persona or topic click. |

Watch Later, Subscription Sections, and Sidebar use `@inject-into page` because they read YouTube's own element data.

## Live testing

Live checks use a separate Google test account, never the user's own. Its session is saved in `.auth/youtube-test.json`; see [browser auth notes](../../docs/browser-auth.md). The "Video previews" setting lives in a cookie, so fresh test contexts start with previews on; switch it off at `/account_playback` first when a check depends on it.

## Behavior notes worth knowing

- **My Collection:** the hover ✕ removes a Watch Later video or dismisses a single Home Mix video. Home Mix dismissals stay local to the browser and can be undone from the collection.
- **Subscription Sections:** a three-dot menu is available on every card. Channel actions appear when YouTube provides an identifiable channel.
- **Clearing videos:** use **Clear section** on a named row or **Clear page** in Everything else. Undo restores the latest batch.
- **Watch Later in Subscriptions:** saving clears the card from the feed. Subscription Sections also hides Watch Later videos already loaded by My Collection.
- **Hover preview vs. card buttons:** YouTube mounts its hover preview player outside the card. On search it paints over anything inside the card. With previews off this doesn't apply.
- **YouTube's own hover buttons** (Watch Later, Add to queue) are created on first hover, so CSS can't make them permanent.
- **Fullscreen:** YouTube puts `ytp-fullscreen-grid-peeking` on the player itself. Never hide that class.
