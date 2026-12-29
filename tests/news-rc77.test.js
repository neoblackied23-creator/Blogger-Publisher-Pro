'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc77-'));process.env.HOME=home;process.env.USERPROFILE=home;delete process.env.YOUTUBE_DATA_API_KEY;
const s=require('../lib/dashboard/studio'),cfg=require('../lib/multiconfig'),i=require('../lib/dashboard/news-intelligence'),news=require('../lib/dashboard/news-discovery'),muse=require('../lib/dashboard/muse');
const scope={accountId:'owner',blogId:'1'},other={accountId:'owner',blogId:'2'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});
cfg.saveAccountBlogs('owner',[{blogId:'1',url:'https://news.example/'},{blogId:'2',url:'https://other.example/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const topic='City council approves new transit expansion',eventKey='city-transit-2026-12-29';
const sources=[
 {url:'https://www.msn.com/en-us/news/one?utm_source=x',role:'report',originalUrl:'https://reporter.example/news/story',publisher:'Reporter',reviewed:true,publishedAt:'2026-12-29'},
 {url:'https://news.yahoo.com/story',role:'syndicated',originalUrl:'https://reporter.example/news/story?fbclid=z',publisher:'Reporter',reviewed:true,publishedAt:'2026-12-29'},
 {url:'https://news.yahoo.com/no-original',role:'report',reviewed:true},
 {url:'https://www.youtube.com/watch?v=aaaaaaaaaaa',role:'primary',reviewed:true},
 {url:'https://city.example/announcement',role:'primary',publisher:'City government',reviewed:true,publishedAt:'2026-12-29',notes:'Announcement text is reported by submitter.'},
];
let story;
test('RC77 provenance groups syndication, excludes video/unknown originals, preserves uncertainty',()=>{
 story=i.save({...scope,topic,eventKey,openQuestions:'Funding still disputed',sources});
 assert.equal(story.assessment.reportedPublisherGroups,2);assert.equal(story.assessment.primaryReported,true);assert.equal(story.assessment.liveEvidenceVerified,false);
 const fresh=i.assessSources(story,Date.parse('2026-12-29T12:00:00Z'),2);assert.equal(fresh.freshness.withinWindow,3);assert.equal(fresh.freshness.dated,3);
 assert.equal(story.sources[0].role,'syndicated');assert.equal(story.sources[3].role,'video');assert.equal(story.sources[0].url,'https://www.msn.com/en-us/news/one');
 assert.match(story.assessment.warnings.join(' '),/konflik/);assert.equal(i.list(other).length,0);assert.throws(()=>i.get({...other,id:story.id}),/tidak ditemukan/);
 assert.throws(()=>i.save({...scope,topic,sources:[sources[0],{...sources[0],url:'https://www.msn.com/en-us/news/one?utm_medium=y'}]}),/duplikat/);
 assert.throws(()=>i.save({...scope,topic,sources:[{url:'file:///secret',role:'primary'}]}),/HTTP/);
 assert.throws(()=>i.save({...scope,topic,sources:[{url:'https://a.example',role:'report',publishedAt:'tomorrow'}]}),/ISO/);
});
test('RC77 local topic matches are scoped, exact identity and similarity advisory',()=>{
 s.saveArticle({...scope,title:'City council approves transit expansion plan',body:'Existing article'});
 s.saveArticle({...other,title:topic,body:'Other blog'});
 const matches=i.matches({...scope,topic});assert.ok(matches.some(x=>x.type==='article'&&x.score>=0.5));assert.ok(!matches.some(x=>x.type==='article'&&x.title===topic));
 assert.ok(matches.some(x=>x.id===story.id&&x.exact));assert.equal(i.similarity('sports match','unrelated politics'),0);
});
test('RC77 story task retains snapshot, detects duplicate, allows deliberate follow-up',async()=>{
 const t=news.createTask({...scope,storyId:story.id});assert.equal(t.newsStoryId,story.id);assert.equal(t.newsVideoId,'aaaaaaaaaaa');assert.equal(t.newsStoryRevision,story.revision);assert.equal(t.queueOnComplete,false);
 assert.match(t.editorialPrompt,/Funding still disputed/);assert.match(t.editorialPrompt,/not verified evidence/);
 assert.throws(()=>news.createTask({...scope,storyId:story.id}),/sudah memiliki tugas/);
 assert.throws(()=>news.createTask({...other,storyId:story.id}),/tidak ditemukan/);
 assert.throws(()=>i.save({...scope,id:story.id,revision:'stale',topic,sources:[]}),/sudah berubah/);
 const updated=i.save({...scope,id:story.id,revision:story.revision,topic,eventKey,openQuestions:'New question',sources:[]});
 const claim=await news.claimTask(t.id);assert.equal(claim.newsResearchSnapshot.sources.length,5);assert.equal(claim.newsResearchSnapshot.openQuestions,'Funding still disputed');assert.equal(claim.newsStoryRevision,story.revision);
 const a=muse.complete({id:t.id,leaseToken:claim.leaseToken,title:'Transit expansion gets approval',body:'An original draft.'});assert.equal(a.status,'draft');
 assert.throws(()=>news.createTask({...scope,storyId:updated.id}),/sudah memiliki tugas/);
 const next=news.createTask({...scope,storyId:updated.id,allowFollowUp:true});assert.equal(next.newsResearchSnapshot.openQuestions,'New question');
});
