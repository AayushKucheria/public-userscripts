# Handoff — 2026-12-27

## Known issues and verification limits

- All 14 scripts have public GitHub install URLs. The 12 scripts already installed in Zen were migrated in place and their source, URLs, IDs, and enabled states were verified. Structure Notes and X Places were absent from Zen. Everyday Chrome was verified read-only in a separate connection.
- Unit checks and 72 Firefox tests passed. The newest feed scripts were checked in fixtures. Live Hacker News opened the landscape canvas. The per-script specs record remaining live coverage gaps.
- The npm audit flagged one high-severity advisory in the development dependency `parse5`. The production-only audit reported zero advisories.

## Next logical step

On the next requested preview, use the [browser workflow](docs/browser-auth.md#preview-with-violentmonkey) to verify switching to a development copy, running it in the target tab, and restoring the stable installation.
