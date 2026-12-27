# Watch Later feed plan

1. Use Zen/Firefox with Violentmonkey, as confirmed by the user. Reuse `.auth/youtube-test.json` following [browser authentication notes](../../../docs/browser-auth.md). Confirm full playlist size and shuffle preference; ask for interactive sign-in only when saved authentication no longer works.
2. Measure signed-in Watch Later data, pagination, and removal controls. Capture response shapes without credentials or personal playlist content in committed files. Confirm the approach in SPEC.md or record the access blocker.
3. Create an interactive homepage prototype under `sites/youtube/prototypes/`, covering the grid, Shuffle, removal, loading, and error states. Review the concrete design with the user before production implementation, as required by the ship and prototype skills.
4. Write failing regression tests under `sites/youtube/tests/` before implementing the userscript. Cover early document execution, full-list pagination, duplicate prevention, shuffle membership, return navigation, dynamic DOM replacement, account changes, successful removal persistence, failed removal, repeated clicks, signed-out and empty states, and unaffected non-home routes. Use controlled fixtures for repeatable cases.
5. Implement the verified website adapter and homepage UI. Loading and removal must emit console phase logs with elapsed times and visible progress. Test delayed responses, retry behavior, and cancellation when navigating away.
6. Run `npm run test:firefox -- sites/youtube`. Add any unit suite to root `test:unit` and run it. Inspect rendered screenshots; retain screenshots and traces on failures. Verify authenticated live loading and an explicitly selected removal, then verify persistence by reloading Watch Later.
7. Verify installation and execution through the selected actual userscript manager, including metadata matching, sandbox access, grants, and injection timing. Report Firefox results separately from actual Zen and manager coverage. Provide the installable script and concise instructions.

## Checks completed

- Authenticated access verified: a fresh Playwright Firefox context using `.auth/youtube-test.json` reported signed-in status and rendered 17 Watch Later cards. Google sign-in itself was completed manually in a dedicated regular Zen profile after automated-browser sign-in was rejected.

- Read `AGENTS.md`, `package.json`, `playwright.config.cjs`, and the site file listing.
- Ran two Node scripts using Playwright Firefox and the repository's Firefox launch settings. The first observed YouTube consent; the second rejected optional cookies and reached signed-out Watch Later.
- Checked official YouTube API documentation. Authenticated website integration remains a hypothesis; no userscript behavior tests have run yet.

- 2026-10-17: Implemented `watch-later.user.js`. `npm run test:firefox -- sites/youtube`: 7/7 fixture tests pass. Live Firefox with `.auth/youtube-test.json`: 17 cards, recommendations hidden, SPA watch→back keeps order without reload, removal persisted on the real playlist (video re-added afterward). Light theme screenshot inspected; dark theme not visually checked (test account uses light). Violentmonkey installation pending: MCP bridge not connected.
- 2026-10-17 v0.2.0: Replaced full-list crawl with batch-on-demand after user feedback. Fixture tests 7/7 assert one playlist request per load and at most one continuation per Show more. Live: 1 request on home load, 12 cards, Show more gave the other 5 with no request.
