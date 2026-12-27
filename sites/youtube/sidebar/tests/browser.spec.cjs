const {test,expect}=require('@playwright/test');
const fs=require('node:fs');const path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../sidebar.user.js'),'utf8');
// Fixture mimics the live collapsed sidebar (2026-10-18): each ytd-mini-guide-entry-renderer renders
// from its `data`; the hover pop-out comes from data.mouseEnterEndpoint (showSheetCommand).
const entry=(url,title,hover)=>({navigationEndpoint:{commandMetadata:{webCommandMetadata:{url,webPageType:'WEB_PAGE_TYPE_BROWSE'}},browseEndpoint:{browseId:'FE'+title}},
 icon:{iconType:title.toUpperCase()},formattedTitle:{simpleText:title},...(hover?{mouseEnterEndpoint:{showSheetCommand:{}},mouseLeaveEndpoint:{hideSheetCommand:{}}}:{})});
const PAGE=`<!doctype html><html><head><script>
customElements.define('ytd-mini-guide-entry-renderer',class extends HTMLElement{
 set data(d){this._d=d;const u=d.navigationEndpoint.commandMetadata.webCommandMetadata.url;this.innerHTML='<a href="'+u+'" title="'+d.formattedTitle.simpleText+'"><span class="icon">'+d.icon.iconType+'</span><span class="title">'+d.formattedTitle.simpleText+'</span></a>';
  this.onmouseenter=d.mouseEnterEndpoint?()=>document.body.insertAdjacentHTML('beforeend','<div class="sheet">Channel list</div>'):null;}
 get data(){return this._d}});
</script></head><body><ytd-mini-guide-renderer></ytd-mini-guide-renderer><div style="height:400px"></div><script>
const DATA=${JSON.stringify([entry('/','Home'),entry('/feed/subscriptions','Subscriptions',true),entry('/feed/you','You',true)])};
setTimeout(()=>{for(const d of DATA){const e=document.createElement('ytd-mini-guide-entry-renderer');document.querySelector('ytd-mini-guide-renderer').append(e);e.data=d;}},50);
</script></body></html>`;
async function setup(page){
 const reqs=[];page.on('request',r=>{if(r.resourceType()!=='document')reqs.push(r.url())});
 await page.route('https://www.youtube.com/**',r=>r.fulfill({contentType:'text/html',body:PAGE}));
 await page.addInitScript(script);await page.goto('https://www.youtube.com/feed/subscriptions');return reqs;
}
const entries=page=>page.locator('ytd-mini-guide-entry-renderer a').evaluateAll(as=>as.map(a=>[a.getAttribute('href'),a.textContent]));
test('collapsed sidebar shows Home, Subscriptions, Playlists ("You" becomes Playlists)',async({page})=>{
 const reqs=await setup(page);
 await expect.poll(()=>entries(page)).toEqual([['/','HOME'+'Home'],['/feed/subscriptions','SUBSCRIPTIONSSubscriptions'],['/feed/playlists','PLAYLISTS_CAIROPlaylists']]);
 const d=await page.locator('ytd-mini-guide-entry-renderer').nth(2).evaluate(e=>e.data);
 expect(d.navigationEndpoint.browseEndpoint.browseId).toBe('FEplaylist_aggregation');
 expect(reqs).toHaveLength(0);
});
test('hovering Subscriptions opens no pop-out, including after YouTube re-renders the sidebar',async({page})=>{
 await setup(page);await expect.poll(()=>entries(page)).toContainEqual(['/feed/playlists','PLAYLISTS_CAIROPlaylists']);
 await page.locator('a[href="/feed/subscriptions"]').hover();await page.waitForTimeout(200);await expect(page.locator('.sheet')).toHaveCount(0);
 // YouTube re-assigns entry data (e.g. guide refresh): the fix is re-applied.
 await page.evaluate(()=>{for(const e of document.querySelectorAll('ytd-mini-guide-entry-renderer'))e.data=DATA.find(d=>d.formattedTitle.simpleText===e.data.formattedTitle.simpleText)||DATA[2];});
 await page.mouse.move(0,390);
 await expect.poll(()=>entries(page)).toEqual([['/','HOMEHome'],['/feed/subscriptions','SUBSCRIPTIONSSubscriptions'],['/feed/playlists','PLAYLISTS_CAIROPlaylists']]);
 await page.locator('a[href="/feed/subscriptions"]').hover();await page.waitForTimeout(200);await expect(page.locator('.sheet')).toHaveCount(0);
});
