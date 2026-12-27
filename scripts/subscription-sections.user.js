// ==UserScript==
// @name         YouTube Subscription Sections
// @namespace    https://github.com/AayushKucheria/userscripts
// @version      0.6.1
// @description  Browse your own horizontal Subscription sections, save videos to Watch Later, and dismiss individual uploads.
// @match        https://www.youtube.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/subscription-sections.user.js
// @downloadURL  https://raw.githubusercontent.com/AayushKucheria/public-userscripts/main/scripts/subscription-sections.user.js
// ==/UserScript==

(() => {
  'use strict';
  if (window.top !== window || window.__subscriptionSectionsLoaded) return;
  window.__subscriptionSectionsLoaded = true;

  const path = '/feed/subscriptions';
  const everythingPageSize = 9;
  const daySeconds = 86400;
  const dismissalLifetime = 14 * daySeconds * 1000;
  const cfg = (key) => window.ytcfg?.get?.(key);
  const css = `
    ytd-browse[data-subscription-sections] > :not(#subscription-sections) { display:none !important; }
    #subscription-sections {
      --ss-fg:#0f0f0f; --ss-muted:#585858; --ss-panel:#fff; --ss-control:#ededed; --ss-hover:#ddd; --ss-line:#d5d5d5;
      --ss-card-width:clamp(min(230px,85%),32%,430px);
      box-sizing:border-box; width:100%; align-self:stretch; min-width:0; padding:24px clamp(16px,3vw,48px) 48px;
      color:var(--ss-fg); font:14px/1.45 Roboto,Arial,sans-serif; color-scheme:light;
    }
    html[dark] #subscription-sections, html[theme="dark"] #subscription-sections, ytd-app[dark] #subscription-sections {
      --ss-fg:#f1f1f1; --ss-muted:#b1b1b1; --ss-panel:#212121; --ss-control:#292929; --ss-hover:#414141; --ss-line:#454545;
      color-scheme:dark;
    }
    #subscription-sections * { box-sizing:border-box; }
    #subscription-sections [hidden] { display:none !important; }
    #subscription-sections a, #subscription-sections h1, #subscription-sections h2 { color:var(--ss-fg); }
    #subscription-sections button, #subscription-sections summary {
      background:var(--ss-control); color:var(--ss-fg); border:0; border-radius:18px; padding:7px 14px;
      cursor:pointer; font:500 14px/20px Roboto,Arial,sans-serif; text-decoration:none;
    }
    #subscription-sections button:hover:not(:disabled), #subscription-sections summary:hover { background:var(--ss-hover); }
    #subscription-sections button:disabled { opacity:.45; cursor:default; }
    #subscription-sections :focus-visible { outline:2px solid currentColor; outline-offset:3px; }
    #subscription-sections .ss-bar, #subscription-sections .ss-section-head {
      display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between;
    }
    #subscription-sections h1 { font:700 24px/1.25 Roboto,Arial,sans-serif; margin:0; }
    #subscription-sections h2 { font:700 20px/1.3 Roboto,Arial,sans-serif; margin:0; }
    #subscription-sections section { margin-top:28px; }
    #subscription-sections .ss-section-head { margin-bottom:12px; }
    #subscription-sections .ss-section-head .ss-arrow { width:32px; height:32px; padding:0; font-size:21px; }
    #subscription-sections .ss-clear-page, #subscription-sections .ss-clear-section { white-space:nowrap; }
    #subscription-sections .ss-row {
      display:grid; grid-auto-flow:column; grid-auto-columns:var(--ss-card-width);
      gap:16px; overflow-x:auto; padding:4px 4px 12px; margin:-4px; scroll-snap-type:x proximity; scroll-padding-inline:4px;
      overscroll-behavior-inline:contain; scrollbar-width:thin;
    }
    #subscription-sections .ss-grid {
      display:grid; grid-template-columns:repeat(3,minmax(0,min(var(--ss-card-width),calc((100% - 32px) / 3)))); gap:26px 16px;
    }
    #subscription-sections .ss-page-count { font-variant-numeric:tabular-nums; padding:0 3px; }
    #subscription-sections article { min-width:0; position:relative; scroll-snap-align:start; }
    #subscription-sections .ss-preview { display:block; position:relative; aspect-ratio:16/9; border-radius:12px; overflow:hidden; background:var(--ss-control); }
    #subscription-sections .ss-preview img { width:100%; height:100%; object-fit:cover; display:block; }
    #subscription-sections .ss-duration { position:absolute; bottom:6px; right:6px; padding:2px 4px; background:#000d; color:#fff; border-radius:4px; font-size:12px; }
    #subscription-sections .ss-title { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; margin:9px 0 4px; font:600 16px/22px Roboto,Arial,sans-serif; text-decoration:none; }
    #subscription-sections .ss-muted, #subscription-sections .ss-byline a { color:var(--ss-muted); }
    #subscription-sections .ss-byline { display:flex; flex-wrap:wrap; gap:2px 8px; font-size:14px; }
    #subscription-sections .ss-byline a { text-decoration:none; }
    #subscription-sections .ss-byline a:hover { text-decoration:underline; }
    #subscription-sections .ss-actions { position:absolute; z-index:1; top:8px; right:8px; display:flex; align-items:start; gap:5px; opacity:0; }
    #subscription-sections article:hover .ss-actions, #subscription-sections article:focus-within .ss-actions, #subscription-sections article:has(details[open]) .ss-actions { opacity:1; }
    #subscription-sections article:has(details[open]) { z-index:2; }
    #subscription-sections .ss-actions > button, #subscription-sections .ss-actions summary {
      display:grid; place-items:center; width:34px; height:34px; padding:0; border-radius:50%;
      color:#fff; background:#141414e8; font-size:21px; list-style:none;
    }
    #subscription-sections .ss-actions > button:hover:not(:disabled), #subscription-sections .ss-actions summary:hover { background:#3a3a3a; }
    #subscription-sections .ss-actions > button:focus-visible, #subscription-sections summary:focus-visible { outline-color:#fff; }
    #subscription-sections .ss-actions details { position:relative; }
    #subscription-sections .ss-menu {
      display:grid; position:absolute; top:40px; right:0; min-width:154px; padding:4px; background:var(--ss-panel);
      border:1px solid var(--ss-line); border-radius:10px; box-shadow:0 4px 12px #0005;
    }
    #subscription-sections .ss-menu button, #subscription-sections .ss-menu a { text-align:left; text-decoration:none; padding:7px 9px; border-radius:6px; background:transparent; white-space:nowrap; }
    #subscription-sections .ss-menu a:hover { background:var(--ss-hover); }
    #subscription-sections .ss-footer { margin-top:30px; text-align:center; }
    #subscription-sections .ss-toast { position:fixed; z-index:2200; bottom:24px; left:24px; display:flex; gap:12px; align-items:center; padding:8px 8px 8px 16px; background:#292929; color:#fff; border-radius:10px; box-shadow:0 2px 10px #0006; }
    #subscription-sections .ss-toast button { color:#fff; background:#ffffff22; }
    #subscription-sections .ss-toast button:hover:not(:disabled) { background:#ffffff38; }
    #subscription-sections dialog { border:1px solid var(--ss-line); background:var(--ss-panel); color:var(--ss-fg); width:min(580px,calc(100% - 24px)); max-height:85vh; border-radius:16px; padding:20px; }
    #subscription-sections dialog::backdrop { background:#0008; }
    #subscription-sections .ss-editor-row { border-top:1px solid var(--ss-line); margin-top:12px; padding-top:12px; }
    #subscription-sections .ss-field { display:grid; gap:4px; margin:8px 0; }
    #subscription-sections input:not([type=checkbox]), #subscription-sections select { color:inherit; background:var(--ss-panel); border:1px solid var(--ss-line); border-radius:6px; padding:8px; font:inherit; }
    #subscription-sections .ss-choices { display:grid; gap:8px; margin:12px 0; }
    #subscription-sections .ss-controls { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    #subscription-sections .ss-chip { display:inline-flex; gap:4px; align-items:center; padding-left:8px; margin:4px 4px 4px 0; border-radius:18px; background:var(--ss-control); }
    #subscription-sections .ss-chip button { padding:3px 8px; font-size:18px; }
    #subscription-sections .ss-dialog-footer { display:flex; justify-content:space-between; gap:8px; margin-top:16px; }
    #subscription-sections .ss-primary { background:var(--ss-fg); color:var(--ss-panel); }
    #subscription-sections .ss-primary:hover:not(:disabled) { background:var(--ss-muted); }
    @media (hover:none) { #subscription-sections .ss-actions { opacity:1; } }
    @media (prefers-reduced-motion:no-preference) { #subscription-sections .ss-row:focus-within { scroll-behavior:smooth; } }
  `;

  function node(tag, props, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children.filter((child) => child != null));
    return element;
  }
  function button(label, action, props) {
    const element = node('button', { type:'button', textContent:label, ...props });
    element.addEventListener('click', action);
    return element;
  }
  function icon(symbol, label, action, props) {
    const element = button(symbol, action, props);
    element.setAttribute('aria-label', label);
    element.title = label;
    return element;
  }
  function text(value) {
    if (typeof value === 'string') return value;
    return value?.simpleText ?? value?.content ?? value?.runs?.map((run) => run.text).join('') ?? '';
  }
  function sameSitePath(value) {
    if (!value) return '';
    try {
      const url = new URL(value, location.origin);
      return url.origin === location.origin ? url.pathname + url.search : '';
    } catch { return ''; }
  }
  function channelPath(value) {
    const link = sameSitePath(value).split('?')[0];
    return /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/|$)/i.test(link) ? link.split('/').slice(0, link.startsWith('/@') ? 2 : 3).join('/') : '';
  }
  function endpointChannel(endpoint, name) {
    const browse = endpoint?.browseEndpoint;
    const channelId = browse?.browseId;
    const url = channelPath(browse?.canonicalBaseUrl ?? endpoint?.commandMetadata?.webCommandMetadata?.url);
    if (!name || (!channelId?.startsWith('UC') && !url)) return null;
    const id = channelId?.startsWith('UC') ? channelId : '';
    const href = url || '/channel/' + encodeURIComponent(id);
    return { key:id || href.toLowerCase(), href, name };
  }
  const ageUnits = { second:1, minute:60, hour:3600, day:86400, week:604800, month:2629800, year:31557600 };
  const shortAgeUnits = { s:'second', m:'minute', h:'hour', d:'day', w:'week', mo:'month', y:'year' };
  function ageSeconds(label) {
    if (/^(?:live(?: now)?|just now|moments ago)$/i.test(label.trim())) return 0;
    const match = label.match(/\b(\d+)\s*(second|minute|hour|day|week|month|year|mo|[smhdwy])s?\s+ago\b/i);
    if (!match) return Infinity;
    const unit = match[2].toLowerCase();
    return Number(match[1]) * ageUnits[shortAgeUnits[unit] ?? unit];
  }

  function legacyCard(video) {
    const byline = video.ownerText ?? video.shortBylineText ?? video.longBylineText;
    const channel = byline?.runs?.map((run) => endpointChannel(run.navigationEndpoint, run.text)).find(Boolean);
    const badges = video.thumbnailOverlays ?? [];
    return {
      id:video.videoId, title:text(video.title), channel, channelName:text(byline),
      subscribed:subscriptionFlag(channel, video.subscribeButton), age:text(video.publishedTimeText), duration:text(video.lengthText) ||
        text(badges.find((badge) => badge.thumbnailOverlayTimeStatusRenderer)?.thumbnailOverlayTimeStatusRenderer.text),
    };
  }
  function modernCard(video) {
    const info = video.metadata?.lockupMetadataViewModel;
    const rows = info?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
    const parts = rows.flatMap((row) => row.metadataParts ?? []);
    let channel;
    for (const part of parts) {
      for (const run of part.text?.commandRuns ?? []) {
        const endpoint = run.onTap?.innertubeCommand ?? run.onTap ?? run.navigationEndpoint;
        const name = text(part.text).slice(run.startIndex ?? 0, (run.startIndex ?? 0) + (run.length ?? text(part.text).length));
        channel ??= endpointChannel(endpoint, name);
      }
    }
    const byline = text(rows[0]?.metadataParts?.[0]?.text).trim();
    const channelName = channel?.name || (ageSeconds(byline) === Infinity && !/^(?:no views|[\d.,]+[kmb]? views)$/i.test(byline) ? byline : '');
    const badges = video.contentImage?.thumbnailViewModel?.overlays?.flatMap((overlay) => overlay.thumbnailBottomOverlayViewModel?.badges ?? []) ?? [];
    return {
      id:video.contentId, title:text(info?.title), channel, channelName,
      subscribed:subscriptionFlag(channel, info?.subscribeButton ?? video.subscribeButton),
      age:parts.map((part) => text(part.text)).find((label) => ageSeconds(label) < Infinity) ?? '',
      duration:badges.map((badge) => text(badge.thumbnailBadgeViewModel?.text)).find((label) => /^\d{1,3}(?::\d{2}){1,2}$/.test(label)) ?? '',
    };
  }

  function subscriptionFlag(channel, button) {
    const renderer = button?.subscribeButtonRenderer;
    if (channel && renderer?.channelId === channel.key && typeof renderer.subscribed === 'boolean') return renderer.subscribed;
  }

  function continuationToken(renderer) {
    const button = renderer?.button?.buttonRenderer;
    const endpoint = renderer?.continuationEndpoint ?? button?.command ?? button?.serviceEndpoint;
    const url = endpoint?.commandMetadata?.webCommandMetadata?.apiUrl;
    if (url && url !== '/youtubei/v1/browse') return '';
    return endpoint?.continuationCommand?.token ?? '';
  }
  function feedData(root) {
    const cards = new Map();
    const tokens = [];
    let primaryToken = '';
    function visit(value, depth = 0) {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) {
        for (const item of value) visit(item, depth);
        return;
      }
      if (value.continuationItemRenderer) {
        const token = continuationToken(value.continuationItemRenderer);
        if (token) {
          if (!depth) primaryToken = token;
          else if (!tokens.includes(token)) tokens.push(token);
        }
        return;
      }
      const next = value.continuations?.[0]?.nextContinuationData?.continuation;
      if (next && !depth && !primaryToken) primaryToken = next;
      const legacy = value.videoRenderer ?? value.gridVideoRenderer;
      const modern = value.lockupViewModel;
      if (legacy || modern) {
        if (legacy?.navigationEndpoint?.reelWatchEndpoint ||
            legacy?.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url?.startsWith('/shorts/')) return;
        if (modern && modern.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return;
        const video = legacy ? legacyCard(legacy) : modernCard(modern);
        if (/^[\w-]{11}$/.test(video.id ?? '') && video.title && !cards.has(video.id)) cards.set(video.id, video);
        return;
      }
      for (const key of ['contents','content','items','continuationItems','richItemRenderer','itemSectionRenderer',
        'richSectionRenderer','richShelfRenderer','shelfRenderer','expandedShelfContentsRenderer','verticalListRenderer',
        'horizontalListRenderer','gridRenderer','sectionListRenderer','richGridRenderer']) {
        if (key === 'richShelfRenderer' && value[key]?.isShorts) continue;
        visit(value[key], depth + (['richSectionRenderer','richShelfRenderer','shelfRenderer'].includes(key) ? 1 : 0));
      }
    }
    visit(root);
    return { cards:[...cards.values()], tokens:primaryToken ? [primaryToken] : tokens };
  }
  function initialRoot(data) {
    const contents = data?.contents;
    if (contents?.richGridRenderer || contents?.sectionListRenderer || Array.isArray(contents)) return contents;
    const columns = contents?.twoColumnBrowseResultsRenderer ?? contents?.singleColumnBrowseResultsRenderer;
    return columns?.tabs?.find((item) => item.tabRenderer?.selected)?.tabRenderer?.content ??
      data?.tabRenderer?.content ?? (data?.richGridRenderer || data?.sectionListRenderer ? data : null);
  }

  function domCards(browse) {
    const videos = [];
    for (const card of browse.querySelectorAll('yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer')) {
      if (card.closest('#subscription-sections, [is-shorts], ytd-reel-shelf-renderer, ytd-shorts-lockup-view-model')) continue;
      const titleLink = card.querySelector('#video-title[href], .yt-lockup-metadata-view-model__title[href], a[href^="/watch"][title]');
      const url = sameSitePath(titleLink?.getAttribute('href'));
      const id = url.startsWith('/watch?') ? new URLSearchParams(url.split('?')[1]).get('v') : '';
      const title = titleLink?.getAttribute('title') || titleLink?.textContent.trim();
      if (!/^[\w-]{11}$/.test(id ?? '') || !title) continue;
      const byline = [...card.querySelectorAll('a[href]')].find((link) => channelPath(link.getAttribute('href')) && link.textContent.trim());
      const channel = byline ? endpointChannel({
        browseEndpoint:{ canonicalBaseUrl:byline.getAttribute('href'), browseId:byline.data?.browseEndpoint?.browseId },
      }, byline.textContent.trim()) : null;
      const age = [...card.querySelectorAll('#metadata-line span, .yt-content-metadata-view-model__metadata-text')]
        .map((item) => item.textContent.trim()).find((label) => ageSeconds(label) < Infinity) ?? '';
      const duration = card.querySelector('ytd-thumbnail-overlay-time-status-renderer, .yt-badge-shape__text')?.textContent.trim() ?? '';
      const channelName = channel?.name || card.querySelector('#channel-name, ytd-channel-name')?.textContent.trim();
      videos.push({ id, title, channel, channelName, age, duration });
    }
    return videos;
  }

  const storagePrefix = 'subscription-sections:';
  const accountSlot = () => [cfg('SESSION_INDEX') ?? '', cfg('DELEGATED_SESSION_ID') ?? ''].join('|');
  const accountKey = () => storagePrefix + accountSlot();
  const watchLaterCacheKey = 'wl-feed:day';
  function cachedWatchLater() {
    try {
      const cached = JSON.parse(localStorage.getItem(watchLaterCacheKey));
      if (cached?.account === accountSlot() + '|true' && Array.isArray(cached.wl)) {
        return new Set(cached.wl.map((video) => video?.id));
      }
    } catch { /* The other script's cache is optional. */ }
    return new Set();
  }
  const emptySettings = () => ({ sections:[], everythingElse:true });
  function readSettings(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value?.sections) ? value : emptySettings();
    } catch { return emptySettings(); }
  }
  function readDismissed(key) {
    try {
      const storageKey = key + ':dismissed';
      const value = JSON.parse(localStorage.getItem(storageKey));
      const now = Date.now();
      const entries = Array.isArray(value) ? value.map((id) => [id, now]) : Object.entries(value ?? {});
      const current = new Map(entries.filter(([id, time]) =>
        /^[\w-]{11}$/.test(id) && Number.isFinite(time) && now - time < dismissalLifetime));
      if (Array.isArray(value) || entries.length !== current.size) {
        try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(current))); }
        catch { /* Expired entries are ignored even if browser storage cannot be updated. */ }
      }
      return current;
    } catch { return new Map(); }
  }
  function writeDismissed(key, entries) {
    localStorage.setItem(key + ':dismissed', JSON.stringify(Object.fromEntries(entries)));
  }

  let state;
  function mergeVideos(session, videos) {
    let changed = false;
    const observedAt = Date.now();
    for (const video of videos) {
      const previous = session.videos.get(video.id);
      if (!previous || (!previous.channel && video.channel) || (!previous.channelName && video.channelName) ||
          (!previous.age && video.age) || (video.subscribed != null && previous.subscribed !== video.subscribed)) {
        session.videos.set(video.id, previous ? {
          ...previous, channel:previous.channel ?? video.channel, channelName:previous.channelName || video.channelName,
          subscribed:video.subscribed ?? previous.subscribed, age:previous.age || video.age,
          duration:previous.duration || video.duration, observedAt:previous.age ? previous.observedAt : observedAt,
        } : { ...video, observedAt });
        changed = true;
      }
    }
    return changed;
  }

  function channelMatches(assigned, channel) {
    return channel && (assigned.key === channel.key || assigned.href.toLowerCase() === channel.href.toLowerCase());
  }
  function sectionMatches(section, video) {
    return section.channels.some((channel) => channelMatches(channel, video.channel)) &&
      (!section.titleFilter || video.title.toLowerCase().includes(section.titleFilter.toLowerCase()));
  }
  const recentLimit = (settings) => (settings.recentDays === 14 ? 14 : 7) * daySeconds;
  const videoAge = (video, now) => ageSeconds(video.age) + Math.max(0, now - video.observedAt) / 1000;

  function showFeedback(session, message, undo) {
    session.element.querySelector('.ss-toast')?.remove();
    const text = node('span', { textContent:message, role:'status' });
    const action = undo ? button('Undo', () => undo(text)) : null;
    const toast = node('div', { className:'ss-toast' }, text, action);
    session.toast = toast;
    session.element.append(toast);
    if (action) action.focus({ preventScroll:true });
    else setTimeout(() => {
      toast.remove();
      if (session.toast === toast) session.toast = null;
    }, 3500);
  }

  function dismissVideos(session, videos, { page, focusSelector } = {}) {
    const next = readDismissed(session.key);
    const ids = videos.map((video) => video.id).filter((id) => !next.has(id));
    if (!ids.length) return;
    for (const id of ids) next.set(id, Date.now());
    try { writeDismissed(session.key, next); }
    catch { showFeedback(session, 'Could not dismiss videos. Try again.'); return; }
    session.dismissed = next;
    render(session);
    showFeedback(session, ids.length === 1 ? 'Video dismissed.' : `${ids.length} videos dismissed.`, (status) => {
      const restored = readDismissed(session.key);
      for (const id of ids) restored.delete(id);
      try { writeDismissed(session.key, restored); }
      catch { status.textContent = 'Could not undo dismissal. Try again.'; return; }
      session.dismissed = restored;
      if (page != null) session.everythingPage = page;
      session.toast?.remove();
      session.toast = null;
      render(session);
      const control = session.element.querySelector(focusSelector ?? `[data-video-id="${ids[0]}"] .ss-dismiss`);
      (control ?? session.element.querySelector('.ss-edit'))?.focus({ preventScroll:true });
    });
  }

  async function saveVideo(session, video) {
    if (session.saving || session.unsubscribing || session.saved.has(video.id)) return;
    session.saving = true;
    updateSaveButtons(session, video.id);
    let message = 'Saved to Watch Later.';
    let saved = false;
    try {
      const result = await youtubePost('/youtubei/v1/browse/edit_playlist', {
        playlistId:'WL', actions:[{ action:'ACTION_ADD_VIDEO', addedVideoId:video.id }],
      });
      if (result.status !== 'STATUS_SUCCEEDED') throw new Error('YouTube did not confirm the save');
      session.saved.add(video.id);
      saved = true;
      try {
        const dismissed = readDismissed(session.key);
        dismissed.set(video.id, Date.now());
        writeDismissed(session.key, dismissed);
      } catch { /* The successful save still hides this card for the current feed. */ }
    } catch { message = 'Could not save to Watch Later. Try again.'; }
    finally {
      session.saving = false;
      if (state === session && !session.element.hidden) {
        if (saved) {
          const restoreFocus = document.activeElement?.closest('article')?.dataset.videoId === video.id;
          render(session);
          if (restoreFocus) session.element.querySelector('.ss-edit')?.focus({ preventScroll:true });
        } else updateSaveButtons(session);
        showFeedback(session, message);
      }
    }
  }

  function updateSaveButtons(session, pending) {
    for (const control of session.element.querySelectorAll('.ss-save')) {
      const id = control.closest('article').dataset.videoId;
      const saved = session.saved.has(id);
      const label = saved ? 'Saved to Watch Later' : id === pending ? 'Saving to Watch Later' : 'Save to Watch Later';
      control.disabled = session.saving || session.unsubscribing || saved;
      control.textContent = saved ? '✓' : '◷';
      control.title = label;
      control.setAttribute('aria-label', label);
    }
  }

  function confirmUnsubscribe(session, channel, trigger) {
    if (session.saving || session.unsubscribing) {
      showFeedback(session, 'Wait for the current YouTube action to finish.');
      return;
    }
    const heading = node('h2', { id:'ss-unsubscribe-title', textContent:`Unsubscribe from ${channel.name}?` });
    const status = node('p', { role:'status', className:'ss-muted' });
    const cancel = button('Cancel', () => dialog.close());
    const confirm = button('Unsubscribe', unsubscribe, { className:'ss-primary' });
    const dialog = node('dialog', {}, heading, status, node('div', { className:'ss-dialog-footer' }, cancel, confirm));
    dialog.setAttribute('aria-labelledby', heading.id);
    session.element.append(dialog);
    session.dialog = dialog;
    dialog.addEventListener('cancel', (event) => {
      if (session.unsubscribing) event.preventDefault();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      session.dialog = null;
      if (session.needsRender) render(session);
      (trigger.isConnected ? trigger : session.element.querySelector('.ss-edit'))?.focus({ preventScroll:true });
    });
    dialog.showModal();

    async function unsubscribe() {
      if (session.saving || session.unsubscribing || session.key !== accountKey() || cfg('LOGGED_IN') !== true) return;
      session.unsubscribing = true;
      confirm.disabled = cancel.disabled = true;
      status.textContent = 'Unsubscribing…';
      updateSaveButtons(session);
      try {
        let id = channel.href.match(/^\/channel\/(UC[\w-]{22})$/)?.[1] ?? channel.key;
        if (!/^UC[\w-]{22}$/.test(id)) {
          const resolved = await youtubePost('/youtubei/v1/navigation/resolve_url', { url:location.origin + channel.href });
          id = resolved.endpoint?.browseEndpoint?.browseId;
        }
        if (!/^UC[\w-]{22}$/.test(id ?? '') || session.key !== accountKey() || !dialog.open) {
          throw new Error('YouTube did not identify this channel');
        }
        const result = await youtubePost('/youtubei/v1/subscription/unsubscribe', { channelIds:[id], params:'CgIIAhgA' });
        if (result.error || result.status === 'STATUS_FAILED') throw new Error('YouTube rejected the unsubscribe');
        session.unsubscribed.push({ ...channel, key:id });
        session.needsRender = true;
        dialog.close();
        if (state === session && !session.element.hidden) showFeedback(session, `Unsubscribed from ${channel.name}.`);
      } catch {
        status.textContent = 'Could not unsubscribe. Try again.';
        confirm.disabled = cancel.disabled = false;
      } finally {
        session.unsubscribing = false;
        updateSaveButtons(session);
      }
    }
  }

  function makeCard(video, session) {
    const url = '/watch?v=' + encodeURIComponent(video.id);
    const image = node('img', { alt:'', loading:'lazy', src:`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg` });
    const thumbnail = node('a', { className:'ss-preview', href:url }, image,
      video.duration ? node('span', { className:'ss-duration', textContent:video.duration }) : null);
    thumbnail.tabIndex = -1;
    thumbnail.setAttribute('aria-hidden', 'true');
    const title = node('a', { className:'ss-title', href:url, textContent:video.title, title:video.title });
    for (const link of [thumbnail, title]) {
      link.addEventListener('click', (event) => {
        const app = document.querySelector('ytd-app');
        if (!app || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        app.dispatchEvent(new CustomEvent('yt-navigate', {
          bubbles:true, composed:true,
          detail:{ endpoint:{
            commandMetadata:{ webCommandMetadata:{ url, webPageType:'WEB_PAGE_TYPE_WATCH', rootVe:3832 } },
            watchEndpoint:{ videoId:video.id },
          } },
        }));
      });
    }
    const channel = video.channel;
    const byline = node('div', { className:'ss-byline ss-muted' },
      channel ? node('a', { href:channel.href, textContent:channel.name })
        : node('span', { textContent:video.channelName || 'Channel unavailable' }),
      video.age ? node('span', { textContent:video.age }) : null);
    const dismiss = icon('×', 'Dismiss video', () => dismissVideos(session, [video]), { className:'ss-dismiss' });
    const save = icon('◷', 'Save to Watch Later', () => saveVideo(session, video), { className:'ss-save' });
    const summary = node('summary', { textContent:'⋮', title:'More actions' });
    summary.setAttribute('aria-label', 'More actions');
    const menuItems = [];
    if (channel) {
      const choose = button('Choose sections', () => {
        menu.open = false;
        assignmentDialog(session, channel, summary);
      });
      const unsubscribe = button('Unsubscribe from channel', () => {
        menu.open = false;
        confirmUnsubscribe(session, channel, summary);
      });
      menuItems.push(choose, node('a', { href:channel.href, textContent:'Open channel' }), unsubscribe);
    } else {
      menuItems.push(node('a', { href:url, target:'_blank', rel:'noopener', textContent:'Open video in new tab' }));
    }
    const menu = node('details', {}, summary, node('div', { className:'ss-menu' }, ...menuItems));
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); }
    });
    const card = node('article', {}, thumbnail, title, byline, node('div', { className:'ss-actions' }, dismiss, save, menu));
    card.dataset.videoId = video.id;
    return card;
  }

  function renderSection(session, name, videos, empty, rowKey) {
    const heading = node('h2', { textContent:name });
    if (!videos.length) return node('section', {}, heading, node('p', { className:'ss-muted', textContent:empty }));
    const cards = videos.map((video) => makeCard(video, session));
    const row = node('div', { className:'ss-row', tabIndex:0 }, ...cards);
    row.setAttribute('aria-label', name + ' videos');
    row.dataset.row = rowKey;
    const scroll = (direction) => row.scrollBy({
      left:row.clientWidth * direction,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    const back = icon('‹', `Scroll ${name} left`, () => scroll(-1), { className:'ss-arrow' });
    const forward = icon('›', `Scroll ${name} right`, () => scroll(1), { className:'ss-arrow' });
    const arrows = node('div', { className:'ss-controls' }, back, forward);
    const clear = button('Clear section', () => dismissVideos(session, videos, {
      focusSelector:`[data-clear-section="${CSS.escape(rowKey)}"]`,
    }), { className:'ss-clear-section', title:`Dismiss all ${videos.length} loaded videos in ${name}` });
    clear.dataset.clearSection = rowKey;
    const controls = node('div', { className:'ss-controls' }, clear, arrows);
    const update = () => {
      const limit = row.scrollWidth - row.clientWidth;
      arrows.hidden = limit < 2;
      back.disabled = row.scrollLeft < 2;
      forward.disabled = row.scrollLeft >= limit - 2;
    };
    row.addEventListener('scroll', update, { passive:true });
    row.addEventListener('ss-resize', update);
    return node('section', {}, node('div', { className:'ss-section-head' }, heading, controls), row);
  }

  function renderEverything(session, videos) {
    const heading = node('h2', { textContent:'Everything else' });
    const pageCount = Math.ceil(videos.length / everythingPageSize);
    const page = Math.min(session.everythingPage, Math.max(0, pageCount - 1));
    session.everythingPage = page;
    const start = page * everythingPageSize;
    const visible = videos.slice(start, start + everythingPageSize);
    const grid = node('div', { className:'ss-grid', tabIndex:0 }, ...visible.map((video) => makeCard(video, session)));
    grid.setAttribute('aria-label', 'Everything else videos');
    function turn(direction, keepGridFocus = false) {
      if (session.loading) return;
      const next = page + direction;
      if (next < 0) return;
      if (next >= pageCount) {
        if (direction > 0) loadOlder(session, visible.length === everythingPageSize ? next : page);
        return;
      }
      session.everythingPage = next;
      render(session);
      const targets = direction > 0 ? '.ss-next-page' : '.ss-previous-page';
      const opposite = direction > 0 ? '.ss-previous-page' : '.ss-next-page';
      const focus = keepGridFocus ? session.element.querySelector('.ss-grid')
        : session.element.querySelector(targets + ':enabled') ?? session.element.querySelector(opposite + ':enabled');
      focus?.focus({ preventScroll:true });
    }

    const previous = icon('‹', 'Previous Everything else page', () => turn(-1), {
      className:'ss-arrow ss-previous-page', disabled:page === 0 || Boolean(session.loading),
    });
    const more = page + 1 >= pageCount && session.tokens.length > 0;
    const next = icon('›', 'Next Everything else page', () => turn(1), {
      className:'ss-arrow ss-next-page', disabled:Boolean(session.loading) || (page + 1 >= pageCount && !more),
    });
    if (more) next.title = 'Load the next batch from YouTube';
    const counter = node('span', { className:'ss-page-count ss-muted',
      textContent:session.loading ? 'Loading…' : pageCount ? `${page + 1} of ${pageCount}` : '',
    });
    counter.setAttribute('aria-live', 'polite');
    const clear = button('Clear page', () => dismissVideos(session, visible, {
      page, focusSelector:'.ss-clear-page',
    }), { className:'ss-clear-page' });
    clear.title = `Dismiss ${visible.length} videos on this page`;
    const controls = pageCount || more ? node('div', { className:'ss-controls' },
      pageCount ? clear : null, pageCount ? previous : null, counter, next) : null;
    const section = node('section', {}, node('div', { className:'ss-section-head' }, heading, controls),
      session.notice ? node('p', { role:'status', className:'ss-muted', textContent:session.notice }) : null,
      pageCount ? grid : node('p', { className:'ss-muted', textContent:'No other videos loaded.' }));
    section.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? -1 : 1, grid.contains(event.target));
    });
    return section;
  }

  function render(session) {
    if (!session.element) return;
    if (session.dialog?.open) { session.needsRender = true; return; }
    session.needsRender = false;
    const settings = readSettings(session.key);
    session.dismissed = readDismissed(session.key);
    const positions = new Map([...session.element.querySelectorAll('.ss-row')].map((row) => [row.dataset.row, row.scrollLeft]));
    const now = Date.now();
    const age = (video) => videoAge(video, now);
    const limit = recentLimit(settings);
    const videos = [...session.videos.values()];
    const watchLater = cachedWatchLater();
    const unsubscribed = [...session.unsubscribed, ...videos.filter((video) => video.subscribed === false).map((video) => video.channel)];
    const order = videos.filter((video) => !session.dismissed.has(video.id) && !session.saved.has(video.id) && !watchLater.has(video.id) &&
      age(video) < limit && !unsubscribed.some((channel) => channelMatches(channel, video.channel))).sort((one, two) => {
      const first = age(one);
      const second = age(two);
      return first === second ? 0 : first - second;
    });
    const groups = settings.sections.map((section) => ({ section, videos:order.filter((video) => sectionMatches(section, video)) }));
    const assigned = settings.sections.flatMap((section) => section.channels);
    const sections = groups.map(({ section, videos }) => renderSection(session, section.name, videos,
      section.channels.length ? 'No matching videos loaded.' : 'Add channels from a video card.', 'section:' + section.name));
    if (settings.everythingElse) sections.push(renderEverything(session,
      order.filter((video) => !assigned.some((channel) => channelMatches(channel, video.channel)))));
    const editor = button('Edit sections', () => editDialog(session, editor), { className:'ss-edit' });
    const bar = node('div', { className:'ss-bar' }, node('h1', { textContent:'Subscriptions' }), editor);
    const load = button(session.loading ? 'Loading…' : 'Load more videos', () => loadOlder(session), {
      className:'ss-load', disabled:session.loading,
    });
    const footer = node('div', { className:'ss-footer', tabIndex:-1 },
      !settings.everythingElse && session.notice ? node('p', { role:'status', className:'ss-muted', textContent:session.notice }) : null,
      !settings.everythingElse && session.tokens.length ? load : null);
    session.element.replaceChildren(bar, ...sections, footer, ...[session.toast].filter(Boolean));
    updateSaveButtons(session);
    for (const row of session.element.querySelectorAll('.ss-row')) {
      row.scrollLeft = positions.get(row.dataset.row) ?? 0;
      row.dispatchEvent(new Event('ss-resize'));
    }
  }

  function labeled(label, input) {
    return node('label', { className:'ss-field' }, label, input);
  }
  function checkbox(label, checked, onChange) {
    const input = node('input', { type:'checkbox', checked });
    input.addEventListener('change', () => onChange(input.checked));
    return node('label', {}, input, ' ' + label);
  }
  const newSection = (name) => ({ name, channels:[], titleFilter:'' });
  function openDialog(session, title, trigger, build) {
    const heading = node('h2', { id:'ss-dialog-title', textContent:title });
    const status = node('p', { className:'ss-muted', role:'status' });
    const dialog = node('dialog', {}, heading);
    dialog.setAttribute('aria-labelledby', heading.id);
    session.element.append(dialog);
    session.dialog = dialog;
    const draft = readSettings(session.key);
    const form = node('form', {});
    const save = node('button', { type:'submit', className:'ss-primary', textContent:'Save' });
    const close = button('Cancel', () => dialog.close());
    let saved = false;
    const validate = build(form, draft, status);
    form.append(status, node('div', { className:'ss-dialog-footer' }, close, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (validate && !validate()) return;
      try {
        localStorage.setItem(session.key, JSON.stringify(draft));
      } catch {
        status.textContent = 'Could not save your sections. Try again.';
        return;
      }
      saved = true;
      dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      session.dialog = null;
      if (saved || session.needsRender) {
        const cardId = trigger.closest('article')?.dataset.videoId;
        render(session);
        const selector = cardId ? `[data-video-id="${cardId}"] summary` : '.ss-edit';
        (session.element.querySelector(selector) ?? session.element.querySelector('.ss-edit'))?.focus({ preventScroll:true });
      } else {
        trigger.focus({ preventScroll:true });
      }
    });
    dialog.append(form);
    dialog.showModal();
  }

  function editDialog(session, trigger) {
    openDialog(session, 'Edit sections', trigger, (form, draft, status) => {
      const rows = node('div', {});
      const everything = checkbox('Show Everything else', draft.everythingElse, (checked) => { draft.everythingElse = checked; });
      const recent = node('select', {},
        node('option', { value:'7', textContent:'Last 7 days' }),
        node('option', { value:'14', textContent:'Last 14 days' }));
      recent.value = draft.recentDays === 14 ? '14' : '7';
      recent.addEventListener('change', () => { draft.recentDays = Number(recent.value); });
      const add = button('Add section', () => {
        draft.sections.push(newSection(''));
        redraw();
        rows.querySelector('.ss-editor-row:last-child input')?.focus();
      });
      form.append(labeled('Show videos from', recent), everything, rows,
        node('p', { className:'ss-muted', textContent:'Assign channels from each video’s More actions menu. Title filters hide other uploads from those channels.' }), add);
      function redraw() {
        rows.replaceChildren(...draft.sections.map((section, index) => {
          const label = section.name || `section ${index + 1}`;
          const name = node('input', { required:true, maxLength:60, value:section.name });
          name.addEventListener('input', () => { section.name = name.value; });
          const filter = node('input', { maxLength:100, value:section.titleFilter, placeholder:'Any title' });
          filter.addEventListener('input', () => { section.titleFilter = filter.value; });
          function move(offset) {
            const other = index + offset;
            [draft.sections[index], draft.sections[other]] = [draft.sections[other], draft.sections[index]];
            redraw();
            rows.children[other].querySelector('input').focus();
          }
          const channels = node('div', {}, ...section.channels.map((channel) => node('span', { className:'ss-chip' },
            channel.name, icon('×', `Remove ${channel.name} from ${label}`, () => {
              section.channels = section.channels.filter((item) => item.key !== channel.key);
              redraw();
              rows.children[index].querySelector('input').focus();
            }))));
          return node('div', { className:'ss-editor-row' },
            labeled('Section name', name), labeled('Title contains', filter), channels,
            node('div', { className:'ss-controls' },
              icon('↑', `Move ${label} up`, () => move(-1), { disabled:index === 0 }),
              icon('↓', `Move ${label} down`, () => move(1), { disabled:index === draft.sections.length - 1 }),
              icon('×', `Remove ${label} section`, () => { draft.sections.splice(index, 1); redraw(); add.focus(); })));
        }));
      }
      redraw();
      return () => {
        const names = draft.sections.map((section) => section.name.trim());
        if (names.some((name) => !name) || new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
          status.textContent = 'Give each section a different, non-empty name.';
          return false;
        }
        draft.sections.forEach((section, index) => { section.name = names[index]; section.titleFilter = section.titleFilter.trim(); });
        return true;
      };
    });
  }

  function assignmentDialog(session, channel, trigger) {
    openDialog(session, channel.name, trigger, (form, draft, status) => {
      const choices = draft.sections.map((section) => checkbox(section.name,
        section.channels.some((item) => channelMatches(item, channel)), (checked) => {
          section.channels = section.channels.filter((item) => !channelMatches(item, channel));
          if (checked) section.channels.push(channel);
        }));
      const name = node('input', { maxLength:60, placeholder:'Optional' });
      form.append(node('div', { className:'ss-choices' }, ...choices), labeled('Create and add to a new section', name));
      return () => {
        const value = name.value.trim();
        if (!value) return true;
        if (draft.sections.some((section) => section.name.toLowerCase() === value.toLowerCase())) {
          status.textContent = 'A section with that name already exists.';
          return false;
        }
        const section = newSection(value);
        section.channels.push(channel);
        draft.sections.push(section);
        return true;
      };
    });
  }

  // Use YouTube's browse context and authentication, as the Watch Later script does.
  async function youtubePost(endpoint, fields, signal) {
    const headers = {
      'Content-Type':'application/json',
      'X-Origin':location.origin,
      'X-Goog-AuthUser':String(cfg('SESSION_INDEX') ?? '0'),
      'X-Youtube-Client-Name':String(cfg('INNERTUBE_CONTEXT_CLIENT_NAME') ?? '1'),
      'X-Youtube-Client-Version':String(cfg('INNERTUBE_CLIENT_VERSION') ?? ''),
    };
    const ts = Math.floor(Date.now() / 1000);
    const cookies = document.cookie.split('; ');
    const parts = [];
    for (const [scheme, name] of [['SAPISIDHASH','SAPISID'], ['SAPISID1PHASH','__Secure-1PAPISID'], ['SAPISID3PHASH','__Secure-3PAPISID']]) {
      const value = cookies.find((cookie) => cookie.startsWith(name + '='))?.slice(name.length + 1);
      if (!value) continue;
      const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${ts} ${value} ${location.origin}`));
      const digest = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      parts.push(`${scheme} ${ts}_${digest}`);
    }
    if (parts.length) headers.Authorization = parts.join(' ');
    const delegated = cfg('DELEGATED_SESSION_ID');
    if (delegated) headers['X-Goog-PageId'] = delegated;
    const response = await fetch(endpoint + '?prettyPrint=false', {
      method:'POST', credentials:'include', headers, signal,
      body:JSON.stringify({ context:cfg('INNERTUBE_CONTEXT'), ...fields }),
    });
    if (!response.ok) throw new Error('YouTube request failed');
    return response.json();
  }

  async function fetchOlder(token, signal) {
    const data = await youtubePost('/youtubei/v1/browse', { continuation:token }, signal);
    const commands = [
      ...(data.onResponseReceivedActions ?? []),
      ...(data.onResponseReceivedEndpoints ?? []),
      ...(data.onResponseReceivedCommands ?? []),
    ];
    const items = commands.flatMap((command) =>
      (command.appendContinuationItemsAction ?? command.reloadContinuationItemsCommand)?.continuationItems ?? []);
    const continuation = data.continuationContents;
    const root = continuation?.richGridContinuation ?? continuation?.sectionListContinuation ?? continuation?.gridContinuation;
    if (!commands.length && !root) throw new Error('Unexpected YouTube browse response');
    const result = feedData(root ?? items);
    const legacy = root?.continuations?.[0]?.nextContinuationData?.continuation;
    if (legacy && !result.tokens.length) result.tokens.push(legacy);
    return result;
  }

  async function loadOlder(session, pageAfterLoad) {
    const token = session.tokens[0];
    if (session.loading || !token || !cfg('INNERTUBE_CONTEXT')) return;
    const controller = new AbortController();
    session.loading = controller;
    session.notice = '';
    render(session);
    try {
      const older = await fetchOlder(token, controller.signal);
      if (state !== session || controller.signal.aborted) return;
      session.usedTokens.add(token);
      const newCards = older.cards.filter((video) => !session.videos.has(video.id));
      mergeVideos(session, older.cards);
      if (pageAfterLoad != null) session.everythingPage = pageAfterLoad;
      session.tokens = [...new Set([...older.tokens, ...session.tokens.slice(1)])]
        .filter((next) => !session.usedTokens.has(next));
      const limit = recentLimit(readSettings(session.key));
      session.notice = newCards.some((video) => ageSeconds(video.age) < limit) ? '' : session.tokens.length
        ? 'No new videos in the selected date range in this batch.' : 'No more videos in the selected date range.';
    } catch {
      if (!controller.signal.aborted) session.notice = 'Could not load older videos. Try again.';
    } finally {
      if (session.loading === controller) session.loading = null;
      if (state === session && location.pathname === path && !controller.signal.aborted) {
        render(session);
        const focus = session.element.querySelector('.ss-next-page:enabled, .ss-load:enabled') ??
          session.element.querySelector('.ss-grid, .ss-footer');
        focus?.focus({ preventScroll:true });
      }
    }
  }

  const directVisit = location.pathname === path;
  function refresh() {
    if (location.pathname !== path || cfg('LOGGED_IN') === false) {
      if (state) {
        state.loading?.abort();
        state.loading = null;
        state.dialog?.close();
        state.browse.removeAttribute('data-subscription-sections');
        if (state.element) state.element.hidden = true;
      }
      return;
    }
    const browse = document.querySelector('ytd-browse[page-subtype="subscriptions"]:not([hidden])');
    if (!browse) return;
    const key = accountKey();
    if (!state || state.browse !== browse || state.key !== key) {
      if (state) {
        state.loading?.abort();
        state.browse.removeAttribute('data-subscription-sections');
        state.element?.remove();
      }
      state = {
        key, browse, videos:new Map(), tokens:[], usedTokens:new Set(), dismissed:readDismissed(key),
        saved:new Set(), everythingPage:0, unsubscribed:[],
      };
    }
    const session = state;
    const grid = browse.querySelector('ytd-rich-grid-renderer, ytd-section-list-renderer');
    const authoritativeRoot = initialRoot(browse.data?.response ?? browse.data);
    const root = authoritativeRoot ?? grid?.data ??
      (directVisit ? initialRoot(window.ytInitialData) : null);
    let changed = false;
    if (root && root !== session.root) {
      session.root = root;
      const { cards, tokens } = feedData(root);
      if (authoritativeRoot) {
        session.loading?.abort();
        session.loading = null;
        session.videos.clear();
        session.tokens = [];
        session.usedTokens.clear();
        session.notice = '';
        changed = true;
      }
      const merged = mergeVideos(session, cards);
      changed ||= merged;
      const next = [...new Set([...session.tokens, ...tokens])].filter((token) => !session.usedTokens.has(token));
      changed ||= next.length !== session.tokens.length;
      session.tokens = next;
    }
    if (!session.tokens.length && !session.usedTokens.size) {
      session.tokens = [...new Set([...browse.querySelectorAll('ytd-continuation-item-renderer')]
        .filter((item) => !item.closest('[is-shorts], ytd-reel-shelf-renderer'))
        .map((item) => continuationToken(item.data)).filter((token) => token && !session.usedTokens.has(token)))];
      changed ||= session.tokens.length > 0;
    }
    const dom = domCards(browse);
    const domChanged = mergeVideos(session, authoritativeRoot ? dom.filter((video) => session.videos.has(video.id)) : dom);
    changed ||= domChanged;
    if (!session.videos.size && !session.element?.isConnected) return;
    if (!session.element?.isConnected) {
      session.element = node('main', { id:'subscription-sections' });
      browse.prepend(session.element);
      changed = true;
    }
    const returning = session.element.hidden;
    session.element.hidden = false;
    browse.setAttribute('data-subscription-sections', '');
    const date = Math.floor(Date.now() / (daySeconds * 1000));
    if (changed || returning || session.date !== date) {
      session.date = date;
      render(session);
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; refresh(); });
  }
  let scheduled = false;
  const style = node('style', { textContent:css });
  (document.head ?? document.documentElement).append(style);
  for (const event of ['DOMContentLoaded','yt-navigate-finish','yt-page-data-updated','visibilitychange']) document.addEventListener(event, schedule);
  window.addEventListener('popstate', schedule);
  window.addEventListener('storage', (event) => {
    if (!state || location.pathname !== path) return;
    if (event.key === state.key + ':dismissed') state.dismissed = readDismissed(state.key);
    else if (event.key !== state.key && event.key !== watchLaterCacheKey) return;
    render(state);
  });
  window.addEventListener('resize', () => {
    for (const row of state?.element?.querySelectorAll('.ss-row') ?? []) row.dispatchEvent(new Event('ss-resize'));
  });
  document.addEventListener('click', (event) => {
    for (const menu of state?.element?.querySelectorAll('details[open]') ?? []) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });
  new MutationObserver((changes) => {
    if (changes.some(({ target }) => !(target instanceof Element && target.closest('#subscription-sections')))) schedule();
  }).observe(document.documentElement, { childList:true, subtree:true, attributes:true, attributeFilter:['page-subtype','hidden'] });
  schedule();
})();
