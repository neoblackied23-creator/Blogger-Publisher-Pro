'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc74-'));process.env.HOME=home;process.env.USERPROFILE=home;delete process.env.YOUTUBE_DATA_API_KEY;
const n=require('../lib/dashboard/news-discovery'),s=require('../lib/dashboard/studio'),m=require('../lib/dashboard/muse'),r=require('../lib/dashboard/research'),cfg=require('../lib/multiconfig');
const scope={accountId:'fixture',blogId:'1'},other={accountId:'fixture',blogId:'2'};
cfg.saveAccountCredentials(scope.accountId,{tokens:{refresh_token:'fixture'}});cfg.saveAccountBlogs(scope.accountId,[{blogId:'1',name:'News'},{blogId:'2',name:'Other'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC74 per-blog defaults US/English and scoped preferences; rejects invalid values',()=>{
 assert.equal(n.profile(scope).region,'US');assert.equal(n.profile(scope).language,'English');
 n.saveProfile({...scope,region:'GB',query:'Business',days:3});
 assert.equal(n.profile(scope).region,'GB');assert.equal(n.profile(other).region,'US');
 assert.throws(()=>n.saveProfile({...scope,days:0}));assert.throws(()=>n.profile({...scope,blogId:'invalid'}));
});
test('RC74 official API search filters by recent uploads, returns real counts and sorts them without exposing key',async()=>{
 const now=Date.parse('2026-12-29T12:00:00Z'),calls=[];
 const row=(id,views,date)=>({id,snippet:{title:'News '+id,channelTitle:'Channel',publishedAt:date},statistics:{viewCount:views}});
 const fetcher=async(url,opts)=>{calls.push([url,opts]);return{ok:true,json:async()=>({items:url.pathname.endsWith('/search')?['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc','bad'].map(videoId=>({id:{videoId}})):[row('aaaaaaaaaaa','100','2026-12-28'),row('bbbbbbbbbbb','200','2026-12-28'),row('ccccccccccc','99999','2026-12-20'),row('ddddddddddd','99999','2026-12-28')]})};};
 const out=await n.discover({...scope,mode:'recent-views'},{fetcher,now,key:'fixture-secret'});
 assert.equal(calls.length,2);assert.equal(calls[0][0].host,'youtube.googleapis.com');assert.equal(calls[0][0].searchParams.get('order'),'viewCount');assert.equal(calls[0][0].searchParams.get('regionCode'),'GB');assert.equal(calls[0][0].searchParams.get('publishedAfter'),'2026-12-26T12:00:00.000Z');assert.equal(calls[0][1].headers['X-Goog-Api-Key'],'fixture-secret');assert.equal(calls[0][1].redirect,'error');assert.deepEqual(out.candidates.map(v=>v.viewCount),[200,100]);assert.ok(!JSON.stringify(out).includes('fixture-secret'));
 await assert.rejects(n.discover(scope),/YOUTUBE_DATA_API_KEY/);
 await assert.rejects(n.discover(scope,{key:'fixture-secret',fetcher:async()=>{throw Error('fixture-secret');}}),e=>!e.message.includes('fixture-secret'));
});
test('RC84 popular chart applies date window locally and does not misrepresent source scope',async()=>{
 const out=await n.discover({...scope,mode:'popular-chart'},{key:'x',now:Date.parse('2026-12-29T12:00:00Z'),fetcher:async(url)=>{assert.equal(url.searchParams.get('chart'),'mostPopular');assert.equal(url.searchParams.has('publishedAfter'),false);return{ok:true,json:async()=>({items:[{id:'aaaaaaaaaaa',snippet:{title:'Chart video',publishedAt:'2026-12-28T10:00:00Z'},statistics:{}}]})};}});
 assert.equal(out.publishedAfter,'2026-12-26T12:00:00.000Z');assert.equal(out.candidates[0].viewCount,null);assert.equal(out.query,null);
});
test('RC74 Muse receives independent research guidance, optional scoped dossier, no API key or auto publication required',()=>{
 const topic='International news update',videoUrl='https://www.youtube.com/watch?v=aaaaaaaaaaa';
 const brief=n.brief({...scope,topic,videoUrl});assert.deepEqual(brief.sources.map(x=>x.name),['YouTube','MSN News','Yahoo News']);assert.equal(brief.liveEvidenceVerified,false);assert.throws(()=>n.brief({...scope,videoUrl:'https://example.com/watch?v=aaaaaaaaaaa'}));
 const dossier=r.save({...scope,topic,sources:[{url:'https://example.com/news',title:'Fixture',type:'news'}]});
 assert.throws(()=>n.createTask({...other,topic,researchId:dossier.id}));assert.throws(()=>n.createTask({...scope,topic,queue:true}));
 const task=n.createTask({...scope,topic,videoUrl,researchId:dossier.id});assert.equal(task.status,'pending');assert.equal(task.queueOnComplete,false);
 const claim=m.claim(task.id);assert.match(claim.editorialPrompt,/MSN and Yahoo News/);assert.match(claim.editorialPrompt,/independent corroboration/);assert.match(claim.editorialPrompt,/example.com\/news/);assert.match(claim.editorialPrompt,/aaaaaaaaaaa/);
 const article=m.complete({id:claim.id,leaseToken:claim.leaseToken,title:'Original fixture headline',body:'Original reporting.'});assert.equal(article.status,'draft');assert.equal(s.listArticles().length,1);
});
