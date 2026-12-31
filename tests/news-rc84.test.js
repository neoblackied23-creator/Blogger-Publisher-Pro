'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc84-'));process.env.HOME=home;process.env.USERPROFILE=home;
const s=require('../lib/dashboard/studio'),p=require('../lib/dashboard/news-editorial-policy'),r=require('../lib/dashboard/news-editorial'),n=require('../lib/dashboard/news-discovery'),cfg=require('../lib/multiconfig'),ops=require('../lib/dashboard/operations');
const a={accountId:'fixture',blogId:'1'},b={accountId:'fixture',blogId:'2'};
cfg.saveAccountCredentials('fixture',{tokens:{refresh_token:'fixture'}});cfg.saveAccountBlogs('fixture',[{blogId:'1',name:'News',url:'https://news.example/'},{blogId:'2',name:'Other',url:'https://other.example/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const now=Date.parse('2026-12-29T12:00:00Z');
function row(id,title,date,views,audio,lang){return{id,snippet:{title,publishedAt:date,defaultAudioLanguage:audio,defaultLanguage:lang},statistics:{viewCount:String(views)}};}
const rows=[
 row('aaaaaaaaaaa','Fresh reporting','2026-12-28',10,'en-US'),
 row('bbbbbbbbbbb','Old news','2026-12-20',9999,'en'),
 row('ccccccccccc','বাংলা সংবাদ বাংলা সংবাদ','2026-12-29',900),
 row('ddddddddddd','News commentary','2026-12-29',800,'bn','en'),
 row('eeeeeeeeeee','Title metadata','2026-12-29',70,undefined,'en'),
 row('fffffffffff','Unknown language','2026-12-29',100),
 row('ggggggggggg','Future upload','2026-12-30',999,'en'),
 row('hhhhhhhhhhh','Missing date',undefined,999,'en')
];
const fetcher=async(url)=>{assert.equal(url.searchParams.get('maxResults'),'50');return{ok:true,json:async()=>({items:rows})};};
test('RC84 chart applies upload age locally, prefers matching language, does not mislabel audio',async()=>{
 const x=await n.discover({...a,mode:'popular-chart',days:2,category:'0',limit:5},{now,key:'fixture',fetcher});
 assert.deepEqual(x.candidates.map(v=>v.videoId),['eeeeeeeeeee','aaaaaaaaaaa','fffffffffff','ccccccccccc','ddddddddddd']);
 assert.deepEqual(x.filterSummary,{sampled:8,outsideDateWindow:3,excludedByLanguage:0,returned:5});
 assert.equal(x.candidates[0].languageEvidence.basis,'provider-default-language');assert.equal(x.candidates[3].languageEvidence.status,'likely-mismatch');
 assert.equal(x.candidates[4].languageEvidence.basis,'provider-audio-language');assert.equal(x.candidates[4].sourceHint,'opinion-or-analysis-title');
 assert.match(x.note,/not audio analysis/);assert.equal(x.publishedAfter,'2026-12-27T12:00:00.000Z');
});
test('RC84 strict language retains only matching provider signals; any sorts by views; prefer persists per blog',async()=>{
 const strict=await n.discover({...a,mode:'popular-chart',languagePolicy:'strict',limit:5},{now,key:'fixture',fetcher});
 assert.deepEqual(strict.candidates.map(v=>v.videoId),['eeeeeeeeeee','aaaaaaaaaaa']);assert.equal(strict.filterSummary.excludedByLanguage,3);
 const any=await n.discover({...a,mode:'popular-chart',languagePolicy:'any',limit:1},{now,key:'fixture',fetcher});
 assert.equal(any.candidates[0].videoId,'ccccccccccc');
 n.saveProfile({...a,languagePolicy:'strict'});assert.equal(n.profile(a).languagePolicy,'strict');assert.equal(n.profile(b).languagePolicy,'prefer');assert.throws(()=>n.saveProfile({...a,languagePolicy:'fake'}));
});
test('RC84 dedicated news blog covers old imported and manual drafts; unrelated blog unaffected',async()=>{
 const legacy=s.saveArticle({...a,title:'Legacy article before news designation',body:'No linked source.'});
 const other=s.saveArticle({...b,title:'Personal blog entry',body:'Personal notes without external sources.'});
 assert.equal(r.status({...a,id:legacy.id}).editorialApplies,false);
 p.save({...a,mode:'auto',allArticles:true,confirm:true});
 const report=r.status({...a,id:legacy.id});assert.equal(report.classification,'news-blog');assert.equal(report.requiresReview,true);assert.equal(report.publishAllowed,false);assert.equal(report.risk,'high');
 assert.throws(()=>s.queueArticle(legacy.id),/risiko tinggi/);
 await assert.rejects(s.publishArticle(legacy.id,'published',()=>{throw Error('network called');}),/risiko tinggi/);
 assert.equal(ops.dryRun({...a,articleId:legacy.id,mode:'published'}).localChecksPassed,false);
 assert.equal(r.status({...b,id:other.id}).editorialApplies,false);assert.equal(s.queueArticle(other.id).status,'queued');
 const remote=await s.importRemote(a.accountId,a.blogId,'remote-1',()=>({posts:{get:async()=>({data:{id:'remote-1',blog:{id:a.blogId},status:'DRAFT',title:'Imported remote news',content:'<p>Unsupported claim.</p>'}})}}));
 assert.equal(remote.status,'remote-draft');assert.equal(r.status({...a,id:remote.id}).publishAllowed,false);
 p.save({...a,mode:'manual',allArticles:false});assert.equal(r.status({...a,id:remote.id}).editorialApplies,true);
});
test('RC84 explicit news and known news labels are sticky, while generic labels stay unclassified',()=>{
 const draft=s.saveArticle({...b,title:'Explicit news',body:'No source link',newsArticle:true});
 const tagged=s.saveArticle({...b,title:'Tagged article',body:'No external references',labels:['World News']});
 const ordinary=s.saveArticle({...b,title:'World travel guide',body:'Travel notes.',labels:['World']});
 assert.equal(r.status({...b,id:draft.id}).classification,'explicit-news');
 assert.equal(r.status({...b,id:tagged.id}).classification,'news-label');
 assert.equal(r.status({...b,id:ordinary.id}).editorialApplies,false);
 const changed=s.saveArticle({...tagged,labels:[],newsArticle:false},tagged.id);
 assert.equal(r.status({...b,id:changed.id}).editorialApplies,true);
 assert.throws(()=>s.queueArticle(changed.id),/risiko tinggi/);
});
