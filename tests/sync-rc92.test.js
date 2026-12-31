'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc92-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),sync=require('../lib/dashboard/blogger-sync'),idx=require('../lib/dashboard/remote-link-index');
const scope=(accountId,blogId)=>({accountId,blogId});
function account(id,blogs){cfg.saveAccountCredentials(id,{tokens:{refresh_token:'fixture'},selectedBlogIds:blogs});cfg.saveAccountBlogs(id,blogs.map(blogId=>({blogId,name:'News '+blogId,url:'https://example.com/'})));}
function due(targets,now){for(const t of targets)sync.configure({...t,enabled:true,intervalMinutes:60});s.mutate('blogger-sync',[],rows=>rows.map(x=>targets.some(t=>t.accountId===x.accountId&&t.blogId===x.blogId)?{...x,nextRunAt:new Date(now-1000).toISOString()}:x));}
after(()=>{sync.stop();fs.rmSync(home,{recursive:true,force:true});});
test('RC92 30 blogs drain fairly, max three concurrent batches and one per account, no remote writes',async()=>{
 const targets=[];for(let i=0;i<10;i++){const id='acct'+i,blogs=['0','1','2'].map(b=>id+'-'+b);account(id,blogs);targets.push(...blogs.map(b=>scope(id,b)));}
 const now=Date.now()+10000;due(targets,now);let max=0,running=0,calls=0;const seen=new Set(),perAccount=new Map();
 const clientFactory=(accountId,blogId)=>({posts:{list:async q=>{assert.equal(q.blogId,blogId);assert.equal(q.fetchBodies,false);calls++;running++;max=Math.max(max,running);perAccount.set(accountId,(perAccount.get(accountId)||0)+1);assert.equal(perAccount.get(accountId),1);await new Promise(r=>setTimeout(r,4));running--;perAccount.set(accountId,0);seen.add(blogId);return {data:{items:[]}};}}});
 for(let i=0;i<12&&seen.size<30;i++)await sync.tick(clientFactory,now+i*60000);
 assert.equal(seen.size,30);assert.equal(calls,30);assert.equal(max,3);assert.equal(sync.status(targets[0]).scheduler.maxConcurrent,3);
 for(const t of targets)sync.configure({...t,enabled:false});
});
test('RC92 rate limit pauses account, retains failed cursor and lets other accounts sync; recovery retries same post',async()=>{
 account('limited',['a','b']);account('healthy',['c']);const a=scope('limited','a'),b=scope('limited','b'),c=scope('healthy','c');
 const posts=[];for(let i=0;i<3;i++){const post=s.saveArticle({...a,title:'Draft '+i,body:'Preserve '+i});posts.push(await s.publishArticle(post.id,'draft',()=>({posts:{insert:async()=>({data:{id:'p'+i}})}})));}
 const now=Date.now()+10000;due([a,b,c],now);const calls=[],sorted=posts.slice().sort((x,y)=>x.id.localeCompare(y.id));let limited=true;
 const factory=(accountId,blogId)=>({posts:{get:async q=>{calls.push(q.postId);if(limited&&q.postId===sorted[1].remoteId)throw Object.assign(Error('rate'),{response:{status:429,headers:{'retry-after':'600'}}});return {data:{id:q.postId,blog:{id:blogId},status:'DRAFT',title:'Remote'}};},list:async()=>{calls.push(blogId);return {data:{items:[]}};}}});
 await sync.tick(factory,now);const r=sync.status(a);assert.equal(r.lastResult.retryKind,'rate-limit');assert.equal(r.cursor,sorted[0].id);assert.ok(Date.parse(r.cooldownUntil)>=now+600000);assert.ok(calls.includes('c'));assert.ok(!calls.includes('b'));assert.equal(s.getArticle(sorted[1].id).body,sorted[1].body);
 await sync.tick(factory,now+60000);assert.ok(!calls.includes('b'));assert.equal(calls.filter(x=>x===sorted[1].remoteId).length,1);
 await assert.rejects(()=>sync.batch(b,factory),/jeda kuota/);
 limited=false;await sync.tick(factory,Date.parse(r.nextRunAt)+1); // oldest due same-account sibling may run first
 await sync.tick(factory,Date.parse(r.nextRunAt)+60001);
 assert.equal(calls.filter(x=>x===sorted[0].remoteId).length,1);assert.equal(calls.filter(x=>x===sorted[1].remoteId).length,2);assert.equal(sync.status(a).failureStreak,0);
 for(const t of [a,b,c])sync.configure({...t,enabled:false});
});
test('RC92 index retry avoids repeating completed metadata',async()=>{
 account('index',['x']);const t=scope('index','x');const a=s.saveArticle({...t,title:'Draft',body:'Untouched'});await s.publishArticle(a.id,'draft',()=>({posts:{insert:async()=>({data:{id:'remote'}})}}));
 const now=Date.now()+10000;due([t],now);let gets=0,lists=0,fail=true;
 const factory=()=>({posts:{get:async()=>{gets++;return {data:{id:'remote',blog:{id:t.blogId},status:'DRAFT'}};},list:async()=>{lists++;if(fail)throw Object.assign(Error('offline'),{response:{status:503}});return {data:{items:[]}};}}});
 await sync.tick(factory,now);let r=sync.status(t);assert.equal(r.indexPending,true);assert.equal(gets,1);fail=false;
 await sync.tick(factory,Date.parse(r.nextRunAt)+1);assert.equal(gets,1);assert.equal(lists,2);assert.equal(sync.status(t).indexPending,false);assert.equal(idx.status(t).complete,true);
 sync.configure({...t,enabled:false});
});

test('RC92 reconfigure in flight discards obsolete index response and scheduler state',async()=>{
 account('cancel',['z']);const t=scope('cancel','z'),now=Date.now()+10000;due([t],now);let release,started;
 const ready=new Promise(r=>started=r);
 const pending=sync.tick(()=>({posts:{list:async()=>{started();return new Promise(r=>release=r);}}}),now);
 await ready;sync.configure({...t,enabled:false});release({data:{items:[{id:'new',status:'LIVE',title:'Should not commit',url:'https://example.com/new'}]}});
 await pending;assert.equal(sync.status(t).enabled,false);assert.equal(idx.get(t),null);assert.equal(sync.status(t).lastRunAt,undefined);
});
test('RC92 unchanged observed metadata keeps stored index intact outside active full sync',async()=>{
 account('unchanged',['u']);const t=scope('unchanged','u'),a={...t,remoteId:'same',remoteStatus:'published',title:'Title',remoteTitle:'Title',remoteUrl:'https://example.com/same',labels:[]};
 idx.observePublished(a);const before=idx.get(t);idx.observePublished(a);assert.deepEqual(idx.get(t),before);
});
