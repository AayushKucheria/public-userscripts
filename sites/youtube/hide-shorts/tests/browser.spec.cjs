const {test,expect}=require('@playwright/test');
const fs=require('node:fs');const path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../hide-shorts.user.js'),'utf8');
// Fixture mirrors markup measured on live YouTube (2026-10-18).
const FIXTURE=`<!doctype html><html><head></head><body>
<ytd-mini-guide-entry-renderer id="mini-home"><a href="/" title="Home">Home</a></ytd-mini-guide-entry-renderer>
<ytd-mini-guide-entry-renderer id="mini-shorts"><a href="/shorts/" title="Shorts">Shorts</a></ytd-mini-guide-entry-renderer>
<ytd-guide-entry-renderer id="guide-subs"><a href="/feed/subscriptions" title="Subscriptions">Subscriptions</a></ytd-guide-entry-renderer>
<ytd-guide-entry-renderer id="guide-shorts"><a title="Shorts">Shorts</a></ytd-guide-entry-renderer>
<ytd-rich-grid-renderer>
 <ytd-rich-item-renderer id="video"><a href="/watch?v=aaaaaaaaaaa">Normal video</a></ytd-rich-item-renderer>
 <ytd-rich-section-renderer id="shelf"><ytd-rich-shelf-renderer is-shorts><ytd-rich-item-renderer><ytm-shorts-lockup-view-model-v2><ytm-shorts-lockup-view-model><a href="/shorts/bbbbbbbbbbb">Short</a></ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2></ytd-rich-item-renderer></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
 <ytd-rich-section-renderer id="other-shelf"><ytd-rich-shelf-renderer><ytd-rich-item-renderer><a href="/watch?v=ccccccccccc">Shelf video</a></ytd-rich-item-renderer></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
 <ytd-rich-item-renderer id="history-short"><a href="/shorts/ddddddddddd">Watched short</a></ytd-rich-item-renderer>
</ytd-rich-grid-renderer>
<ytd-item-section-renderer><grid-shelf-view-model id="search-grid"><ytm-shorts-lockup-view-model><a href="/shorts/eeeeeeeeeee">S</a></ytm-shorts-lockup-view-model></grid-shelf-view-model>
 <ytd-video-renderer id="search-video"><a href="/watch?v=fffffffffff">Search video</a></ytd-video-renderer>
 <yt-lockup-view-model id="card-short"><a href="/shorts/ggggggggggg">Card short</a></yt-lockup-view-model>
 <yt-lockup-view-model id="card-video"><a href="/watch?v=hhhhhhhhhhh">Card video</a></yt-lockup-view-model></ytd-item-section-renderer>
<yt-tab-group-shape><yt-tab-shape id="tab-videos" tab-title="Videos">Videos</yt-tab-shape><yt-tab-shape id="tab-shorts" tab-title="Shorts">Shorts</yt-tab-shape></yt-tab-group-shape>
<div id="late"></div>
<script>document.head.replaceWith(document.createElement('head'))</script>
</body></html>`;
test.beforeEach(async({page})=>{
 await page.route('https://www.youtube.com/**',r=>r.fulfill({contentType:'text/html',body:FIXTURE}));
 await page.addInitScript(script);await page.goto('https://www.youtube.com/');
});
test('hides every Shorts surface and keeps ordinary content',async({page})=>{
 for(const id of ['mini-shorts','guide-shorts','shelf','history-short','search-grid','card-short','tab-shorts'])await expect(page.locator('#'+id),id).toBeHidden();
 for(const id of ['mini-home','guide-subs','video','other-shelf','search-video','card-video','tab-videos'])await expect(page.locator('#'+id),id).toBeVisible();
});
test('applies to Shorts added later (SPA navigation, infinite scroll) and survives head replacement',async({page})=>{
 await page.evaluate(()=>{document.querySelector('#late').innerHTML='<ytd-rich-item-renderer id="late-short"><a href="/shorts/iiiiiiiiiii">x</a></ytd-rich-item-renderer><ytd-rich-item-renderer id="late-video"><a href="/watch?v=jjjjjjjjjjj">y</a></ytd-rich-item-renderer>'});
 await expect(page.locator('#late-short')).toBeHidden();await expect(page.locator('#late-video')).toBeVisible();
 await expect(page.locator('#hide-shorts-style')).toHaveCount(1);
});
