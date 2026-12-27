# Save to Charaiveti

Status: v0.1.1. See the dated verification notes below.

A small floating button on every site sends the current page to Charaiveti (`https://tasks.aayush.world`, one `ORIGIN` constant), either to Inbox or to Opportunities (jobs, fellowships, grants; the server then reads them).

## Behavior

- **Idle:** one 28px cream (#faf6ef) circle with a green (#2d6b3a) inbox icon, 12px from the top-right, 55% opacity. Hover or keyboard focus reveals two pills, **Inbox** and **Opportunities**, opening toward the page (to the right when the button sits in the left half). Clicking the bare circle saves to Inbox.
- **Feedback:** spinner while saving → tick plus "Saved to Inbox" / "Added to Opportunities" for 1.5s → idle. On error: a coral dot whose tooltip (and hover label) shows the message; clicking it retries with the same id.
- **Signed out (401):** opens `/capture#url=…&title=…&text=…&id=…` in an active tab (same id); the app's login keeps the fragment and saves to Inbox. Message: "Sign in to finish saving", or for Opportunities "Saved to Inbox after sign-in. Move it to Opportunities there." (shown 4s).
- **Captured:** `location.href`, `document.title` (trimmed, ≤1000 chars), selected text (≤10000). The selection is snapshotted on mouseenter/pointerdown/focusin of the widget, because clicking can clear it.
- **Drag** anywhere (4px threshold; a drag never saves). Position is stored per hostname as distance from the top-right corner and clamped to the viewport on resize (the stored value is kept, so it returns when the window grows).
- **Hidden** in fullscreen. **Menu commands:** Hide/Show button on this site (per hostname), Reset button position, Save this page to Inbox, Save this page to Opportunities. Menu saves work while the button is hidden; the button appears only for the duration of the feedback.
- **Isolation:** closed Shadow DOM inside a `<charaiveti-save>` host with inline `all: initial`, `position: fixed` and `z-index: 2147483647` set `!important`. Styles go through a constructed stylesheet (not blocked by page CSP), falling back to `<style>`. DOM is built without `innerHTML` (Trusted Types sites).
- **Accessibility:** real `<button>`s with `aria-label`s, visible focus ring, `role=status` live region, transitions off under `prefers-reduced-motion`.

## API

All via `GM_xmlhttpRequest`, cookies left on (default), `Content-Type: application/json`.

1. Inbox: `POST /api/capture {id, url, title, text}` → 201/200.
2. Opportunities: step 1, then `POST /api/opportunities/from-inbox {ids:[id]}` → 200.
- Both steps are idempotent per id (checked in the server code: `capture_receipts` and `opportunity_origins`), so a retry repeats both with the same payload. Any 2xx counts as success.
- 400/409 show the server's `{error}`; no response or timeout (20s) shows "Couldn’t reach Charaiveti".
- id is `crypto.randomUUID()`, or a v4 UUID from `crypto.getRandomValues` on plain-http pages where `randomUUID` doesn't exist.

Traffic: one request (two for Opportunities) per click, nothing in the background, no page content beyond URL, title and selection.

## Decisions

- **Added `@grant GM_unregisterMenuCommand`** (not in the original brief) so the Hide/Show command can relabel itself without a reload.
- **Re-attaches if removed.** Greenhouse's job board throws React hydration errors on its own (6 on a plain load, measured 2026-10-22) and recovers by re-rendering the whole document, which dropped the button. A MutationObserver on `<html>`'s direct children only puts it back.
- Runtime guards duplicate `@noframes` and `@exclude` (top frame only, not on the Charaiveti origin), so the behavior is testable without the manager.

## Verification (2026-10-22)

- `npm run test:chromium -- sites/charaiveti` and `npm run test:firefox -- sites/charaiveti`: 16 fixture tests each, all pass. They cover request bodies and headers, the selection snapshot (with a page that clears selection on mousedown), Opportunities' two calls with one id, 409/400/network errors and retry with the same id, the 401 tab URL and messages, drag/persist/clamp/flip, per-host storage, menu commands while hidden, keyboard and focus ring, fullscreen, iframes and the Charaiveti origin, plain-http ids, hostile page CSS on a dark page under a strict CSP, document re-render, and reduced motion.
- `LIVE=1 npx playwright test sites/charaiveti/save-button/tests/live.spec.cjs`: renders at 28px, 12px from the top-right, on top of the page, with hover and done states screenshot-checked, on GitHub (dark), Greenhouse, Ashby and LinkedIn Jobs in both browsers.
- Server contract was read from the Charaiveti source (`server/opportunities.ts`, `server/auth.ts`, `src/views/Capture.tsx`); an unauthenticated `POST /api/capture` returned `401 {"error":"Sign in required."}`.

**Not verified:** Violentmonkey install, grants and `@connect`; whether Violentmonkey's `GM_xmlhttpRequest` sends the `SameSite=Lax` `charaiveti_session` cookie in Zen and in Chrome; real captures appearing in `/inbox` and `/opportunities` ("Reading details"); no duplicates on a real retry. If the cookie isn't sent in a browser, every click opens the sign-in tab even when signed in. Nothing is lost in that case, but it means switching that browser to the fallback flow.

On GitHub the default position overlaps the page's top-right header icon; drag it once and the position sticks for that site.

## 2026-12-27, v0.1.1

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/save-to-charaiveti.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

Firefox fixtures passed with the backend and userscript APIs stubbed. Signed-in capture against the configured backend and Violentmonkey installation remain unverified.
