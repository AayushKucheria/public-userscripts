# Clean Watch Page

Status: v0.2.2. See the dated verification notes below.

- **Removed:** recommendations (right column and the narrow-layout copy under the video), the Join button, merch/ticket/shopping shelves, and end-of-video suggestions (end screen grid, creator end cards, autoplay countdown, fullscreen suggestion grid). The user wants discovery designed separately.
- **Layout left to YouTube (v0.2.0):** only the recommendation list is hidden; the right column and YouTube's own player sizing stay as-is, so the playlist queue and transcript/chapter panels work normally. v0.1.0 hid the whole column, re-centered the page, and capped the player width; the user found that clunky.
- **Comments:** hidden behind "Show comments" (and "Hide comments") and reset to hidden on each new video. YouTube only loads comments once they're visible, so they aren't fetched until asked for (live: 20 threads loaded after clicking).
- **Fullscreen (v0.2.1):** only `.ytp-fullscreen-grid` is hidden. v0.2.0 also hid `.ytp-fullscreen-grid-peeking`, but YouTube puts that class on the player itself in fullscreen, so the player collapsed and the video rendered small and blurry (black in headless).
- CSS plus one button. No requests.
- **Not handled:** autoplay still advances to YouTube's next pick when a video ends. A possible follow-up is turning off autoplay.

## 2026-12-27, v0.2.2

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/clean-watch.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

Firefox fixtures passed for the watch page and its comment control. The live watch page and Violentmonkey installation were not rechecked for this release.
