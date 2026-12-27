# ChatGPT Side Threads (ev-chatgpt)

Status: v0.2.2. See the dated verification notes below.

Select text in a ChatGPT reply → a bubble asks a question → a side panel opens a real ChatGPT chat in an iframe, pre-filled with the passage, the full reply and the question. Threads show as highlights (CSS Custom Highlight API) and reopen on click. Messages can be pinned and jumped back to from the top-right launcher. State lives in `localStorage` (`ct-threads:v1`, `ct-panel-w`), shared by the page and panel frame because both are same-origin.

## Known issues

- None open. (The 2026-11-19 report "Chrome, logged in: doesn't work" is fixed in 0.2.1, see below.)

## 2026-11-19, v0.2.1 (fix: logged-in ChatGPT)

Cause: the logged-in page uses different markup than the logged-out one, so the old selectors found nothing.

Changes:
- **Markup**: messages are `[data-chatgpt-search-unit-key][data-chatgpt-search-message-ids]` units whose key ends in `:user` or `:assistant`; reply text is `[data-markdown-text-style="assistant-message"]`; composer is `div[contenteditable][data-composer-markdown]`; send is `button[aria-label="Send"]`.
- **Layout**: with the panel open, `html.ct-open #root > *` gets `width:auto; min-width:0; max-width:100%` (the app shell stayed viewport-wide and the panel covered the chat and composer). Reverted under 900px like the body margin.
- **Pin button**: the logged-in left gutter is ~46px, too small for "📌 Pin". It now tries the full label in the gutter, then a compact icon-only "📌" in the gutter (title and aria-label say Pin/Unpin), and only then sits just above the content's top-right corner. It never covers the reply text, so drag-selecting from a line start still works.
- **Bubble**: placed below the selection (above only if there is no room), because ChatGPT's own "Ask ChatGPT" popup appears above the selection.
- **Panel frame**: `main header` is hidden in the iframe (sidebar toggle, new chat, Upgrade, share). The frame has no `#page-header` or test ids logged in, so the semantic `header` element is the robust hook.

Verified live (real Chrome, logged-in test account, "Explain Blue Sky" chat, script injected by Playwright via `tools/real-chrome.cjs`): launcher counts, pin hover/toggle/persist across reload, drag-select bubble, submit opens the panel and the frame seeds and sends, thread gets a url, reply column and composer end left of the panel, active highlight exists, closing restores layout. Not verified: through a userscript manager (grants, sandbox, `@match`, injection timing), Firefox/Zen, logged-out after these edits, dark mode.

## Notes

- `@namespace aayush.world` is kept so an already-installed copy keeps updating in place.

## 2026-12-27, v0.2.2

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/ev-chatgpt.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

A desktop Chrome fixture exercised the launcher, pin action and persistence. The signed-in side-thread flow and Violentmonkey installation were not rechecked for this release.
