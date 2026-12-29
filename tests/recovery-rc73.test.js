'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc73-'));process.env.HOME=home;process.env.USERPROFILE=home;
const s=require('../lib/dashboard/studio'),cfg=require('../lib/multiconfig'),m=require('../lib/dashboard/muse'),a=require('../lib/dashboard/automation'),runs=require('../lib/dashboard/publish-runs'),q=require('../lib/dashboard/queue-safety');
const scope={accountId:'fixture',blogId:'1'};
cfg.saveAccountCredentials(scope.accountId,{tokens:{refresh_token:'fixture'}});cfg.saveAccountBlogs(scope.accountId,[{blogId:'1',name:'Fixture'}]);
require('../lib/dashboard/providers').saveAi({provider:'openai',model:'mock',key:'fixture-key'});
const config={...scope,provider:'openai',confirm:true,topics:['First','Second','Third'],queue:true};
after(()=>{a.stop();s.stopJobs();fs.rmSync(home,{recursive:true,force:true});});
test('RC73 generation crash receipt reconciles completed draft, never requeues or reruns interrupted paid item; resumes pending only',async()=>{
 const b=a.createBatch(config,false),source='batch:'+b.id+':0';
 const saved=s.saveArticle({...scope,title:'First',body:'first'},undefined,{generationSource:source});
 assert.throws(()=>s.saveArticle({...scope,title:'Duplicate',body:'body'},undefined,{generationSource:source}),/sudah tersimpan/);
 s.mutate('batches',[],rows=>{const x=rows.find(x=>x.id===b.id);x.items[0].status='running';x.items[1].status='running';return rows;});
 a.restore();
 let row=a.batchList().find(x=>x.id===b.id);assert.equal(row.status,'interrupted');assert.equal(row.items[0].status,'done');assert.equal(row.items[0].articleId,saved.id);assert.equal(row.items[1].status,'interrupted');assert.equal(s.getArticle(saved.id).status,'draft');
 assert.throws(()=>a.resumeBatch(b.id,false,false),/Konfirmasi/);
 a.resumeBatch(b.id,true,false);let calls=[];await a.runBatch(b.id,{generate:async({topic})=>{calls.push(topic);return {title:topic,body:'unique body'};}});
 assert.deepEqual(calls,['Third']);row=a.batchList().find(x=>x.id===b.id);assert.equal(row.items[1].status,'interrupted');assert.equal(row.items[2].status,'done');assert.equal(s.getArticle(saved.id).status,'draft');assert.equal(s.listArticles().filter(x=>x.generationSource===source).length,1);
});
test('RC73 scheduled generation recovers receipt without re-generation and disables exhausted schedule',async()=>{
 const j=a.createGenerationJob({...config,topics:['Job one'],cron:'0 7 * * *'},false);
 const article=s.saveArticle({...scope,title:'Job one',body:'done'},undefined,{generationSource:'job:'+j.id+':0'});
 s.mutate('generation-jobs',[],rows=>{const x=rows.find(x=>x.id===j.id);x.enabled=true;x.items[0].status='running';return rows;});
 a.restore();const done=a.jobs().find(x=>x.id===j.id);assert.equal(done.items[0].status,'done');assert.equal(done.items[0].articleId,article.id);assert.equal(done.enabled,false);
 await a.runGenerationJob(j.id,{generate:async()=>{throw Error('must not invoke');}});assert.equal(s.getArticle(article.id).status,'draft');
});
test('RC73 Muse lease renewal, expiry cap, manual reset and unique source receipt',()=>{
 const t=m.create({...scope,topics:['Lease cap']})[0];let last;
 for(let i=0;i<3;i++){
  last=m.claim(t.id);assert.throws(()=>m.renew(t.id,'invalid'));
  const renewed=m.renew(t.id,last.leaseToken);assert.equal(renewed.status,'claimed');assert.equal(renewed.leaseToken,undefined);
  s.mutate('muse-tasks',[],rows=>{rows.find(x=>x.id===t.id).leaseUntil=new Date(0).toISOString();return rows;});
  assert.equal(m.list().find(x=>x.id===t.id).status,i===2?'failed':'pending');
 }
 assert.throws(()=>m.claim(t.id));assert.throws(()=>m.complete({id:t.id,leaseToken:last.leaseToken,title:'Old',body:'old'}));
 m.change(t.id,'retry');const claim=m.claim(t.id);
 const existing=s.saveArticle({...scope,title:'Recovered Muse',body:'result'},undefined,{source:'mcp',sourceTaskId:t.id});
 assert.throws(()=>s.saveArticle({...scope,title:'Duplicate',body:'result'},undefined,{source:'mcp',sourceTaskId:t.id}));
 assert.equal(m.complete({id:t.id,leaseToken:claim.leaseToken,title:'Recovered Muse',body:'result'}).id,existing.id);
 assert.equal(m.list().find(x=>x.id===t.id).attempts,4);
});
test('RC73 publish scheduler reserves one blog slot and reconciles interrupted run without duplicate remote insert',async()=>{
 // Isolate previous queued generated item.
 for(const x of s.listArticles())if(x.status==='queued')s.queueArticle(x.id,false);
 const first=s.queueArticle(s.saveArticle({...scope,title:'Queue one',body:'body'}).id),second=s.queueArticle(s.saveArticle({...scope,title:'Queue two',body:'body'}).id);
 const job={...scope,id:'cron-a'},now=Date.now();let calls=0,release;
 const fake=async id=>{calls++;await new Promise(r=>release=r);return s.publishArticle(id,'published',()=>({posts:{insert:async()=>({data:{id:'mock-'+id,blog:{id:'1'}}})}}));};
 const pending=runs.run(job,{now,publish:fake});assert.equal((await runs.run({...job,id:'cron-b'},{now,publish:fake})).state,'duplicate-tick');release();assert.equal((await pending).state,'published');assert.equal(calls,1);
 assert.equal((await runs.run(job,{now,publish:fake})).state,'duplicate-tick');
 const next=s.listArticles().find(x=>x.status==='queued');assert.ok(next);
 const slot=Math.floor(now/60000)+1;
 s.mutate('publish-job-runs',[],rows=>[{...scope,id:'crash',jobId:job.id,articleId:next.id,slot,state:'running'},...rows]);
 // Simulate persisted remote uncertainty: no automatic new send after restart.
 s.mutate('articles',[],rows=>rows.map(x=>x.id===next.id?{...x,status:'uncertain'}:x));
 runs.recover();assert.equal(runs.status(scope).runs.find(x=>x.id==='crash').state,'interrupted');assert.ok(runs.status(scope).uncertain.some(x=>x.id===next.id));assert.equal((await runs.run(job,{now:now+120000,publish:fake})).state,'empty');assert.equal(calls,1);
});
