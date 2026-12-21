# Public Userscripts

Browser userscripts shared by Aayush Kucheria. Install [Violentmonkey](https://violentmonkey.github.io/get-it/) to use them.

## Install

| Script | What it does | Version |
| --- | --- | --- |
| [Install Structure Notes for Google Docs](https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/structure-notes.user.js) | Turns pasted notes into an editable draft for a purpose you describe, using Chrome’s on-device model. | 0.2.0 |

Confirm the install in Violentmonkey, then reload Google Docs. Open **Structure notes**, paste your notes, and describe what you want to make in your own words or start with an editable example. Choose **Structure with AI**, then review and copy the draft. **Group by line** is available for sorting pre-labeled notes without the model.

If the panel is missing, open `chrome://extensions`, choose **Details** for Violentmonkey, and enable **Allow User Scripts**. Then reload Google Docs. [Chrome extension documentation](https://developer.chrome.com/docs/extensions/reference/api/userScripts/#chrome_versions_138_and_newer_allow_user_scripts_toggle)

Tested in desktop Chrome. The AI option depends on Chrome’s on-device model and may need a first-run download. Both modes run on your device and require no API key.

With automatic updates enabled, Violentmonkey checks the published script at your configured interval. When the published `@version` is higher, it can install the new version. To check sooner, use the update control in the Violentmonkey dashboard. [Violentmonkey metadata reference](https://violentmonkey.github.io/api/metadata-block/#downloadurl)

## Publish a script

Save the first release as `scripts/<name>.user.js` and add it to the install list above. Use this raw URL for the install link and both metadata fields:

```js
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/<name>.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/<name>.user.js
```

Replace `<name>` with the actual filename stem. Keep the URL, `@name`, and `@namespace` stable across releases. To publish an update, increase `@version` and push the revised script to `main`. Friends can keep using the install link you originally shared.
