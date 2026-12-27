// Runs a real browser with a local native-client fixture; it does not contact X.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('@playwright/test');
const path = require('node:path');
const id = '1501587318347546629';
test('manual native loading, overlay visibility and scroll pagination', async ({ page, context }, testInfo) => {
  await context.addCookies([{name:'twid',value:'u%3D123',domain:'x.com',path:'/'}]);
  const requests=[];
  await page.route('**/*', async route => {
   const req = route.request();
   const url=req.url();
   if(url.includes('/i/api/graphql/')) {
    requests.push(url);
    const v=JSON.parse(new URL(url).searchParams.get('variables'));
    const text=v.cursor?'Browser next page':'Browser snapshot';
    const tweet = {__typename:'Tweet',rest_id:v.cursor?'2':'1',legacy:{full_text:text,created_at:'2026-10-09'},core:{user_results:{result:{core:{screen_name:'example',name:'Example'}}}}};
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:{tweet}})});
   } else if(req.isNavigationRequest()) await route.fulfill({status:200,contentType:'text/html',body:`<!doctype html><head></head><body><div id="react-root" style="height:5000px"><div data-testid="primaryColumn">Native feed</div></div><script>
    window.nativeLoads=0;
    function nativeLoad(cursor){nativeLoads++;const v={listId:'${id}'};if(cursor)v.cursor=cursor;fetch('/i/api/graphql/hash/ListLatestTweetsTimeline?variables='+encodeURIComponent(JSON.stringify(v)));}
    addEventListener('popstate',()=>nativeLoad());
    addEventListener('scroll',()=>{if(scrollY>1000 && nativeLoads===1)nativeLoad('next');});
   </script></body>`});
   else await route.fulfill({status:204,body:''});
  });
  await page.goto('https://x.com/home');
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname, '../userscript.js'),'utf8')});
  await page.click('.xp-btn');assert.equal(requests.length,0);
  const card=`[data-id="${id}"]`;
  await page.click(card+' [data-action="fetch"]');
  await page.waitForFunction(sel=>document.querySelector(sel).textContent.includes('Browser snapshot'),card);
  assert.equal(requests.length,1);
  assert.equal(await page.$eval('#react-root',el=>getComputedStyle(el).visibility),'hidden');
  assert.equal(await page.$eval('.xp-board',el=>getComputedStyle(el).display),'block');
  await page.click(card+' [data-action="more"]');
  await page.waitForFunction(sel=>document.querySelector(sel).textContent.includes('Browser next page'),card);
  assert.equal(requests.length,2);
  await page.screenshot({path:testInfo.outputPath('manual-fetch.png')});
  await page.click('.xp-btn');
  assert.equal(await page.$eval('#react-root',el=>getComputedStyle(el).visibility),'visible');
  console.log('PASS: real browser fixture — manual native loading, overlay visibility, scroll pagination, no extra requests');
});
