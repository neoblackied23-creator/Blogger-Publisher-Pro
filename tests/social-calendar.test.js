'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-calendar-'));process.env.HOME=process.env.USERPROFILE=tmp;
Object.assign(process.env,{SOCIAL_OAUTH_ORIGIN:'https://example.test',META_CLIENT_ID:'app',META_CLIENT_SECRET:'secret',META_GRAPH_VERSION:'v24.0',THREADS_CLIENT_ID:'app',THREADS_CLIENT_SECRET:'secret'});
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),native=require('../lib/dashboard/native-publish'),cal=require('../lib/dashboard/social-calendar');
const now=Date.parse('2027-01-01T00:00:00+07:00'),iso=n=>new Date(n).toISOString(),url='https://example.test/post';
cfg.saveAccountCredentials('blog',{tokens:{refresh_token:'secret'}});cfg.saveAccountBlogs('blog',[{blogId:'1',name:'Blog'}]);
s.write('articles',[{id:'a',accountId:'blog',blogId:'1',title:'Article',remoteStatus:'published',remoteUrl:url}]);
const accounts=['one','two','three','four','five','six','seven','eight'].map(id=>({id,provider:'meta',platform:'facebook',name:id,externalId:id,accessToken:'private-token',publishEnabled:true}));
s.write('native-social-accounts',accounts);
const req=(id,t=now+120000)=>({articleId:'a',accountId:id,caption:'Read '+url,scheduledAt:iso(t),confirm:true});
let calls=0;
const fake=async()=>{calls++;return Response.json({id:'provider-'+calls});};
const publish=x=>native.publish(x,fake);
after(()=>{cal.stop();fs.rmSync(tmp,{recursive:true,force:true});});
test('confirmed job is immutable, rejects duplicate target, and accepts separate accounts',()=>{
 assert.throws(()=>cal.create({...req('one'),confirm:false},now),/Konfirmasi/);
 assert.throws(()=>cal.create(req('one',now),now),/minimal/);
 assert.throws(()=>cal.create({...req('one'),scheduledAt:'2027-01-01T08:00'},now),/zona waktu/);
 const a=cal.create(req('one'),now),b=cal.create(req('two',now+180000),now);
 assert.equal(a.status,'scheduled');assert.equal(a.caption,'Read '+url);assert(!JSON.stringify(a).includes('private-token'));
 assert.throws(()=>cal.create(req('one',now+360000),now),/antrean/);
 assert.equal(cal.change(b.id,{action:'reschedule',scheduledAt:iso(now+300000),confirm:true},now).scheduledAt,iso(now+300000));
 assert.equal(cal.change(b.id,{action:'cancel',confirm:true},now).status,'cancelled');
 assert.equal(calls,0);
});
test('worker runs at due time, exactly once and records remote id',async()=>{
 await cal.tick({now:now+119000,publish});assert.equal(calls,0);
 await cal.tick({now:now+120000,publish});assert.equal(calls,1);
 await cal.tick({now:now+200000,publish});assert.equal(calls,1);
 const r=cal.calendar('2027-01',now).entries.find(x=>x.accountId==='one');
 assert.equal(r.status,'published');assert.equal(r.remoteId,'provider-1');
 assert.throws(()=>cal.change(r.id,{action:'cancel',confirm:true},now),/diproses/);
});
test('missed schedule does not send a backlog and can be explicitly rescheduled',async()=>{
 const a=cal.create(req('three'),now);
 await cal.tick({now:now+120000+16*60000,publish});assert.equal(calls,1);
 assert.equal(cal.calendar('2027-01',now).entries.find(x=>x.id===a.id).status,'missed');
 cal.change(a.id,{action:'reschedule',scheduledAt:iso(now+25*60000),confirm:true},now+20*60000);
 await cal.tick({now:now+25*60000,publish});assert.equal(calls,2);
});
test('network uncertainty blocks repeated send and restart recovery is conservative',async()=>{
 const a=cal.create(req('four'),now);
 let attempts=0;
 await cal.tick({now:now+120000,publish:x=>native.publish(x,async()=>{attempts++;throw Error('timeout');})});
 await cal.tick({now:now+130000,publish});assert.equal(attempts,1);assert.equal(calls,2);
 assert.equal(cal.calendar('2027-01',now).entries.find(x=>x.id===a.id).status,'uncertain');
 assert.throws(()=>cal.change(a.id,{action:'reschedule',scheduledAt:iso(now+600000),confirm:true},now),/belum pasti/);
 const b=cal.create(req('five'),now),rows=s.read('social-calendar',[]);rows.find(x=>x.id===b.id).status='sending';s.write('social-calendar',rows);
 cal.recover(now+180000);assert.equal(cal.calendar('2027-01',now).entries.find(x=>x.id===b.id).status,'uncertain');
 await cal.tick({now:now+180000,publish});assert.equal(calls,2);
});
test('execution revalidates account identity and article URL, no provider call if changed',async()=>{
 const a=cal.create(req('six'),now);
 s.write('articles',[{id:'a',accountId:'blog',blogId:'1',title:'Article',remoteStatus:'published',remoteUrl:url+'/changed'}]);
 await cal.tick({now:now+120000,publish});assert.equal(calls,2);
 assert.equal(cal.calendar('2027-01',now).entries.find(x=>x.id===a.id).status,'failed');
 s.write('articles',[{id:'a',accountId:'blog',blogId:'1',title:'Article',remoteStatus:'published',remoteUrl:url}]);
});
test('calendar uses WIB boundaries and includes remote Postiz / manual task, not draft',()=>{
 const start=cal.monthWindow('2027-01',now);assert.equal(iso(start.from),'2026-12-31T17:00:00.000Z');
 s.write('social-dispatch',[{id:'p',title:'Postiz',mode:'schedule',date:iso(now),status:'scheduled',channels:['channel']},{id:'draft',mode:'draft',date:iso(now)},{id:'prev',mode:'schedule',date:iso(now-1),status:'scheduled'}]);
 s.write('facebook-personal-tasks',[{id:'m',title:'Manual',profileLabel:'profile',status:'pending',scheduledAt:iso(now+60000)}]);
 const jan=cal.calendar('2027-01',now);
 assert.equal(jan.timezone,'Asia/Jakarta');assert(jan.entries.some(x=>x.id==='p'&&x.status==='remote-scheduled'));assert(jan.entries.some(x=>x.id==='m'&&x.source==='manual'));assert(!jan.entries.some(x=>x.id==='prev'||x.id==='draft'));
 assert.throws(()=>cal.monthWindow('2027-13'),/Bulan/);
});
