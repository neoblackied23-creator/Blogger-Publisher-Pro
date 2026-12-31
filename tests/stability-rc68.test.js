'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc68-'));process.env.HOME=tmp;process.env.USERPROFILE=tmp;
const {BloggerPublisherCore}=require('../lib/sdk/core'),{journalPath}=require('../lib/sdk/publication-journal'),{acquire}=require('../lib/sdk/process-lock'),matter=require('gray-matter');
const make=(name,slug=false)=>{const file=path.join(tmp,name+'.md');fs.writeFileSync(file,'---\ntitle: Test Title\nstatus: published\n'+(slug?'slug: test-slug\n':'')+'---\n\nBody.\n');return file;};
function sdk(posts){const p=new BloggerPublisherCore({authClient:{},blogId:'blog1'});p.blogger={posts};return p;}
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('legacy insert failure is held, explicit recovery binds existing post without duplicate insert',async()=>{
 const file=make('uncertain'),post={id:'123',blog:{id:'blog1'},title:'Test Title',content:'',status:'LIVE',url:'https://example.test/123'};let inserts=0;
 const p=sdk({insert:async(req,opt)=>{inserts++;assert.equal(opt.retry,false);assert.equal(opt.timeout,30000);post.content=req.requestBody.content;assert.equal(JSON.parse(fs.readFileSync(journalPath(file))).stage,'pending');throw Error('simulated lost response');},get:async()=>({data:post})});
 await assert.rejects(p.publishFile(file),/lost response/);await assert.rejects(p.publishFile(file),/uncertain/);assert.equal(inserts,1);
 await assert.rejects(p.recoverFile(file,'wrong'),/identity/);assert.equal((await p.recoverFile(file,'123')).postId,'123');assert.equal(String(matter(fs.readFileSync(file,'utf8')).data.blogger_id),'123');assert.equal(fs.existsSync(journalPath(file)),false);
});
test('legacy slug patch failure keeps returned post ID and blocks new insert',async()=>{
 const file=make('slug',true);let calls=0;const post={id:'42',blog:{id:'blog1'},title:'test-slug',content:'',status:'LIVE'};
 const p=sdk({insert:async(req)=>{calls++;post.content=req.requestBody.content;return{data:post};},patch:async()=>{assert.equal(String(matter(fs.readFileSync(file,'utf8')).data.blogger_id),'42');throw Error('slug patch timeout');},get:async()=>({data:post})});
 await assert.rejects(p.publishFile(file),/slug patch timeout/);await assert.rejects(p.publishFile(file),/uncertain/);assert.equal(calls,1);
 assert.equal(JSON.parse(fs.readFileSync(journalPath(file))).remoteId,'42');await p.recoverFile(file,'42');assert.equal(fs.existsSync(journalPath(file)),false);
});
test('legacy successful insert persists frontmatter and skips unchanged files',async()=>{
 const file=make('success');let calls=0;
 const p=sdk({insert:async()=>({data:{id:String(++calls),blog:{id:'blog1'}}})});
 assert.equal((await p.publishFile(file)).status,'published');assert.equal((await p.publishFile(file)).status,'skipped');assert.equal(calls,1);
});
test('exclusive process lock rejects second process and releases on normal completion',()=>{
 const f=path.join(tmp,'worker.lock'),release=acquire(f),mod=path.resolve(__dirname,'../lib/sdk/process-lock.js');
 try{const r=cp.spawnSync(process.execPath,['-e','require('+JSON.stringify(mod)+').acquire(process.argv[1])',f],{encoding:'utf8'});assert.notEqual(r.status,0);assert.match(r.stderr,/lock already exists/);}finally{release();}
 const next=acquire(f);next();assert.equal(fs.existsSync(f),false);
});
test('legacy overlapping scheduler runs for same blog are skipped, independent blog can run',async()=>{
 const {runExclusive}=require('../lib/api/routes/schedules');let resolve;const held=new Promise(r=>{resolve=r;});
 const first=runExclusive({id:'one',blogId:'same'},()=>held);
 assert.deepEqual(await runExclusive({id:'two',blogId:'same'},()=>{throw Error('must not run');}),{skipped:true});
 assert.equal(await runExclusive({id:'three',blogId:'other'},()=>5),5);resolve();await first;
 assert.equal(await runExclusive({id:'two',blogId:'same'},()=>6),6);
});
test('studio log failure does not change successful publication result; bad blog response remains uncertain',async()=>{
 const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio');
 cfg.saveAccountCredentials('fixture',{tokens:{refresh_token:'fixture'},selectedBlogIds:['b']});cfg.saveAccountBlogs('fixture',[{blogId:'b'}]);
 const activity=path.join(cfg.BASE_DIR,'studio','activity.json'),a=s.saveArticle({accountId:'fixture',blogId:'b',title:'One',body:'Body'});
 fs.mkdirSync(activity);try{
  const out=await s.publishArticle(a.id,'published',()=>({posts:{insert:async()=>({data:{id:'1',blog:{id:'b'},url:'https://example.test/1'}})}}));assert.equal(out.status,'published');
  const b=s.saveArticle({accountId:'fixture',blogId:'b',title:'Two',body:'Body'});
  await assert.rejects(s.publishArticle(b.id,'draft',()=>({posts:{insert:async()=>({data:{id:'2',blog:{id:'other'}}})}})),/tidak cocok/);
  assert.equal(s.getArticle(b.id).status,'uncertain');
 }finally{fs.rmdirSync(activity);}
});

test('RC83 server exits with dedicated lock code without deleting stale lock',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-lock-rc83-')),base=path.join(home,'.blogger-publisher'),lock=path.join(base,'server-worker.lock');
 try{fs.mkdirSync(base);const record=JSON.stringify({pid:999999,createdAt:new Date().toISOString()});fs.writeFileSync(lock,record);
 const r=spawnSync(process.execPath,[path.join(__dirname,'../bin/serve.js'),'--port=19826'],{env:{...process.env,HOME:home,USERPROFILE:home},encoding:'utf8',timeout:10000});
 require('node:assert/strict').equal(r.status,73);require('node:assert/strict').match(r.stderr,/Workspace terkunci/);require('node:assert/strict').equal(fs.readFileSync(lock,'utf8'),record);
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});
