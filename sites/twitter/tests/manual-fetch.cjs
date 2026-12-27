const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require(process.env.JSDOM_PATH || 'jsdom');
const script = fs.readFileSync(require('node:path').join(__dirname, '../userscript.js'),'utf8');
const tick = () => new Promise(r=>setTimeout(r,30));
const id='1501587318347546629';
function setup(){
 const dom=new JSDOM('<!doctype html><head></head><body><div id="react-root"><div data-testid="primaryColumn"></div></div></body>',{url:'https://x.com/home',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window; w.document.cookie='twid=u%3D123';
 let sends=0,fetches=0,navs=0,scrolls=0;
 w.XMLHttpRequest.prototype.open=function(){};
 w.XMLHttpRequest.prototype.send=function(){sends++};
 w.fetch=async()=>{fetches++;return new Response('{}')};
 w.scrollTo=()=>{scrolls++};
 w.addEventListener('popstate',()=>navs++);
 w.eval(script);w.document.querySelector('.xp-btn').click();
 function capture(key=id,status=200,data={data:{tweet:{__typename:'Tweet',rest_id:'1',legacy:{full_text:'Snapshot',created_at:'2026-10-09'},core:{user_results:{result:{core:{screen_name:'example',name:'Example'}}}}}}},cursor){
  const xhr=new w.XMLHttpRequest();
  xhr.open('GET','https://x.com/i/api/graphql/hash/ListLatestTweetsTimeline?variables='+encodeURIComponent(JSON.stringify({listId:key,...(cursor?{cursor}: {})})));
  Object.defineProperties(xhr,{status:{value:status},responseText:{value:JSON.stringify(data)}});xhr.dispatchEvent(new w.Event('load'));
 }
 return {dom,w,capture,counts:()=>({sends,fetches,navs,scrolls}),card:()=>w.document.querySelector('[data-id="'+id+'"]')};
}
(async()=>{
 const s=setup();const {w}=s;
 await tick();assert.deepEqual(s.counts(),{sends:0,fetches:0,navs:0,scrolls:0});
 assert(s.card().querySelector('[data-action="fetch"]'),'Each list has a manual Fetch button');
 s.card().querySelector('[data-action="fetch"]').click();
 assert.equal(s.counts().navs,1);assert.equal(w.location.pathname,'/i/lists/'+id);
 assert(w.document.querySelector('.xp-board.on'));
 assert([...w.document.querySelectorAll('[data-action="fetch"]')].every(b=>b.disabled));
 s.capture();await tick();
 assert(s.card().textContent.includes('Snapshot'));assert(!s.card().querySelector('[data-action="fetch"]').disabled);
 assert.equal(s.counts().sends,0);assert.equal(s.counts().fetches,0);
 const stored=JSON.parse(w.localStorage.getItem('xplaces.snapshots.v2'));
 assert.equal(stored['123'][id].tweets[0].text,'Snapshot');
 s.card().querySelector('[data-action="more"]').click();assert.equal(s.counts().scrolls,1);
 s.capture(id,200,{data:{tweet:{__typename:'Tweet',rest_id:'2',legacy:{full_text:'Second page',created_at:'2026-10-09'}}}},'next');await tick();
 assert(s.card().textContent.includes('Snapshot'));assert(s.card().textContent.includes('Second page'));
 s.card().querySelector('[data-action="clear"]').click();assert(!s.card().textContent.includes('Snapshot'));
 s.capture();w.document.cookie='twid=u%3D456';
 w.document.querySelector('.xp-btn').click();w.document.querySelector('.xp-btn').click();
 assert(!s.card().textContent.includes('Snapshot'),'Account switch hides previous snapshots');
 Object.defineProperty(w.document,'hidden',{configurable:true,value:true});
 s.card().querySelector('[data-action="fetch"]').click();assert.equal(s.counts().navs,1,'Hidden tabs cannot navigate');
 s.dom.window.close();
 for(const status of [401,403,404,429,'graphql']){
  const s=setup();s.card().querySelector('[data-action="fetch"]').click();
  s.capture(id,status==='graphql'?200:status,status==='graphql'?{errors:[{message:'Denied'}]}:{});await tick();
  assert([...s.w.document.querySelectorAll('[data-action="fetch"]')].every(b=>b.disabled),'Global stop on '+status);
  assert(s.w.document.querySelector('.xp-banner').textContent.includes('reload'));
  s.dom.window.close();
 }
 // Timeout has no retry and late responses cannot repopulate a cleared snapshot.
 {
  const s=setup(); let timeout;
  const original=s.w.setTimeout;
  s.w.setTimeout=(fn,ms,...args)=>ms===15000?(timeout=fn,999999):original(fn,ms,...args);
  s.card().querySelector('[data-action="fetch"]').click();
  const xhr=new s.w.XMLHttpRequest();
  xhr.open('GET','https://x.com/i/api/graphql/hash/ListLatestTweetsTimeline?variables='+encodeURIComponent(JSON.stringify({listId:id})));
  timeout();
  assert(s.w.document.querySelector('.xp-banner').textContent.includes('try again'));
  assert(!s.card().querySelector('[data-action="fetch"]').disabled);
  Object.defineProperties(xhr,{status:{value:200},responseText:{value:JSON.stringify({data:{tweet:{__typename:'Tweet',rest_id:'late',legacy:{full_text:'Late response'}}}})}});
  xhr.dispatchEvent(new s.w.Event('load'));
  assert(!s.card().textContent.includes('Late response'));
  assert.equal(s.counts().navs,1,'Timeout never retries');s.dom.window.close();
 }
 {
  const s=setup();s.w.document.cookie='twid=; Max-Age=0';
  s.w.document.querySelector('.xp-btn').click();s.w.document.querySelector('.xp-btn').click();
  assert(s.card().querySelector('[data-action="fetch"]').disabled,'Unknown accounts cannot fetch or share caches');
  s.dom.window.close();
 }
 console.log('PASS: manual navigation, zero replay, pagination, clear, account isolation, hidden-tab guard, global error stops');
})().catch(e=>{console.error(e);process.exitCode=1});
