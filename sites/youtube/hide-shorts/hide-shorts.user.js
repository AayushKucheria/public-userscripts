// ==UserScript==
// @name         YouTube Hide Shorts
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.1.1
// @description  Hides YouTube Shorts everywhere: sidebar entry, home/subscriptions shelves, search results, channel tab, and history.
// @match        https://www.youtube.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/hide-shorts.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/hide-shorts.user.js
// ==/UserScript==

(() => {
  'use strict';
  // CSS only: no requests, no DOM rewriting. Matches on /shorts links and Shorts
  // components rather than visible text, so it works in any UI language.
  const SHORTS = 'a[href^="/shorts"]';
  const selectors = [
    // Sidebar (expanded and collapsed)
    `ytd-guide-entry-renderer:has(${SHORTS})`,
    `ytd-mini-guide-entry-renderer:has(${SHORTS})`,
    'ytd-guide-entry-renderer:has(a[title="Shorts"])',
    'ytd-mini-guide-entry-renderer:has(a[title="Shorts"])',
    // Home and subscriptions shelves
    'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
    'ytd-rich-shelf-renderer[is-shorts]',
    'ytd-reel-shelf-renderer',
    // Search results grid and channel-card shelves
    'grid-shelf-view-model:has(ytm-shorts-lockup-view-model)',
    'ytm-shorts-lockup-view-model-v2',
    'ytm-shorts-lockup-view-model',
    // Individual Shorts mixed into ordinary video lists (subscriptions, history, search, watch sidebar)
    `ytd-rich-item-renderer:has(${SHORTS})`,
    `ytd-video-renderer:has(${SHORTS})`,
    `ytd-grid-video-renderer:has(${SHORTS})`,
    `ytd-compact-video-renderer:has(${SHORTS})`,
    `yt-lockup-view-model:has(${SHORTS})`,
    // Channel page tab
    'yt-tab-shape[tab-title="Shorts"]',
  ];
  const style = document.createElement('style');
  style.id = 'hide-shorts-style';
  style.textContent = `${selectors.join(',\n')} { display: none !important; }`;
  const mount = () => {
    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
  };
  mount();
  // YouTube can rebuild <head> early on; re-attach if our style gets dropped.
  new MutationObserver(mount).observe(document.documentElement, { childList: true });
  document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
