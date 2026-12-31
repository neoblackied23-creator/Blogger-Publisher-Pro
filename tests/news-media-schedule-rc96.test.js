'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc96-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),media=require('../lib/dashboard/news-media'),h=require('../lib/dashboard/news-media-health'),sched=require('../lib/dashboard/news-media-schedule'),monitor=require('../lib/dashboard/news-media-monitor'),migration=require('../lib/dashboard/migration'),access=require('../lib/mcp/access');
const a={accountId:'owner',blogId:'1'},b={accountId:'owner',blogId:'2'},minute=60000;
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});cfg.saveAccountBlogs('owner',[{blogId:'1',name:'First',url:'https://example.com/'},{blogId:'2',name:'Second',url:'https://example.net/'}]);
after(()=>{sched.stop();fs.rmSync(home,{recursive:true,force:true});});
function draft(t=a,withMedia=true){
 const x=s.saveArticle({...t,newsArticle:true,title:'News report',body:'News content.'});
 if(!withMedia)return x;
 const input={...t,articleId:x.id,image:{url:'https://publisher.example/image.jpg',sourceUrl:'https://publisher.example/news',publisher:'Publisher',credit:'Photo',alt:'Rail station',rightToUse:true,permissionBasis:'Licensed'}};
 return media.apply({...input,previewToken:media.preview(input).previewToken,confirm:true});
}
function reset(){sched.stop();s.write('news-media-schedules',[]);s.write('news-media-checks',[]);s.write('articles',[]);}
const enable=(t,now,opts={})=>sched.configure({...t,enabled:true,confirm:true,intervalHours:6,maxChecks:2,...opts},now);
test('RC96 scheduler is opt-in, fair across blogs, bounded and persists evidence without article writes',async()=>{
 reset();const x=draft(a),y=draft(b),z=draft(a),now=Date.now(),calls=[];
 assert.equal(sched.status(a).enabled,false);assert.throws(()=>sched.configure({...a,enabled:true}),/Konfirmasi/);
 assert.throws(()=>enable(a,now,{maxChecks:11}),/batas/);
 assert.throws(()=>enable(a,now,{intervalHours:1}),/Interval/);
 const opts={healthOptions:{fetcher:async()=>({status:200,type:'image/jpeg',bytes:120})},check:async(input,deps)=>{calls.push(input);return h.check(input,deps);}};
 await sched.tick(now,opts);assert.equal(calls.length,0);
 enable(a,now);enable(b,now);await sched.tick(now,opts);assert.equal(calls.length,0);
 await sched.tick(now+minute,opts);assert.equal(calls.length,1);assert.equal(calls[0].blogId,'1');assert.equal(sched.status(a).remaining,1);
 await sched.tick(now+2*minute,opts);assert.equal(calls[1].blogId,'2');
 await sched.tick(now+3*minute,opts);assert.equal(calls[2].blogId,'1');assert.notEqual(calls[0].articleId,calls[2].articleId);
 assert.equal(sched.status(a).remaining,0);assert.ok(Date.parse(sched.status(a).nextRunAt)>now+5*minute);
 assert.deepEqual(s.getArticle(x.id),x);assert.deepEqual(s.getArticle(y.id),y);assert.deepEqual(s.getArticle(z.id),z);
 assert.equal(s.read('news-media-checks',[]).length,3);
});
test('RC96 restart reservation and failures defer cycle; reconfigure cancels pending requests and evidence',async()=>{
 reset();const x=draft();const now=Date.now();enable(a,now,{maxChecks:3});
 let observed,release;
 const pending=sched.tick(now+minute,{healthOptions:{fetcher:async()=>{observed=sched.status(a);await new Promise(r=>release=r);return {status:200,type:'image/jpeg',bytes:120};}}});
 while(!release)await new Promise(r=>setImmediate(r));
 assert.equal(observed.lastResult.status,'reserved');assert.equal(observed.remaining,2);
 // A concurrent tick cannot start another job.
 await sched.tick(now+2*minute,{check:()=>assert.fail('second concurrent check')});
 sched.configure({...a,enabled:false},now+2*minute);release();await pending;
 assert.equal(sched.status(a).enabled,false);assert.equal(s.read('news-media-checks',[]).length,0);assert.deepEqual(s.getArticle(x.id),x);
 enable(a,now);await sched.tick(now+minute,{check:async()=>s.fail('busy',429)});
 const state=sched.status(a);assert.equal(state.lastResult.status,'deferred');assert.equal(state.lastResult.reason,'busy-or-rate-limited');assert.equal(state.remaining,0);
 assert.ok(Date.parse(state.nextRunAt)>now+5*minute);
});
test('RC96 optional LIVE, migration pause and repair recommendations use current evidence only',async()=>{
 reset();const x=draft(),missing=draft(a,false);
 const live={...x,remoteId:'live-1',remoteStatus:'published',remoteUrl:'https://example.com/news',status:'published'};
 s.mutate('articles',[],rows=>rows.map(r=>r.id===x.id?live:r));
 const now=Date.now();enable(a,now,{includeLive:true});
 let count=0;const deps={healthOptions:{fetcher:async()=>({status:404,type:'image/jpeg',bytes:0})},verifyOptions:{clientFactory:()=>({posts:{get:async()=>{count++;return {data:{id:'live-1',blog:{id:'1'},status:'LIVE',url:live.remoteUrl,content:'<p>Missing</p>'}};}}}),fetcher:async()=>({status:200,body:Buffer.from('<p>Missing</p>')})}};
 migration.lock();try{await sched.tick(now+minute,deps);assert.equal(sched.status(a).lastResult,null);}finally{migration.unlock();}
 await sched.tick(now+minute,deps);assert.equal(sched.status(a).lastResult.kind,'health');
 await sched.tick(now+2*minute,deps);assert.equal(count,1);assert.equal(sched.status(a).lastResult.kind,'live');
 const q=monitor.repairQueue(a),bad=q.items.find(i=>i.articleId===live.id);
 assert.ok(bad.flags.includes('healthIssues'));assert.ok(bad.flags.includes('liveIssues'));assert.ok(bad.recommendations.length);
 assert.ok(q.items.find(i=>i.articleId===missing.id).flags.includes('missingFeatured'));
 assert.equal(monitor.repairQueue(b).total,0);assert.deepEqual(s.getArticle(x.id),live);
 assert.equal(access.visible({profile:'blog-read'},'get_news_media_repair_queue'),true);
 assert.equal(access.visible({profile:'blog-write'},'configure_news_media_schedule'),false);
});
test('RC96 stop aborts further probe pairs and refuses writing obsolete results',async()=>{
 reset();const x=draft();const p={...x,body:'![a](https://publisher.example/a.jpg) ![b](https://publisher.example/b.jpg) ![c](https://publisher.example/c.jpg)'};
 s.mutate('articles',[],rows=>rows.map(r=>r.id===x.id?p:r));
 const now=Date.now();enable(a,now);let count=0;
 await sched.tick(now+minute,{healthOptions:{fetcher:async()=>{count++;sched.stop();return {status:200,type:'image/jpeg',bytes:10};}}});
 assert.equal(count,2);assert.equal(s.read('news-media-checks',[]).length,0);
 assert.equal(sched.status(a).lastResult.status,'reserved');
});
test('RC96 deselected blog cannot continue subsequent probe pairs or persist evidence',async()=>{
 reset();const x=draft(),p={...x,body:'![a](https://publisher.example/a.jpg) ![b](https://publisher.example/b.jpg) ![c](https://publisher.example/c.jpg)'};
 s.mutate('articles',[],rows=>rows.map(r=>r.id===x.id?p:r));
 const now=Date.now();enable(a,now);let count=0;
 try{
  await sched.tick(now+minute,{healthOptions:{fetcher:async()=>{count++;cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['2']});return {status:200,type:'image/jpeg',bytes:10};}}});
  assert.equal(count,2);assert.equal(s.read('news-media-checks',[]).length,0);
  assert.throws(()=>sched.status(a),/tidak terdaftar/);
 }finally{cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});}
});
