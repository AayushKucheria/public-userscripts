// ==UserScript==
// @name         YouTube Sidebar
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.1.1
// @description  Collapsed sidebar: Home, Subscriptions, Playlists. Replaces "You" with Playlists and removes the hover pop-out menus.
// @match        https://www.youtube.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/sidebar.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/sidebar.user.js
// ==/UserScript==

(() => {
  'use strict';
  // Edits the collapsed sidebar's own entry data, so YouTube renders the icon, label and
  // in-app navigation itself. No requests.
  const PLAYLISTS = {
    navigationEndpoint: {
      commandMetadata: { webCommandMetadata: { url: '/feed/playlists', webPageType: 'WEB_PAGE_TYPE_BROWSE', rootVe: 6827, apiUrl: '/youtubei/v1/browse' } },
      browseEndpoint: { browseId: 'FEplaylist_aggregation' },
    },
    icon: { iconType: 'PLAYLISTS_CAIRO' },
    formattedTitle: { simpleText: 'Playlists' },
    accessibility: { accessibilityData: { label: 'Playlists' } },
    targetId: 'sb-playlists',
  };
  const url = (d) => d?.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url;

  function fix() {
    for (const entry of document.querySelectorAll('ytd-mini-guide-entry-renderer')) {
      const d = entry.data;
      if (!d) continue;
      if (url(d) === '/feed/you') entry.data = { ...d, ...PLAYLISTS, mouseEnterEndpoint: undefined, mouseLeaveEndpoint: undefined };
      // The hover pop-out (e.g. the Subscriptions channel list) comes from mouseEnterEndpoint.
      else if (d.mouseEnterEndpoint) entry.data = { ...d, mouseEnterEndpoint: undefined, mouseLeaveEndpoint: undefined };
    }
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fix(); });
  };
  for (const ev of ['yt-navigate-finish', 'yt-page-data-updated', 'DOMContentLoaded']) document.addEventListener(ev, schedule);
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  schedule();
})();
