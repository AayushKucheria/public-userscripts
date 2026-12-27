const {test,expect}=require('@playwright/test');
const fs=require('node:fs');const path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../watch-later.user.js'),'utf8');
// Fixtures mirror response shapes measured on live YouTube (2026-10-18).
const removeMenu=id=>({menuRenderer:{items:[{menuServiceItemRenderer:{serviceEndpoint:{playlistEditEndpoint:{actions:[{setVideoId:'set-'+id,action:'ACTION_REMOVE_VIDEO'}]}}}}]}});
const video=(id,{pct,own}={})=>({playlistVideoRenderer:{videoId:id,setVideoId:'set-'+id,isPlayable:true,title:{runs:[{text:'Video '+id}]},shortBylineText:{runs:[{text:'Test channel'}]},lengthText:{simpleText:'12:34'},
 thumbnail:{thumbnails:[{url:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}]},thumbnailOverlays:pct?[{thumbnailOverlayResumePlaybackRenderer:{percentDurationWatched:pct}}]:[],...(own?{menu:removeMenu(id)}:{})}});
const lockup=id=>({richItemRenderer:{content:{lockupViewModel:{contentId:id,contentType:'LOCKUP_CONTENT_TYPE_VIDEO',metadata:{lockupMetadataViewModel:{title:{content:'Channel video '+id}}},
 contentImage:{thumbnailViewModel:{image:{sources:[{url:'https://i.ytimg.com/vi/'+id+'/hq.jpg'}]},overlays:[{thumbnailBottomOverlayViewModel:{badges:[{thumbnailBadgeViewModel:{text:'9:99'}}]}}]}}}}}});
const chip=t=>({chipViewModel:{text:t,tapCommand:{innertubeCommand:{continuationCommand:{token:'tok-'+t}}}}});
const data=d=>`<script>var ytInitialData = ${JSON.stringify(d)};</script>`;
const CFG=loggedIn=>`<script>window.ytcfg={get:k=>({LOGGED_IN:${loggedIn},INNERTUBE_CONTEXT:{client:{clientName:'WEB',clientVersion:'test'}},INNERTUBE_CONTEXT_CLIENT_NAME:1,INNERTUBE_CLIENT_VERSION:'test',SESSION_INDEX:'0'})[k]};</script>`;
const HOME='<ytd-app><ytd-page-manager><ytd-browse page-subtype="home"><div id="original">Recommendations</div></ytd-browse></ytd-page-manager></ytd-app>';

async function setup(page,{failure=false,delay=0,empty=false,loggedIn=true,first=null,mix=null,random=null,html=HOME,url='/'}={}){
 let wl=empty?[]:['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc'];const s={reqs:[],edits:[]};
 await page.route('https://www.youtube.com/**',async route=>{
  const req=route.request();const u=new URL(req.url());
  if(req.resourceType()!=='document')s.reqs.push(u.pathname+u.search);
  if(u.pathname==='/playlist'&&req.resourceType()!=='document'){
   const list=u.searchParams.get('list');
   if(list==='WL')return route.fulfill({contentType:'text/html',body:data({contents:{playlistVideoListRenderer:{contents:[...(first||wl.slice(0,2).map(id=>video(id))),...(wl.length>2&&!first?[{continuationItemRenderer:{continuationEndpoint:{continuationCommand:{token:'next'}}}}]:[])]}}})});
   if(list==='PLtheirs')return route.fulfill({contentType:'text/html',body:data({contents:[lockup('theirs00001'),lockup('theirs00002')]})});
   if(list==='PLmine')return route.fulfill({contentType:'text/html',body:data({contents:[video('mmmmmmmmmm1',{own:true}),video('mmmmmmmmmm2',{own:true})]})});
  }
  if(u.pathname==='/channel/UCchan/videos')return route.fulfill({contentType:'text/html',body:data({header:{chips:['Latest','Popular','Oldest'].map(chip)},contents:[lockup('latest00001')]})});
  if(u.pathname==='/youtubei/v1/browse'){
   const tok=req.postDataJSON().continuation;
   if(tok==='tok-Popular')return route.fulfill({json:{onResponseReceivedActions:[{reloadContinuationItemsCommand:{continuationItems:[lockup('popular0001'),lockup('popular0002')]}}]}});
   return route.fulfill({json:{onResponseReceivedActions:[{appendContinuationItemsAction:{continuationItems:wl.slice(2).map(id=>video(id))}}]}});
  }
  if(u.pathname==='/youtubei/v1/browse/edit_playlist'){
   const body=req.postDataJSON();const action=body.actions[0];s.edits.push({playlistId:body.playlistId,...action,auth:req.headers()['authorization']});
   await new Promise(r=>setTimeout(r,delay));
   if(failure&&action.action==='ACTION_REMOVE_VIDEO')return route.fulfill({status:500,json:{error:{}}});
   if(action.action==='ACTION_REMOVE_VIDEO')wl=wl.filter(id=>'set-'+id!==action.setVideoId);
   return route.fulfill({json:{status:'STATUS_SUCCEEDED'}});
  }
  return route.fulfill({contentType:'text/html',body:`<!doctype html><html><head>${CFG(loggedIn)}</head><body>${html}</body></html>`});
 });
 await page.route('https://i.ytimg.com/**',r=>r.fulfill({status:204}));
 await page.context().addCookies([{name:'SAPISID',value:'fixture',domain:'.youtube.com',path:'/'}]);
 await page.addInitScript(mix=>{if(mix&&!localStorage.getItem('wl-feed:homeMix'))localStorage.setItem('wl-feed:homeMix',JSON.stringify(mix));},mix);
 if(random!=null)await page.addInitScript(r=>{Math.random=()=>r},random);
 await page.addInitScript(script);
 await page.goto('https://www.youtube.com'+url);
 return s;
}
const ids=page=>page.locator('.wl-card').evaluateAll(es=>es.map(e=>e.dataset.id));
const sorts=s=>s.edits.filter(e=>e.action==='ACTION_SET_PLAYLIST_VIDEO_ORDER');

test('first visit of the day re-sorts once and loads one page; later visits that day make no requests',async({page})=>{
 const s=await setup(page);await expect(page.locator('.wl-card')).toHaveCount(2);
 await expect(page.locator('#original')).toBeHidden();await expect(page.locator('.wl-heading')).toHaveText('My Collection');
 expect(sorts(s)).toHaveLength(1);expect(sorts(s)[0]).toMatchObject({playlistId:'WL'});expect(sorts(s)[0].playlistVideoOrder).toBeGreaterThanOrEqual(1);
 expect(s.reqs.filter(r=>r.startsWith('/playlist'))).toHaveLength(1);
 const before=await ids(page);const n=s.reqs.length;
 await page.reload();await expect(page.locator('.wl-card')).toHaveCount(2);
 expect(await ids(page)).toEqual(before);expect(s.reqs.length).toBe(n);
});
test('a new day brings a new batch with one more re-sort',async({page})=>{
 await page.clock.setSystemTime(new Date('2026-10-18T10:00:00'));
 const s=await setup(page);await expect(page.locator('.wl-card')).toHaveCount(2);expect(sorts(s)).toHaveLength(1);
 // Leave first: with the home page open, the midnight rollover itself (correctly) starts the new batch.
 await page.goto('about:blank');await page.clock.setSystemTime(new Date('2026-10-19T09:00:00'));
 await page.goto('https://www.youtube.com/');await expect(page.locator('.wl-card')).toHaveCount(2);
 await expect.poll(()=>sorts(s).length).toBe(2);expect(s.reqs.filter(r=>r.startsWith('/playlist'))).toHaveLength(2);
});
test('Show more deals from loaded videos and fetches one page only when they run out; removal persists',async({page})=>{
 const s=await setup(page);await expect(page.locator('.wl-card')).toHaveCount(2);
 await page.getByRole('button',{name:'Show more',exact:true}).click();
 await expect(page.locator('.wl-card')).toHaveCount(1);await expect(page.locator('.wl-card')).toHaveAttribute('data-id','ccccccccccc');
 expect(s.reqs.filter(r=>r.startsWith('/youtubei/v1/browse?'))).toHaveLength(1);
 await page.getByRole('button',{name:'Show more',exact:true}).click();await expect(page.locator('.wl-card')).toHaveCount(2);
 expect(s.reqs.filter(r=>r.startsWith('/youtubei/v1/browse?'))).toHaveLength(1);
 const gone=(await ids(page))[0];
 await page.locator(`[data-id="${gone}"]`).getByRole('button',{name:'Remove from Watch Later'}).click();
 await expect(page.locator('.wl-card')).toHaveCount(1);
 const removal=s.edits.find(e=>e.action==='ACTION_REMOVE_VIDEO');expect(removal).toMatchObject({playlistId:'WL',setVideoId:'set-'+gone});
 expect(removal.auth).toMatch(/^SAPISIDHASH \d+_[0-9a-f]{40}$/);
 await page.reload();await expect(page.locator('.wl-card')).toHaveCount(1);await expect(page.locator(`[data-id="${gone}"]`)).toHaveCount(0);
});
test('failed removal keeps the card and allows retry; buttons blocked while running',async({page})=>{
 const s=await setup(page,{failure:true,delay:500});await expect(page.locator('.wl-card')).toHaveCount(2);
 const button=page.locator('.wl-card').first().locator('.wl-remove');await button.click();await expect(button).toBeDisabled();await expect(button).toHaveAttribute('aria-label','Removing…');
 await expect(page.locator('.wl-card').first()).toContainText('Something went wrong');await expect(button).toBeEnabled();await expect(button).toHaveAttribute('aria-label','Remove from Watch Later');
 expect(s.edits.filter(e=>e.action==='ACTION_REMOVE_VIDEO')).toHaveLength(1);await expect(page.locator('.wl-card')).toHaveCount(2);
});
test('SPA return keeps the batch without requests and remounts after DOM replacement',async({page})=>{
 const s=await setup(page);await expect(page.locator('.wl-card')).toHaveCount(2);const before=await ids(page);const n=s.reqs.length;
 await page.evaluate(()=>{history.pushState({},'','/watch?v=aaaaaaaaaaa');document.dispatchEvent(new Event('yt-navigate-finish'));});await expect(page.locator('#wl-feed')).toBeHidden();await expect(page.locator('#original')).toBeVisible();
 await page.evaluate(()=>{history.pushState({},'','/');document.querySelector('ytd-browse').innerHTML='<div id="original">New recommendations</div>';document.dispatchEvent(new Event('yt-navigate-finish'));});
 await expect(page.locator('.wl-card')).toHaveCount(2);expect(await ids(page)).toEqual(before);expect(s.reqs.length).toBe(n);
});
test('empty collection is explicit',async({page})=>{await setup(page,{empty:true});await expect(page.locator('#wl-feed')).toContainText('Your collection is empty');});
test('signed out shows sign-in guidance and makes no requests',async({page})=>{const s=await setup(page,{loggedIn:false});await expect(page.locator('#wl-feed')).toContainText('Sign in to YouTube');expect(s.reqs).toHaveLength(0);});
test('watched videos are shown normally with a progress bar',async({page})=>{
 await setup(page,{first:[video('aaaaaaaaaaa',{pct:95}),video('bbbbbbbbbbb',{pct:40}),video('kkkkkkkkkkk')]});
 await expect(page.locator('.wl-card')).toHaveCount(3);
 await expect(page.locator('[data-id="aaaaaaaaaaa"] .wl-progress')).toHaveAttribute('style',/width:\s*95%/);
 await expect(page.locator('[data-id="kkkkkkkkkkk"] .wl-progress')).toHaveCount(0);
});
test('Home Mix playlist videos mix in with Remove from playlist and Remove playlist from Home Mix',async({page})=>{
 const s=await setup(page,{mix:[{type:'playlist',id:'PLmine',title:'Mine'}]});
 await expect(page.locator('.wl-card')).toHaveCount(4);await expect(page.locator('.wl-card[data-kind="playlist"]')).toHaveCount(2);
 expect(s.reqs.filter(r=>r.startsWith('/playlist'))).toHaveLength(2);
 const m1=page.locator('[data-id="mmmmmmmmmm1"]');
 await expect(m1.getByRole('button',{name:'Save to Watch Later'})).toHaveCount(0);
 await m1.getByRole('button',{name:'Remove from Mine'}).click();await expect(m1).toHaveCount(0);
 expect(s.edits.find(e=>e.action==='ACTION_REMOVE_VIDEO')).toMatchObject({playlistId:'PLmine',setVideoId:'set-mmmmmmmmmm1'});
 await page.locator('[data-id="mmmmmmmmmm2"]').getByRole('button',{name:'Remove playlist from Home Mix'}).click();
 await expect(page.locator('.wl-card[data-kind="playlist"]')).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([]);
 await page.reload();await expect(page.locator('.wl-card[data-kind="playlist"]')).toHaveCount(0);
});
test('Home Mix channel can come from its Popular videos; cards offer Save to Watch Later',async({page})=>{
 const s=await setup(page,{mix:[{type:'channel',id:'UCchan',title:'Chan'}],random:0.5});
 await expect(page.locator('.wl-card[data-kind="channel"]')).toHaveCount(2);
 expect(s.reqs).toContain('/channel/UCchan/videos');expect(s.reqs.filter(r=>r.startsWith('/youtubei/v1/browse?'))).toHaveLength(1);
 const c=page.locator('[data-id="popular0001"]');await expect(c).toContainText('Chan');
 await expect(c.getByRole('button',{name:'Remove channel from Home Mix'})).toBeVisible();
 await c.getByRole('button',{name:'Save to Watch Later'}).click();await expect(c.getByRole('button',{name:'Saved to Watch Later'})).toBeDisabled();
 expect(s.edits.find(e=>e.action==='ACTION_ADD_VIDEO')).toMatchObject({playlistId:'WL',addedVideoId:'popular0001'});
});
test('dismiss a Home Mix video locally, undo it, and keep it hidden in later batches', async ({page}) => {
 const source = [{type:'channel',id:'UCchan',title:'Chan'}];
 await page.clock.setSystemTime(new Date('2026-12-27T10:00:00'));
 const fixture = await setup(page, {
  mix: source,
  random: 0.5,
  first: Array.from({length:16}, (_, index) => video(`watchlist${String(index).padStart(2, '0')}`)),
 });
 const dismissed = page.locator('[data-id="popular0001"]');
 const other = page.locator('[data-id="popular0002"]');
 const dismiss = dismissed.getByRole('button', {name:'Dismiss video from My Collection'});
 await expect(dismissed).toBeVisible();
 const requests = fixture.reqs.length;
 await dismiss.focus();
 await page.keyboard.press('Enter');
 await expect(dismissed).toHaveCount(0);
 await expect(other).toBeVisible();
 await expect(page.getByRole('button', {name:'Undo', exact:true})).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(dismiss).toBeFocused();
 expect(fixture.reqs).toHaveLength(requests);

 await dismiss.click();
 await page.reload();
 await expect(other).toBeVisible();
 await expect(dismissed).toHaveCount(0);
 await page.getByRole('button', {name:'Show more', exact:true}).click();
 await expect(page.locator('.wl-card').first()).toBeVisible();
 await expect(dismissed).toHaveCount(0);

 await page.goto('about:blank');
 await page.clock.setSystemTime(new Date('2026-12-28T10:00:00'));
 await page.goto('https://www.youtube.com/');
 await expect(other).toBeVisible();
 await expect(dismissed).toHaveCount(0);
 expect(await page.evaluate(() => JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual(source);
 expect(fixture.edits.every(edit => edit.action === 'ACTION_SET_PLAYLIST_VIDEO_ORDER')).toBe(true);
});

test('dismissing the only Home Mix card leaves the source in place and supports Undo', async ({page}) => {
 const source = [{type:'channel',id:'UCchan',title:'Chan'}];
 const fixture = await setup(page, {mix:source,empty:true,random:0});
 const card = page.locator('[data-id="latest00001"]');
 await card.getByRole('button', {name:'Dismiss video from My Collection'}).click();
 await expect(page.locator('#wl-feed')).toContainText('Your collection is empty.');
 await expect(page.getByRole('button', {name:'Show more', exact:true})).toBeDisabled();
 await page.getByRole('button', {name:'Undo', exact:true}).click();
 await expect(card).toBeVisible();
 expect(fixture.edits).toHaveLength(1);
});

test('dismiss from an owned playlist without editing it or hiding a Watch Later copy', async ({page}) => {
 const source = [{type:'playlist',id:'PLmine',title:'Mine'}];
 const fixture = await setup(page, {mix:source,random:0});
 const card = page.locator('[data-id="mmmmmmmmmm1"]');
 await expect(card.getByRole('button', {name:'Remove from Mine'})).toBeVisible();
 await card.getByRole('button', {name:'Dismiss video from My Collection'}).click();
 await expect(card).toHaveCount(0);
 expect(fixture.edits).toHaveLength(1);
 await page.evaluate(() => {
  const cached = JSON.parse(localStorage.getItem('wl-feed:day'));
  const copy = cached.mix.find(video => video.id === 'mmmmmmmmmm1');
  cached.wl.push({...copy, kind:'wl', sourceId:'WL'});
  localStorage.setItem('wl-feed:day', JSON.stringify(cached));
 });
 await page.reload();
 await expect(card).toHaveAttribute('data-kind', 'wl');
 await expect(card.getByRole('button', {name:'Remove from Watch Later'})).toBeVisible();
});

test('Add to Home Mix toggles on channel and playlist pages without requests',async({page})=>{
 const CH='<ytd-app><ytd-browse page-subtype="channels"><div id="page-header"><yt-flexible-actions-view-model><div>Subscribe</div></yt-flexible-actions-view-model></div></ytd-browse></ytd-app><script>document.querySelector("ytd-browse").data={metadata:{channelMetadataRenderer:{externalId:"UCchan",title:"Chan"}}}</script>';
 const s=await setup(page,{html:CH,url:'/@chan'});
 const b=page.getByRole('button',{name:'Add to Home Mix'});await b.click();
 await expect(page.getByRole('button',{name:'Remove from Home Mix'})).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([{type:'channel',id:'UCchan',title:'Chan'}]);
 await page.getByRole('button',{name:'Remove from Home Mix'}).click();await expect(page.getByRole('button',{name:'Add to Home Mix'})).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([]);
 const PL='<ytd-app><ytd-browse page-subtype="playlist"><ytd-playlist-header-renderer><ytd-menu-renderer>⋮</ytd-menu-renderer></ytd-playlist-header-renderer></ytd-browse></ytd-app><script>document.querySelector("ytd-playlist-header-renderer").data={title:{simpleText:"Other"}}</script>';
 await page.unrouteAll();const s2=await setup(page,{html:PL,url:'/playlist?list=PLother'});
 await page.getByRole('button',{name:'Add to Home Mix'}).click();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([{type:'playlist',id:'PLother',title:'Other'}]);
 expect([...s.reqs,...s2.reqs]).toHaveLength(0);
});
test('Home Mix playlists by other people (lockup format) offer Save to Watch Later',async({page})=>{
 const s=await setup(page,{mix:[{type:'playlist',id:'PLtheirs',title:'Theirs'}]});
 await expect(page.locator('.wl-card[data-kind="playlist"]')).toHaveCount(2);
 const c=page.locator('[data-id="theirs00001"]');
 await expect(c.getByRole('button',{name:'Remove from Theirs'})).toHaveCount(0);
 await expect(c.getByRole('button',{name:'Remove playlist from Home Mix'})).toBeVisible();
 await c.getByRole('button',{name:'Save to Watch Later'}).click();await expect(c.getByRole('button',{name:'Saved to Watch Later'})).toBeDisabled();
 expect(s.edits.find(e=>e.action==='ACTION_ADD_VIDEO')).toMatchObject({playlistId:'WL',addedVideoId:'theirs00001'});
});
test('collection layout: Show more sits at the far right; card actions are corner icons shown on hover',async({page})=>{
 await setup(page);await expect(page.locator('.wl-card')).toHaveCount(2);
 const [bar,more]=await Promise.all([page.locator('.wl-bar').boundingBox(),page.getByRole('button',{name:'Show more',exact:true}).boundingBox()]);
 expect(Math.abs(bar.x+bar.width-(more.x+more.width))).toBeLessThan(1);
 const c=page.locator('.wl-card').first();const actions=c.locator('.wl-actions');
 await page.mouse.move(0,0);await expect(actions).toHaveCSS('opacity','0');
 await c.locator('.wl-thumb').hover();await expect(actions).toHaveCSS('opacity','1');
 const [thumb,x]=await Promise.all([c.locator('.wl-thumb').boundingBox(),c.getByRole('button',{name:'Remove from Watch Later'}).boundingBox()]);
 expect(x.y-thumb.y).toBeLessThan(16);expect(thumb.x+thumb.width-(x.x+x.width)).toBeLessThan(16);
});
test('playlist cards: permanent Home Mix chip (not Watch Later or Liked), no Play all overlay; video cards get nothing',async({page})=>{
 const lock=(list,title)=>`<yt-lockup-view-model id="${list}" style="display:block;width:340px"><a href="/watch?v=aaaaaaaaaaa&list=${list}"><yt-collection-thumbnail-view-model style="display:block;width:320px;height:180px"><yt-collections-stack><yt-thumbnail-view-model><thumbnail-hover-overlay-view-model>Play all</thumbnail-hover-overlay-view-model></yt-thumbnail-view-model></yt-collections-stack></yt-collection-thumbnail-view-model></a><a href="/playlist?list=${list}"><h3>${title}</h3></a></yt-lockup-view-model>`;
 const PLS=`<ytd-app><ytd-browse page-subtype="playlists">${lock('WL','Watch later')}${lock('LL','Liked videos')}${lock('PLfav','Favorite Songs')}`
  +'<yt-lockup-view-model id="v"><a href="/watch?v=zzzzzzzzzzz"><yt-thumbnail-view-model style="display:block;width:320px;height:180px"></yt-thumbnail-view-model></a></yt-lockup-view-model></ytd-browse></ytd-app>';
 const s=await setup(page,{html:PLS,url:'/feed/playlists'});
 const chip=page.locator('#PLfav .wl-mix-chip');await expect(chip).toHaveText('+ Home Mix');
 await page.mouse.move(700,700);await expect(chip).toBeVisible();await expect(chip).toHaveCSS('opacity','1');
 await expect(page.locator('#WL .wl-mix-chip, #LL .wl-mix-chip')).toHaveCount(0);
 await expect(page.getByText('Play all')).toHaveCount(3);for(const e of await page.getByText('Play all').all())await expect(e).toBeHidden();
 await expect(page.locator('#v button')).toHaveCount(0);
 await chip.click();await expect(chip).toHaveText('✓ In Home Mix');expect(page.url()).toContain('/feed/playlists');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([{type:'playlist',id:'PLfav',title:'Favorite Songs'}]);
 await chip.click();await expect(chip).toHaveText('+ Home Mix');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([]);
 expect(s.reqs).toHaveLength(0);expect(s.edits).toHaveLength(0);
});
test('Playlists tab: Delete (own) and Remove from library (saved) need a second click and send one request each',async({page})=>{
 // Mirrors live /feed/playlists (2026-10-18): own playlists carry deletePlaylistEndpoint in ytd-rich-item-renderer.data; saved ones don't.
 const item=(list,title,own)=>`<ytd-rich-item-renderer id="${list}" data-own="${own}"><yt-lockup-view-model style="display:block;width:340px"><a href="/watch?v=aaaaaaaaaaa&list=${list}"><yt-collection-thumbnail-view-model style="display:block;width:320px;height:180px"><yt-collections-stack></yt-collections-stack></yt-collection-thumbnail-view-model></a><a href="/playlist?list=${list}"><h3>${title}</h3></a></yt-lockup-view-model></ytd-rich-item-renderer>`;
 const PLS=`<ytd-app><ytd-browse>${item('WL','Watch later',false)}${item('PLmine','Mine',true)}${item('PLsaved','Saved one',false)}</ytd-browse></ytd-app>`
  +`<script>for(const r of document.querySelectorAll('ytd-rich-item-renderer'))r.data={content:{lockupViewModel:{contentId:r.id,metadata:r.dataset.own==='true'?{menu:{innertubeCommand:{deletePlaylistEndpoint:{playlistId:r.id}}}}:{}}}};</script>`;
 const s=await setup(page,{html:PLS,url:'/feed/playlists',mix:[{type:'playlist',id:'PLmine',title:'Mine'}]});
 const posts=[];
 await page.route(/youtubei\/v1\/(playlist\/delete|like\/removelike)/,r=>{posts.push({path:new URL(r.request().url()).pathname,body:r.request().postDataJSON()});r.fulfill({json:{}});});
 await expect(page.locator('#WL .wl-remove-chip')).toHaveCount(0);
 const del=page.locator('#PLmine .wl-remove-chip'),un=page.locator('#PLsaved .wl-remove-chip');
 await expect(del).toHaveText('Delete');await expect(un).toHaveText('Remove from library');
 await page.mouse.move(700,700);await expect(del).toHaveCSS('opacity','0');
 await page.locator('#PLmine').hover();await expect(del).toHaveCSS('opacity','1');
 await del.click();await expect(del).toHaveText('Click again to delete');expect(posts).toHaveLength(0);
 await page.mouse.move(700,700);await expect(del).toHaveText('Delete');expect(posts).toHaveLength(0); // leaving disarms
 await page.locator('#PLmine').hover();await del.click();await del.click();
 await expect(page.locator('#PLmine')).toBeHidden();
 expect(posts[0]).toMatchObject({path:'/youtubei/v1/playlist/delete',body:{playlistId:'PLmine'}});
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wl-feed:homeMix')))).toEqual([]);
 await page.locator('#PLsaved').hover();await un.click();await expect(un).toHaveText('Click again to remove');await un.click();
 await expect(page.locator('#PLsaved')).toBeHidden();
 expect(posts[1]).toMatchObject({path:'/youtubei/v1/like/removelike',body:{target:{playlistId:'PLsaved'},params:encodeURIComponent(Buffer.from('\n\t\x12\x07PLsaved','latin1').toString('base64'))}});
 expect(posts).toHaveLength(2);expect(page.url()).toContain('/feed/playlists');
});
test('Playlists tab: a failed delete keeps the card and offers retry',async({page})=>{
 const PLS='<ytd-app><ytd-browse><ytd-rich-item-renderer id="PLmine"><yt-lockup-view-model style="display:block;width:340px"><a href="/watch?v=aaaaaaaaaaa&list=PLmine"><yt-collection-thumbnail-view-model style="display:block;width:320px;height:180px"></yt-collection-thumbnail-view-model></a><a href="/playlist?list=PLmine"><h3>Mine</h3></a></yt-lockup-view-model></ytd-rich-item-renderer></ytd-browse></ytd-app>'
  +'<script>document.querySelector("ytd-rich-item-renderer").data={content:{lockupViewModel:{x:{deletePlaylistEndpoint:{playlistId:"PLmine"}}}}};</script>';
 await setup(page,{html:PLS,url:'/feed/playlists'});
 await page.route(/youtubei\/v1\/playlist\/delete/,r=>r.fulfill({status:500,json:{}}));
 const del=page.locator('#PLmine .wl-remove-chip');await page.locator('#PLmine').hover();
 await del.click();await del.click();await expect(del).toHaveText('Failed. Retry');await expect(page.locator('#PLmine')).toBeVisible();await expect(del).toBeEnabled();
});
