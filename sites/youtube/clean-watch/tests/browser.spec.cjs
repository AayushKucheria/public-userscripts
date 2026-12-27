const {test,expect}=require('@playwright/test');
const fs=require('node:fs');const path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../clean-watch.user.js'),'utf8');
// Fixture mirrors the watch page structure measured on live YouTube (2026-10-18).
const WATCH=`<!doctype html><html><head></head><body><ytd-app><ytd-watch-flexy><div id="columns" style="display:flex">
 <div id="primary" style="width:600px"><div id="player">Player<div class="html5-endscreen">Up next grid</div><div class="ytp-ce-element">End card</div></div>
  <div id="top-row"><button id="subscribe">Subscribe</button><div id="sponsor-button"><button>Join</button></div></div>
  <div id="below"><ytd-merch-shelf-renderer>Merch</ytd-merch-shelf-renderer><ytd-ticket-shelf-renderer>Tickets</ytd-ticket-shelf-renderer>
   <div id="related"><ytd-watch-next-secondary-results-renderer>Narrow-layout recommendations</ytd-watch-next-secondary-results-renderer></div>
   <ytd-comments id="comments"><div id="comment-list">Great video</div></ytd-comments></div></div>
 <div id="secondary"><ytd-watch-next-secondary-results-renderer>Recommendations</ytd-watch-next-secondary-results-renderer></div>
</div></ytd-watch-flexy></ytd-app></body></html>`;
async function setup(page,url='/watch?v=aaaaaaaaaaa',body=WATCH){
 await page.route('https://www.youtube.com/**',r=>r.fulfill({contentType:'text/html',body}));
 const reqs=[];page.on('request',r=>{if(r.resourceType()!=='document')reqs.push(r.url())});
 await page.addInitScript(script);await page.goto('https://www.youtube.com'+url);return reqs;
}
test('removes recommendations, Join, shelves and end screens; keeps the video and subscribe',async({page})=>{
 const reqs=await setup(page);
 for(const t of ['Recommendations','Narrow-layout recommendations','Join','Merch','Tickets','Up next grid','End card'])await expect(page.getByText(t,{exact:true}),t).toBeHidden();
 await expect(page.locator('#player')).toBeVisible();await expect(page.getByRole('button',{name:'Subscribe'})).toBeVisible();
 expect(reqs).toHaveLength(0);
});
test('comments are hidden until asked for, and hidden again on the next video',async({page})=>{
 await setup(page);
 await expect(page.getByText('Great video')).toBeHidden();
 await page.getByRole('button',{name:'Show comments'}).click();await expect(page.getByText('Great video')).toBeVisible();
 await page.getByRole('button',{name:'Hide comments'}).click();await expect(page.getByText('Great video')).toBeHidden();
 await page.getByRole('button',{name:'Show comments'}).click();
 await page.evaluate(()=>{history.pushState({},'','/watch?v=bbbbbbbbbbb');document.dispatchEvent(new Event('yt-navigate-finish'))});
 await expect(page.getByText('Great video')).toBeHidden();await expect(page.getByRole('button',{name:'Show comments'})).toHaveCount(1);
});
test('no toggle outside the watch page',async({page})=>{await setup(page,'/feed/subscriptions');await page.waitForTimeout(300);await expect(page.locator('.cw-comments-toggle')).toHaveCount(0);});
test('keeps the playlist queue and open transcript panel in the right column, still hiding recommendations',async({page})=>{
 const body=WATCH.replace('<div id="secondary">','<div id="secondary"><ytd-playlist-panel-renderer>Playlist queue</ytd-playlist-panel-renderer><div id="related">').replace('Recommendations</ytd-watch-next-secondary-results-renderer></div>','Recommendations</ytd-watch-next-secondary-results-renderer></div></div>');
 await setup(page,'/watch?v=aaaaaaaaaaa&list=PLx',body);
 await expect(page.getByText('Playlist queue')).toBeVisible();await expect(page.getByText('Recommendations',{exact:true})).toBeHidden();
 await page.evaluate(()=>{document.querySelector('ytd-playlist-panel-renderer').hidden=true;const e=document.createElement('ytd-engagement-panel-section-list-renderer');e.setAttribute('visibility','ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');e.textContent='Transcript';document.querySelector('#secondary').prepend(e)});
 await expect(page.getByText('Transcript')).toBeVisible();
});
test('fullscreen: hides the suggestion grid but not the player, which YouTube tags ytp-fullscreen-grid-peeking',async({page})=>{
 // Live YouTube puts this class on #movie_player itself; hiding it collapsed the player and left fullscreen video blurry/black (v0.2.0 bug).
 const body=WATCH.replace('<div id="player">Player','<div id="player"><div id="movie_player" class="html5-video-player ytp-fullscreen ytp-fullscreen-grid-peeking">Fullscreen player<div class="ytp-fullscreen-grid">Fullscreen suggestions</div></div>');
 await setup(page,'/watch?v=aaaaaaaaaaa',body);
 await expect(page.getByText('Fullscreen suggestions')).toBeHidden();
 await expect(page.locator('#movie_player')).toBeVisible();
});
