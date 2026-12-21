# Public Userscripts

Browser userscripts shared by Aayush Kucheria. Install [Violentmonkey](https://violentmonkey.github.io/get-it/) to use them.

## Install

The first script will be listed here when it is published. Open its install link in a browser with Violentmonkey enabled, then confirm the installation.

With automatic updates enabled, Violentmonkey checks the published script at your configured interval. When the published `@version` is higher, it can install the new version. To check sooner, use the update control in the Violentmonkey dashboard. [Violentmonkey metadata reference](https://violentmonkey.github.io/api/metadata-block/#downloadurl)

## Publish a script

Save the first release as `scripts/<name>.user.js` and add it to the install list above. Use this raw URL for the install link and both metadata fields:

```js
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/<name>.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/<name>.user.js
```

Replace `<name>` with the actual filename stem. Keep the URL, `@name`, and `@namespace` stable across releases. To publish an update, increase `@version` and push the revised script to `main`. Friends can keep using the install link you originally shared.
