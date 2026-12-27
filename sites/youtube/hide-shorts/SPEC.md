# Hide Shorts

Status: v0.1.1. See the dated verification notes below.

- Hides Shorts everywhere on youtube.com desktop: sidebar entry (expanded and collapsed), home/subscriptions Shorts shelves, search Shorts grid and channel-card Shorts, individual Shorts in video lists (subscriptions, history, search, watch sidebar), and the channel "Shorts" tab.
- CSS only (`:has()` selectors injected at document-start). No requests, no DOM rewriting, so it is invisible to YouTube's servers and covers SPA navigation and infinite scroll automatically.
- Matches `/shorts` links and Shorts components, not text, so it works in any UI language. Exception: the expanded-sidebar fallback `a[title="Shorts"]` is English-only.
- Not handled: the "Shorts" filter chip in search, and opening a `/shorts/<id>` URL directly (still plays in the Shorts player; a redirect to `/watch?v=<id>` is a possible follow-up).

Live check: zero visible Shorts links on `/`, `/feed/subscriptions`, `/results?search_query=numberphile`, `/@Numberphile`, `/feed/you` at 1440px and with the collapsed sidebar at 1200px, with normal video links still visible.

## 2026-12-27, v0.1.1

First [public install](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/hide-shorts.user.js) through GitHub. Added the stable update URL and bumped the version for existing manual installs.

Firefox fixtures passed for Shorts visibility and in-page navigation. Violentmonkey installation was not rechecked for this release.
