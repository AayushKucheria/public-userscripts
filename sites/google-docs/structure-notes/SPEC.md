# Structure Notes for Google Docs

## 0.2.0 · 2026-12-21

Describe the intended output in **What do you want to make from these notes?** Type a request or start from an editable example for a checklist, a message, or a blog outline. Requests can specify the audience and purpose. Edit the request and generate again from the same notes to try another structure.

**Structure with AI** sends the pasted notes and request as separate fields in one call to Chrome’s on-device model. The prompt asks for the requested artifact, preserves uncertainty, and leaves missing details open. **Group by line** remains available as a model-free fallback and does not use the request.

Chrome fixtures passed for using an example, editing a request, submitting two requests with the same notes, rendering the returned drafts, cancellation, and model-free grouping. The model was stubbed. The shared Chrome profile redirected Docs to sign-in. Native model output and the Violentmonkey update for this release were not tested.

## 0.1.1 · 2026-12-21

Check the Prompt API’s availability when opening the panel. When Chrome reports the model is unavailable for the requested language, disable the AI action and keep basic grouping available.

## 0.1.0 · 2026-12-21

Chrome desktop and Violentmonkey. Open **Structure notes** from a Google Docs editor, paste an excerpt, choose a structuring method, edit the draft, and copy it for sharing. The script never writes to the original document. Notes and drafts live in the panel for the current page and are cleared on reload.

**Structure with AI** uses Chrome’s on-device Prompt API for English drafts. Chrome may download the model on the first run. Availability depends on Chrome version, device and browser settings. Drafts can group updates, decisions, action items, and open questions while preserving details. Review the draft before sharing.

**Group by line** works without a model. It groups whole lines using explicit labels such as “Decision:” or “Todo:” and trailing question marks. Other lines go under Updates. Longer excerpts can be grouped without running the model.

The userscript makes no network requests and uses no API key. Model downloads are managed by Chrome. Copying is initiated by a click and falls back to selecting the draft for keyboard copying.

Install from the [public raw script URL](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/structure-notes.user.js) and reload Google Docs. The explicit update and download URLs point to that same file. Each release bumps `@version`.

Fixture verification in Chrome desktop covers the full panel flow, clipboard, line grouping, unchanged source, and cancellation with a stubbed Prompt API.

### Verification

- `npm run test:chromium -- sites/google-docs` uses installed Google Chrome for the three fixtures. They cover Trusted Types enforcement, line grouping, clipboard, the editable and reusable draft, the unavailable-model state, and cancellation with a stubbed Prompt API.
- `REAL_CHROME=1 npx playwright test --project=chromium --workers=1 sites/google-docs/structure-notes/tests/structure-notes.live-chrome.spec.cjs` with `STRUCTURE_NOTES_TEST_DOC` set to an accessible editor page verified live paste, grouping and clipboard copy in the shared Chrome test profile. The screenshot showed the panel alongside the real editor.
- Chrome 159 with the official Violentmonkey 2.50.0 MV3 release installed 0.1.0 from GitHub, accepted 0.1.1 through Violentmonkey’s manual update command, then ran the updated script on the live editor. Chrome reported the model unavailable in that environment. The updated script disabled AI and basic grouping produced a draft. Successful live inference remains unverified.
- Other browsers were outside the requested coverage.
