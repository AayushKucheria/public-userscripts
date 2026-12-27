const { test, expect } = require('@playwright/test');
const path = require('node:path');
const script = path.join(__dirname, '../subscription-sections.user.js');
const origin = 'https://www.youtube.com';
const url = origin + '/feed/subscriptions';
const feed = '#subscription-sections';
const cricket = { name:'Cricket Desk', id:'UC' + 'c'.repeat(22), href:'/@cricketdesk' };
const cinema = { name:'Studio', id:'UCstudio', href:'/@studio' };
const other = { name:'Woodshop', id:'UCwoodshop', href:'/@woodshop' };
const ids = { match:'cricket0001', trailer:'trailers001', scene:'filmscene01', workshop:'workshop001', older:'oldmatch001' };

const endpoint = (channel) => ({ browseEndpoint:{ browseId:channel.id, canonicalBaseUrl:channel.href } });
const rich = (content) => ({ richItemRenderer:{ content } });
const continuation = (token) => ({ continuationItemRenderer:{
  continuationEndpoint:{ commandMetadata:{ webCommandMetadata:{ apiUrl:'/youtubei/v1/browse' } }, continuationCommand:{ token } },
} });
const legacy = (id, title, channel, age) => ({ videoRenderer:{
  videoId:id, title:{ simpleText:title }, ownerText:{ runs:[{ text:channel.name, navigationEndpoint:endpoint(channel) }] },
  publishedTimeText:{ simpleText:age }, lengthText:{ simpleText:'24:10' },
} });
const modern = (id, title, channel, age) => ({ lockupViewModel:{
  contentId:id, contentType:'LOCKUP_CONTENT_TYPE_VIDEO',
  metadata:{ lockupMetadataViewModel:{
    title:{ content:title }, metadata:{ contentMetadataViewModel:{ metadataRows:[
      { metadataParts:[{ text:{ content:channel.name, commandRuns:[
        { startIndex:0, length:channel.name.length, onTap:{ innertubeCommand:endpoint(channel) } },
      ] } }] },
      { metadataParts:[{ text:{ content:age } }] },
    ] } },
  } },
} });
const match = rich(modern(ids.match, 'Match day recap', cricket, '3 hours ago'));
const trailer = rich(modern(ids.trailer, 'Official Trailer', cinema, '2 hours ago'));
const scene = rich(legacy(ids.scene, 'Opening Scene', cinema, '1 hour ago'));
const workshop = rich(legacy(ids.workshop, 'Turning a bowl', other, '2 days ago'));
const section = (contents) => ({ richSectionRenderer:{ content:{ richShelfRenderer:{ contents } } } });
const data = { contents:{ twoColumnBrowseResultsRenderer:{ tabs:[
  { tabRenderer:{ selected:false, content:{ richGridRenderer:{ contents:[rich(legacy('wrongtab001', 'Unselected tab', other, '1 minute ago'))] } } } },
  { tabRenderer:{ selected:true, content:{ richGridRenderer:{ contents:[
    section([workshop, match, continuation('shelf-older')]), section([scene, trailer, match]), continuation('feed-older'),
  ] } } } },
] } } };

function pageMarkup(initial, signedIn, extra = '', dark = false) {
  return `<!doctype html><html${dark ? ' dark' : ''}><head><script>
    window.ytcfg = { get: key => ({ LOGGED_IN:${signedIn}, SESSION_INDEX:'0', INNERTUBE_CONTEXT:{ client:{ clientName:'WEB' } } })[key] };
    window.ytInitialData = ${JSON.stringify(initial)};
    </script></head><body style="${dark ? 'background:#0f0f0f;--yt-spec-text-primary:#000;--yt-spec-text-secondary:#505050' : ''}"><ytd-browse page-subtype="subscriptions">
      <div id="native-subscriptions"><h2>Latest</h2><h2>Most relevant</h2><button>Show more</button>${extra}</div>
    </ytd-browse></body></html>`;
}

async function setup(page, { initial = data, signedIn = true, failures = 0, navigate = url, extra, dark, saves, saveFailures = 0, unsubscribes } = {}) {
  const calls = [];
  await page.route(origin + '/**', async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname === '/youtubei/v1/subscription/unsubscribe' && unsubscribes) {
      unsubscribes.push(request.postDataJSON());
      return route.fulfill({ json:unsubscribes.length === 1 ? { status:'STATUS_FAILED' } : {} });
    }
    if (new URL(request.url()).pathname === '/youtubei/v1/browse/edit_playlist' && saves) {
      saves.push(request.postDataJSON());
      return route.fulfill({ json:{ status:saves.length <= saveFailures ? 'STATUS_FAILED' : 'STATUS_SUCCEEDED' } });
    }
    if (new URL(request.url()).pathname === '/youtubei/v1/browse') {
      calls.push(request.postDataJSON().continuation);
      if (calls.length <= failures) return route.fulfill({ status:503 });
      return route.fulfill({ json:{ onResponseReceivedActions:[{ appendContinuationItemsAction:{ continuationItems:[
        match, rich(legacy(ids.older, 'Yesterday’s match', cricket, '1 day ago')),
      ] } }] } });
    }
    return route.fulfill({ contentType:'text/html', body:pageMarkup(initial, signedIn, extra, dark) });
  });
  await page.route('https://i.ytimg.com/**', (route) => route.fulfill({status:204}));
  await page.addInitScript({path:script});
  await page.goto(navigate);
  return calls;
}

const videos = (locator) => locator.locator('.ss-title').allTextContents();
const group = (page, name) => page.locator(feed + ' section').filter({ has:page.getByRole('heading', { name, exact:true }) });
async function assign(page, cardId) {
  const card = page.locator(`[data-video-id="${cardId}"]`).first();
  await card.locator('summary[aria-label="More actions"]').click();
  await card.getByRole('button', { name:'Choose sections' }).click();
}
async function createFromCard(page, channel, id, name) {
  await assign(page, id);
  await expect(page.getByRole('dialog')).toHaveAccessibleName(channel);
  await page.getByLabel('Create and add to a new section').fill(name);
  await page.getByRole('button', {name:'Save',exact:true}).click();
}

test('replaces native shelves, deduplicates cards, and creates a section from a video', async ({page}) => {
  const requests = await setup(page);
  await expect(page.getByRole('heading', {name:'Subscriptions',exact:true})).toBeVisible();
  await expect(page.getByRole('heading', {name:'Latest',exact:true})).toBeHidden();
  await expect(page.getByRole('heading', {name:'Most relevant',exact:true})).toBeHidden();
  await expect(page.getByRole('button', {name:'Show more',exact:true})).toBeHidden();
  expect(await videos(group(page, 'Everything else'))).toEqual(['Opening Scene','Official Trailer','Match day recap','Turning a bowl']);
  await expect(page.getByRole('link',{name:'All subscriptions'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'YouTube view'})).toHaveCount(0);
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  expect(await videos(group(page, 'Cricket'))).toEqual(['Match day recap']);
  expect(await videos(group(page, 'Everything else'))).not.toContain('Match day recap');
  await page.reload();
  await expect(group(page, 'Cricket')).toBeVisible();
  await expect(page.locator(`[data-video-id="${ids.match}"]`)).toHaveCount(1);
  expect(requests).toEqual([]);
});

test('edit, reorder and filter sections without leaking filtered uploads into Everything else', async ({page}) => {
  await setup(page);
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  await createFromCard(page, cinema.name, ids.trailer, 'Trailers');
  await page.getByRole('button',{name:'Edit sections'}).click();
  await page.getByLabel('Title contains').nth(1).fill('TRAILER');
  await page.getByRole('button',{name:'Move Trailers up'}).click();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  expect(await page.locator(feed + ' section h2').allTextContents()).toEqual(['Trailers','Cricket','Everything else']);
  expect(await videos(group(page, 'Trailers'))).toEqual(['Official Trailer']);
  await expect(page.getByRole('link', {name:'Opening Scene'})).toHaveCount(0);

  await page.getByRole('button',{name:'Edit sections'}).click();
  await page.getByLabel('Show Everything else').uncheck();
  await page.getByRole('button',{name:'Cancel'}).click();
  await expect(group(page, 'Everything else')).toBeVisible();

  await page.getByRole('button',{name:'Edit sections'}).click();
  await page.getByRole('button',{name:'Add section',exact:true}).click();
  await page.getByLabel('Section name').last().fill('Favorites');
  await page.getByLabel('Show Everything else').uncheck();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(group(page, 'Everything else')).toHaveCount(0);
  await assign(page, ids.match);
  await page.getByLabel('Favorites',{exact:true}).check();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  expect(await videos(group(page, 'Favorites'))).toEqual(['Match day recap']);
  await expect(group(page,'Favorites')).toBeVisible();
});

test('named sections scroll sideways and Everything else wraps into a grid in dark mode', async ({page}) => {
  await page.setViewportSize({width:980,height:850});
  const initial = structuredClone(data);
  const grid = initial.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer;
  grid.contents.unshift(...Array.from({length:8}, (_, index) =>
    rich(legacy('crick' + String(index).padStart(6, '0'), 'Cricket episode ' + index, cricket, '4 hours ago'))));
  grid.contents.unshift(...Array.from({length:6}, (_, index) =>
    rich(legacy('shops' + String(index).padStart(6, '0'), 'Workshop episode ' + index, other, '2 days ago'))));
  const calls = await setup(page, {initial,dark:true});
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  const section = group(page, 'Cricket');
  const row = section.getByLabel('Cricket videos', {exact:true});
  await expect(section.getByRole('heading')).toHaveCSS('color','rgb(241, 241, 241)');
  await expect(section.getByRole('link',{name:'Match day recap'})).toHaveCSS('color','rgb(241, 241, 241)');
  await expect(section.getByRole('link',{name:'Cricket Desk'}).first()).toHaveCSS('color','rgb(177, 177, 177)');
  expect(await row.locator('article').count()).toBe(9);
  expect(await row.locator('article').evaluateAll((cards) => new Set(cards.map((card) => card.offsetTop)).size)).toBe(1);
  await section.getByRole('button',{name:'Scroll Cricket right'}).click();
  await expect.poll(() => row.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await section.getByRole('button',{name:'Scroll Cricket left'}).click();
  await expect.poll(() => row.evaluate((element) => element.scrollLeft)).toBeLessThan(2);
  const everything = group(page, 'Everything else');
  await expect(everything.locator('.ss-grid article')).toHaveCount(9);
  await expect(everything.getByRole('button', { name:/Scroll Everything else/ })).toHaveCount(0);
  const layout = await everything.locator('.ss-grid').evaluate((grid) => ({
    rows:new Set([...grid.children].map((card) => card.offsetTop)).size,
    columns:new Set([...grid.children].map((card) => card.offsetLeft)).size,
    overflow:grid.scrollWidth > grid.clientWidth,
  }));
  expect(layout.rows).toBe(3);
  expect(layout.columns).toBe(3);
  expect(layout.overflow).toBe(false);
  const rowCard = await row.locator('article').first().boundingBox();
  const gridCard = await everything.locator('article').first().boundingBox();
  expect(Math.abs(rowCard.width - gridCard.width)).toBeLessThan(1);
  expect(await page.locator(feed + ' section h2').allTextContents()).toEqual(['Cricket','Everything else']);
  expect(calls).toEqual([]);
});

test('Everything else pages newest-first and clears exactly the displayed videos with Undo', async ({page}) => {
  const initial = structuredClone(data);
  const grid = initial.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer;
  const uploads = Array.from({length:24}, (_, index) =>
    rich(legacy('batch' + String(index).padStart(6, '0'), 'Upload ' + index, other, (index + 1) + ' hours ago')));
  grid.contents = [match, ...uploads.reverse(), continuation('feed-older')];
  const requests = await setup(page, {initial});
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  const everything = group(page, 'Everything else');
  const current = () => videos(everything);
  const titles = (start, end) => Array.from({length:end-start}, (_, index) => 'Upload ' + (index + start));
  const clear = everything.getByRole('button', {name:'Clear page',exact:true});
  const gridView = everything.getByLabel('Everything else videos', {exact:true});
  expect(await current()).toEqual(titles(0,9));
  expect((await clear.boundingBox()).width).toBeGreaterThan(32);
  await everything.locator('[data-video-id="batch000000"]').getByRole('button', {name:'Dismiss video'}).click();
  await gridView.press('ArrowRight');
  expect(await current()).toEqual(titles(10,19));
  await expect(gridView).toBeFocused();
  await clear.click();
  await expect(page.getByRole('status')).toHaveText('9 videos dismissed.');
  expect(await current()).toEqual(titles(19,24));
  await page.getByRole('button', {name:'Undo',exact:true}).click();
  expect(await current()).toEqual(titles(10,19));
  await expect(clear).toBeFocused();
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('subscription-sections:0|:dismissed'))))).toEqual(['batch000000']);
  await clear.click();
  await page.reload();
  await expect(everything.locator('.ss-grid article')).toHaveCount(9);
  expect(await current()).toEqual(titles(1,10));
  await everything.getByRole('button', {name:'Next Everything else page'}).click();
  expect(await current()).toEqual(titles(19,24));
  await expect(everything.getByRole('button', {name:'Next Everything else page'})).toHaveAttribute('title','Load the next batch from YouTube');
  await clear.click();
  expect(await current()).toEqual(titles(1,10));
  await expect(page.getByRole('link',{name:'Match day recap'})).toBeVisible();
  expect(requests).toEqual([]);
});

test('dismisses the video across sections, supports Undo, and preserves the channel after reload', async ({page}) => {
  const requests = await setup(page);
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  await createFromCard(page, cricket.name, ids.match, 'Favorites');
  const copies = page.locator(`[data-video-id="${ids.match}"]`);
  await expect(copies).toHaveCount(2);
  await copies.first().getByRole('button',{name:'Dismiss video'}).click();
  await expect(copies).toHaveCount(0);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(copies).toHaveCount(2);
  await copies.first().getByRole('button',{name:'Dismiss video'}).click();
  await page.reload();
  await expect(group(page,'Cricket')).toBeVisible();
  await expect(copies).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.getByRole('button',{name:'Next Everything else page'}).click();
  await expect(group(page,'Cricket').getByRole('link',{name:'Yesterday’s match'})).toBeVisible();
  await expect(copies).toHaveCount(0);
});

test('clears a named section including offscreen cards, and Undo restores only that batch', async ({page}) => {
  const initial = structuredClone(data);
  const grid = initial.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer;
  grid.contents.unshift(...Array.from({length:5}, (_, index) =>
    rich(legacy('crick' + String(index).padStart(6, '0'), 'Cricket episode ' + index, cricket, '4 hours ago'))));
  const requests = await setup(page, {initial});
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  await createFromCard(page, cricket.name, ids.match, 'Favorites');
  const cricketSection = group(page, 'Cricket');
  const favorites = group(page, 'Favorites');
  const clear = cricketSection.getByRole('button', {name:'Clear section',exact:true});
  await expect(cricketSection.getByRole('button',{name:'Scroll Cricket right'})).toBeEnabled();
  await cricketSection.locator(`[data-video-id="${ids.match}"]`).getByRole('button',{name:'Dismiss video'}).click();
  await clear.click();
  await expect(page.getByRole('status')).toHaveText('5 videos dismissed.');
  await expect(cricketSection.locator('article')).toHaveCount(0);
  await expect(favorites.locator('article')).toHaveCount(0);
  await expect(group(page,'Everything else').getByRole('link',{name:'Official Trailer'})).toBeVisible();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(clear).toBeFocused();
  await expect(cricketSection.locator('article')).toHaveCount(5);
  await expect(favorites.locator('article')).toHaveCount(5);
  await expect(cricketSection.getByRole('link',{name:'Match day recap'})).toHaveCount(0);
  await clear.click();
  await page.reload();
  await expect(cricketSection.getByText('No matching videos loaded.')).toBeVisible();
  expect(requests).toEqual([]);
});

test('hides a saved Watch Later video after success and across reloads, while failed saves keep the card', async ({page}) => {
  const saves = [];
  const requests = await setup(page, {saves,saveFailures:1});
  const card = page.locator(`[data-video-id="${ids.match}"]`);
  const save = card.getByRole('button',{name:'Save to Watch Later',exact:true});
  await expect(save).toBeEnabled();
  expect(saves).toHaveLength(0);
  await save.click();
  await expect(page.getByRole('status')).toHaveText('Could not save to Watch Later. Try again.');
  expect(saves).toHaveLength(1);
  await save.click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Saved to Watch Later.');
  expect(saves).toHaveLength(2);
  expect(saves[1]).toMatchObject({playlistId:'WL',actions:[{action:'ACTION_ADD_VIDEO',addedVideoId:ids.match}]});
  await page.reload();
  await expect(page.getByRole('link',{name:'Official Trailer'})).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('reuses same-account Watch Later cards and responds to My Collection cache updates', async ({page,context}) => {
  const playlistReads = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/playlist' && url.searchParams.get('list') === 'WL') playlistReads.push(url.pathname);
  });
  await page.addInitScript((videoId) => {
    if (!localStorage.getItem('wl-feed:day')) {
      localStorage.setItem('wl-feed:day',JSON.stringify({account:'0||true',wl:[{id:videoId}]}));
    }
  }, ids.match);
  await setup(page);
  await expect(page.getByRole('link',{name:'Official Trailer'})).toBeVisible();
  await expect(page.locator(`[data-video-id="${ids.match}"]`)).toHaveCount(0);
  const otherTab = await context.newPage();
  try {
    await otherTab.route(origin + '/**',(route) => route.fulfill({ contentType:'text/html', body:'<!doctype html>' }));
    await otherTab.goto(origin + '/');
    await otherTab.evaluate((id) => localStorage.setItem('wl-feed:day',JSON.stringify({account:'1||true',wl:[{id}]})), ids.trailer);
    await expect(page.getByRole('link',{name:'Match day recap'})).toBeVisible();
    await expect(page.getByRole('link',{name:'Official Trailer'})).toBeVisible();
    await otherTab.evaluate((id) => localStorage.setItem('wl-feed:day',JSON.stringify({account:'0||true',wl:[{id}]})), ids.trailer);
    await expect(page.locator(`[data-video-id="${ids.trailer}"]`)).toHaveCount(0);
    await expect(page.getByRole('link',{name:'Match day recap'})).toBeVisible();
    expect(playlistReads).toEqual([]);
  } finally { await otherTab.close(); }
});

test('the next arrow loads one continuation at the end and retries only on another click', async ({page}) => {
  const requests = await setup(page, {failures:1});
  await createFromCard(page, cricket.name, ids.match, 'Cricket');
  const more = page.getByRole('button',{name:'Next Everything else page'});
  await more.scrollIntoViewIfNeeded();
  expect(requests).toEqual([]);
  await more.click();
  await expect(page.getByRole('status')).toHaveText('Could not load older videos. Try again.');
  expect(requests).toEqual(['feed-older']);
  await more.click();
  await expect(page.getByRole('link',{name:'Yesterday’s match'})).toBeVisible();
  expect(requests).toEqual(['feed-older','feed-older']);
  expect(await videos(group(page,'Cricket'))).toEqual(['Match day recap','Yesterday’s match']);
  await expect(more).toBeDisabled();
  await expect(page.getByRole('button',{name:'Load more videos'})).toHaveCount(0);
});

test('recent window is adjustable and expired dismissals are pruned on the next visit', async ({page}) => {
  const initial = structuredClone(data);
  const grid = initial.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer;
  grid.contents.push(
    rich(legacy('eightdays01','Eight days ago',other,'8d ago')),
    rich(legacy('twowksold01','Too old',other,'15 days ago')),
    rich(legacy('unknown0001','No publish age',other,'')),
  );
  const dismissalKey = 'subscription-sections:0|:dismissed';
  const now = new Date('2026-12-27T10:00:00Z');
  await page.clock.setSystemTime(now);
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(['workshop001']));
  }, dismissalKey);
  await setup(page, {initial});
  await expect(page.getByRole('link',{name:'Match day recap'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Turning a bowl'})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Eight days ago'})).toHaveCount(0);
  const migrated = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), dismissalKey);
  expect(Object.keys(migrated)).toEqual(['workshop001']);
  expect(migrated.workshop001).toBeGreaterThanOrEqual(now.getTime());
  await page.getByRole('button',{name:'Edit sections'}).click();
  await page.getByLabel('Show videos from').selectOption('14');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('link',{name:'Eight days ago'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Too old'})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'No publish age'})).toHaveCount(0);
  await page.clock.setSystemTime(new Date('2027-01-11T10:00:00Z'));
  await page.reload();
  await expect(page.getByRole('link',{name:'Eight days ago'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Turning a bowl'})).toBeVisible();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), dismissalKey)).toEqual({});
});

test('unsubscribes only after confirmation and preserves the feed on a request failure', async ({page}) => {
  const unsubscribes = [];
  await setup(page,{unsubscribes});
  const card = page.locator(`[data-video-id="${ids.match}"]`).first();
  async function openConfirmation() {
    await card.locator('summary').click();
    await card.getByRole('button',{name:'Unsubscribe from channel'}).click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Unsubscribe from Cricket Desk?');
  }
  await openConfirmation();
  await page.getByRole('button',{name:'Cancel'}).click();
  expect(unsubscribes).toEqual([]);
  await openConfirmation();
  await page.getByRole('button',{name:'Unsubscribe',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Could not unsubscribe. Try again.');
  await expect(card).toBeVisible();
  await page.getByRole('button',{name:'Unsubscribe',exact:true}).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Official Trailer'})).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Unsubscribed from Cricket Desk.');
  expect(unsubscribes.map((request) => request.channelIds)).toEqual([[cricket.id],[cricket.id]]);
});

test('mounts on in-page navigation and hides its UI when leaving Subscriptions', async ({page}) => {
  const requests = await setup(page, {initial:null,navigate:origin + '/'});
  await expect(page.locator(feed)).toHaveCount(0);
  await page.evaluate((response) => {
    const browse = document.querySelector('ytd-browse');
    browse.data = response;
    history.pushState({}, '', '/feed/subscriptions');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  }, data);
  await expect(page.getByRole('link',{name:'Match day recap'})).toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, '', '/watch?v=cricket0001');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await expect(page.locator(feed)).toBeHidden();
  await page.evaluate(() => {
    history.pushState({}, '', '/feed/subscriptions');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await expect(page.getByRole('link',{name:'Match day recap'})).toBeVisible();
  expect(requests).toEqual([]);
});

test('preserves a plain byline and the video menu when channel identity is missing', async ({page}) => {
  const initial = structuredClone(data);
  const card = modern('plainname01','A video with a plain byline',other,'1 day ago');
  delete card.lockupViewModel.metadata.lockupMetadataViewModel.metadata
    .contentMetadataViewModel.metadataRows[0].metadataParts[0].text.commandRuns;
  const grid = initial.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer;
  grid.contents.unshift(rich(card));
  await setup(page,{initial});
  const target = page.locator('[data-video-id="plainname01"]');
  await expect(target.getByText('Woodshop',{exact:true})).toBeVisible();
  await target.locator('summary').click();
  await expect(target.getByRole('link',{name:'Open video in new tab'})).toHaveAttribute('href','/watch?v=plainname01');
  await expect(target.getByRole('button',{name:'Unsubscribe from channel'})).toHaveCount(0);
});

test('honors explicit unsubscribed channel status and replaces stale cards on a fresh native feed', async ({page}) => {
  const initial = structuredClone(data);
  const unavailable = legacy('unsubvid001','Old upload from an unfollowed channel',cricket,'1 day ago');
  unavailable.videoRenderer.subscribeButton = { subscribeButtonRenderer:{ channelId:cricket.id, subscribed:false } };
  const initialGrid = initial.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer;
  initialGrid.contents.unshift(rich(unavailable));
  const extra = '<yt-lockup-view-model><a class="yt-lockup-metadata-view-model__title" href="/watch?v=filmscene01">Opening Scene</a><a href="/@studio">Studio</a><div id="metadata-line"><span>1 hour ago</span></div></yt-lockup-view-model>';
  const requests = await setup(page,{initial,extra});
  await expect(page.getByRole('link',{name:'Official Trailer'})).toBeVisible();
  await expect(page.locator('[data-video-id="unsubvid001"]')).toHaveCount(0);
  await expect(page.locator('[data-video-id="cricket0001"]')).toHaveCount(0);
  await expect(page.locator('[data-video-id="filmscene01"]')).toBeVisible();
  await page.evaluate((response) => {
    document.querySelector('ytd-browse').data = response;
    document.dispatchEvent(new Event('yt-page-data-updated'));
  }, { richGridRenderer:{ contents:[workshop] } });
  await expect(page.locator('[data-video-id="workshop001"]')).toBeVisible();
  await expect(page.locator('[data-video-id="filmscene01"]')).toHaveCount(0);
  await expect(page.locator('[data-video-id="trailers001"]')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('uses rendered cards as a fallback and leaves the signed-out view available', async ({page, browser}) => {
  const extra = '<yt-lockup-view-model><a class="yt-lockup-metadata-view-model__title" href="/watch?v=workshop001">Turning a bowl</a><a href="/@woodshop">Woodshop</a><div id="metadata-line"><span>2d ago</span></div></yt-lockup-view-model>';
  await setup(page, {initial:null,extra});
  await createFromCard(page, other.name, ids.workshop, 'Workshop');
  expect(await videos(group(page,'Workshop'))).toEqual(['Turning a bowl']);

  const context = await browser.newContext();
  try {
    const signedOut = await context.newPage();
    const requests = await setup(signedOut, {signedIn:false});
    await expect(signedOut.locator(feed)).toHaveCount(0);
    await expect(signedOut.locator('#native-subscriptions')).toBeVisible();
    expect(requests).toEqual([]);
  } finally { await context.close(); }
});
