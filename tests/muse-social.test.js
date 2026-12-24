'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-muse-social-'));process.env.HOME=process.env.USERPROFILE=tmp;
Object.assign(process.env,{SOCIAL_OAUTH_ORIGIN:'https://example.test',META_CLIENT_ID:'app',META_CLIENT_SECRET:'secret',META_GRAPH_VERSION:'v24.0',POSTIZ_API_KEY:'postiz-secret',POSTIZ_API_URL:'http://127.0.0.1:4000/public/v1'});
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),m=require('../lib/dashboard/muse-social');
const now=Date.parse('2027-01-01T00:00:00+07:00'),url='https://example.test/article';
for(const [id,blog] of [['a','1'],['b','2']]){cfg.saveAccountCredentials(id,{tokens:{refresh_token:'secret'}});cfg.saveAccountBlogs(id,[{blogId:blog,name:id}]);}
s.write('articles',[{id:'a1',accountId:'a',blogId:'1',title:'Article',remoteStatus:'published',remoteUrl:url},{id:'b1',accountId:'b',blogId:'2',title:'Other',remoteStatus:'published',remoteUrl:url+'/other'}]);
s.write('native-social-accounts',['page','page2','page3'].map(id=>({id,provider:'meta',platform:'facebook',name:id,externalId:id,accessToken:'private-token',publishEnabled:true})));
const req={accountId:'a',blogId:'1',articleId:'a1',route:'native',destinationId:'page',caption:'Read '+url,scheduledAt:new Date(now+3600000).toISOString()};
let writes=0;const fake=async (url,opts)=>{if(url.endsWith('/integrations'))return Response.json([{id:'channel',identifier:'threads',name:'Threads'}]);if(url.endsWith('/posts')){writes++;return Response.json([{postId:'remote-id',integration:'channel'}]);}throw Error('unexpected');};
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('destination discovery and preview scoped and token-redacted',async()=>{
 const d=await m.destinations(req,fake);
 assert(d.destinations.some(x=>x.route==='native'));assert(d.destinations.some(x=>x.route==='postiz'));assert(!JSON.stringify(d).includes('secret')&&!JSON.stringify(d).includes('private-token'));
 assert.equal(m.preview(req).variants.length,13);
 assert.throws(()=>m.preview({...req,accountId:'b',blogId:'2'}),/bukan milik/);
});
test('optional proposal remains pending until dashboard approval',async()=>{
 const p=await m.create(req,fake,now);assert.equal(p.status,'pending');assert.equal(s.read('social-calendar',[]).length,0);
 await assert.rejects(m.create(req,fake,now),/serupa/);
 await assert.rejects(m.change(p.id,{action:'approve',confirm:false},fake,now),/Konfirmasi/);
 const a=await m.change(p.id,{action:'approve',confirm:true},fake,now);assert.equal(a.status,'approved');assert.equal(a.actor,'dashboard');
 assert.equal(s.read('social-calendar',[])[0].status,'scheduled');
 await assert.rejects(m.change(p.id,{action:'approve',confirm:true},fake,now),/tidak dapat/);
});
test('direct native schedule and scoped cancellation require no dashboard approval',async()=>{
 const a=await m.scheduleDirect({...req,destinationId:'page2'},fake,now);assert.equal(a.status,'approved');assert.equal(a.actor,'mcp-direct');
 assert.equal(m.list(req).find(x=>x.id===a.id).delivery.status,'scheduled');
 assert.throws(()=>m.changeSchedule({accountId:'b',blogId:'2',id:a.resultId,action:'cancel'},now),/bukan milik/);
 const job=m.changeSchedule({...req,id:a.resultId,action:'cancel'},now);assert.equal(job.status,'cancelled');
 assert.equal(m.publicationStatus({...req,month:'2027-01'}).proposals.find(x=>x.id===a.id).delivery.status,'cancelled');
});
test('direct Postiz scheduling sends once, manual creates reminder only',async()=>{
 const a=await m.scheduleDirect({...req,route:'postiz',destinationId:'channel'},fake,now);assert.equal(a.status,'approved');assert.equal(writes,1);
 assert.equal(m.list(req).find(x=>x.id===a.id).delivery.status,'scheduled');
 await assert.rejects(m.scheduleDirect({...req,route:'postiz',destinationId:'channel'},fake,now),/serupa/);assert.equal(writes,1);
 const b=await m.scheduleDirect({...req,route:'manual',profileLabel:'Personal'},fake,now);assert.equal(b.route,'manual');
 assert.equal(s.read('facebook-personal-tasks',[]).find(x=>x.id===b.resultId).caption,'Read');
});
test('direct native publish is user-directed and retains native duplicate guard',async()=>{
 let sends=0;const mock=async()=>{sends++;return Response.json({id:'native-id'});};
 const a=await m.publishNow({...req,destinationId:'page3'},mock);assert.equal(a.remoteId,'native-id');
 await assert.rejects(m.publishNow({...req,destinationId:'page3'},mock),/sudah pernah/);assert.equal(sends,1);
});
test('interrupted approval is not replayed; scopes isolate publication status',async()=>{
 const p=await m.create({...req,route:'manual',profileLabel:'Interrupted'},fake,now);
 const rows=s.read('muse-social-proposals',[]);rows.find(x=>x.id===p.id).status='approving';s.write('muse-social-proposals',rows);
 assert.equal(m.list(req).find(x=>x.id===p.id).status,'review-required');
 assert.deepEqual(m.publicationStatus({accountId:'b',blogId:'2',month:'2027-01'}).proposals,[]);
 await assert.rejects(m.change(p.id,{action:'approve',confirm:true},fake,now),/tidak dapat/);
});
