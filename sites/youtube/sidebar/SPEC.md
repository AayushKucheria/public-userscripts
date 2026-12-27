# Sidebar

Status: v0.1.0, verified in Playwright Firefox (fixture + live test account, 2026-10-18). Violentmonkey install not yet verified.

- **Collapsed sidebar = Home, Subscriptions, Playlists.** "You" is turned into "Playlists" (`/feed/playlists`). Shorts is already hidden by Hide Shorts.
- **No hover pop-outs.** Hovering Subscriptions (or You) used to open a channel list / menu sheet. That sheet comes from each entry's `data.mouseEnterEndpoint` (`showSheetCommand`), so the script drops it.
- **How:** edits the entries' own `data`, so YouTube renders the icon (`PLAYLISTS_CAIRO`), label, active state and in-app navigation itself (`browseId: FEplaylist_aggregation`, measured from the You sheet's own Playlists item). Needs `@inject-into page` to reach element data. Re-applied whenever YouTube re-renders the sidebar. No requests.
- **Live check:** entries Home/Subscriptions/Playlists with native icons; hovering Subscriptions opened no sheet; clicking Playlists navigated in-app and marked it active.
- **Not handled:** the expanded sidebar (hamburger menu) is left as YouTube's, including its "You" section.
