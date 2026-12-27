// ==UserScript==
// @name         YouTube Clean Watch Page
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.2.2
// @description  Removes recommendations, Join, merch/ticket shelves and end-of-video suggestions from the watch page; comments stay hidden until you ask for them.
// @match        https://www.youtube.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/clean-watch.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/clean-watch.user.js
// ==/UserScript==

(() => {
  'use strict';
  // CSS plus one button: no requests. Comments stay unloaded until shown, because
  // YouTube only fetches them when the comments section becomes visible.
  const CSS = `
    ytd-watch-flexy #related,
    ytd-watch-next-secondary-results-renderer,
    ytd-watch-flexy #sponsor-button,
    ytd-merch-shelf-renderer,
    ytd-ticket-shelf-renderer,
    ytd-watch-flexy #shopping-timely-shelf,
    .html5-endscreen,
    .ytp-endscreen-content,
    .ytp-ce-element,
    .ytp-autonav-endscreen-countdown-overlay,
    .ytp-fullscreen-grid { display: none !important; }
    html:not([cw-comments]) ytd-watch-flexy ytd-comments#comments { display: none !important; }
    .cw-comments-toggle { font: 500 14px Roboto, Arial, sans-serif; color: var(--yt-spec-text-primary, #0f0f0f); background: var(--yt-spec-badge-chip-background, rgba(0,0,0,.05));
      border: 0; border-radius: 18px; padding: 0 16px; height: 36px; margin: 24px 0; cursor: pointer; }
    html[dark] .cw-comments-toggle { color: #f1f1f1; background: rgba(255,255,255,.1); }
    .cw-comments-toggle:hover { filter: brightness(1.15); }
  `;
  const style = document.createElement('style');
  style.id = 'clean-watch-style';
  style.textContent = CSS;
  const html = document.documentElement;

  let videoId = null;
  function ensure() {
    if (!style.isConnected) (document.head || html).appendChild(style);
    const v = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
    if (v !== videoId) { videoId = v; html.removeAttribute('cw-comments'); } // each video starts with comments hidden
    const comments = document.querySelector('ytd-watch-flexy ytd-comments#comments');
    let button = document.querySelector('.cw-comments-toggle');
    if (!v || !comments) { button?.remove(); return; }
    if (!button || button.nextElementSibling !== comments) {
      button?.remove();
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'cw-comments-toggle';
      button.addEventListener('click', () => { html.toggleAttribute('cw-comments'); sync(); });
      comments.before(button);
    }
    sync();
  }
  function sync() {
    const b = document.querySelector('.cw-comments-toggle');
    if (b) b.textContent = html.hasAttribute('cw-comments') ? 'Hide comments' : 'Show comments';
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; ensure(); });
  };
  for (const ev of ['yt-navigate-finish', 'yt-page-data-updated', 'popstate', 'DOMContentLoaded']) {
    (ev === 'popstate' ? window : document).addEventListener(ev, schedule);
  }
  new MutationObserver(schedule).observe(html, { childList: true, subtree: true });
  schedule();
})();
