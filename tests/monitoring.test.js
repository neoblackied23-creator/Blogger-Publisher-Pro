'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-monitor-'));process.env.HOME=process.env.USERPROFILE=tmp;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),m=require('../lib/dashboard/monitoring'),cal=require('../lib/dashboard/social-calendar');
const now=Date.parse('2027-01-02T08:00:00+07:00'),iso=n=>new Date(n).toISOString(),past=iso(now-3600000),future=iso(now+3600000),old=iso(now-40*86400000);
for(const [id,blogId] of [['a','1'],['b','2']]){cfg.saveAccountCredentials(id,{tokens:{refresh_token:'fixture-secret'}});cfg.saveAccountBlogs(id,[{blogId,name:id}]);}
s.write('articles',[{id:'a1',accountId:'a',blogId:'1',title:'A',status:'published',remoteStatus:'published'},{id:'b1',accountId:'b',blogId:'2',title:'B',status:'draft'}]);
s.write('native-social-accounts',[{id:'native',platform:'facebook',provider:'meta',name:'Page',accessToken:'private-token',publishEnabled:true,expiresAt:1}]);
const job={articleId:'a1',title:'A',platform:'facebook',accountName:'Page',scheduledAt:past,caption:'caption-secret'};
s.write('social-calendar',[{...job,id:'j1',key:'same',status:'published',remoteId:'r1',closedAt:past},{...job,id:'j2',key:'miss',status:'missed',closedAt:old,reason:'Missed'},{...job,id:'j3',key:'future',status:'scheduled',scheduledAt:future}]);
s.write('native-publications',[{id:'h1',key:'same',articleId:'a1',platform:'facebook',accountName:'Page',status:'published',remoteId:'r1',finishedAt:past},{id:'h2',key:'direct',articleId:'b1',platform:'threads',accountName:'Other',status:'published',remoteId:'r2',finishedAt:past},{id:'h3',key:'unknown',articleId:'a1',platform:'facebook',accountName:'Page',status:'uncertain',createdAt:past}]);
s.write('social-dispatch',[{id:'p',articleId:'a1',title:'A',mode:'schedule',status:'scheduled',channels:['channel'],createdAt:past,date:future}]);
s.write('facebook-personal-tasks',[{id:'m',articleId:'a1',accountId:'a',blogId:'1',title:'A',profileLabel:'Personal',status:'reported-shared',scheduledAt:past,closedAt:past},{id:'m2',articleId:'a1',accountId:'a',blogId:'1',title:'A',profileLabel:'Personal',status:'pending',scheduledAt:past}]);
s.write('muse-social-proposals',[{id:'p1',accountId:'a',blogId:'1',status:'review-required'},{id:'p2',accountId:'b',blogId:'2',status:'pending'}]);
s.write('activity',[{at:past,action:'mcp',status:'success',tool:'schedule_social_publication',accountId:'a',blogId:'1',raw:'log-secret'},{at:past,action:'mcp',status:'failed',tool:'other',accountId:'b',blogId:'2'},{at:past,action:'mcp',status:'success',tool:'unknown client'}]);
after(()=>{cal.stop();fs.rmSync(tmp,{recursive:true,force:true});});
test('monitoring de-duplicates linked native history and distinguishes Postiz acceptance/manual sharing',()=>{
 const r=m.report({days:30},now);
 assert.equal(r.counts.published,2);assert.equal(r.counts['remote-scheduled'],1);assert.equal(r.counts['manual-shared'],1);assert.equal(r.counts.uncertain,1);
 assert.equal(r.history.filter(x=>x.id==='h1'||x.id==='j1').length,1);assert.equal(r.upcoming.length,2);
 assert.equal(r.attention.find(x=>x.id==='j2').canReschedule,true);assert(!r.history.some(x=>x.id==='j2'));
 assert.equal(r.trend.reduce((n,x)=>n+x.published,0),2);assert.equal(r.trend.reduce((n,x)=>n+x.remoteAccepted,0),1);
 assert.equal(r.trend.at(-1).day,'2027-01-02');assert.equal(r.proposals.review,1);
});
test('blog scope, retained MCP events, safe redaction, worker state',()=>{
 const r=m.report({accountId:'a',blogId:'1',days:7},now);
 assert.equal(r.articles.total,1);assert.equal(r.counts.published,1);assert.equal(r.mcp.calls,1);assert.equal(r.mcp.success,1);
 assert(!r.history.some(x=>x.articleId==='b1'));assert.equal(r.worker.enabled,false);assert.equal(r.connections[0].expired,true);
 const raw=JSON.stringify(r);for(const sentinel of ['private-token','fixture-secret','caption-secret','log-secret'])assert(!raw.includes(sentinel));
 assert.throws(()=>m.report({accountId:'a',blogId:'2'},now),/Blog/);assert.throws(()=>m.report({days:365},now),/Periode/);
});
