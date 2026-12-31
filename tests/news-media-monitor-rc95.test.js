'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc95-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),m=require('../lib/dashboard/news-media'),h=require('../lib/dashboard/news-media-health'),monitor=require('../lib/dashboard/news-media-monitor'),access=require('../lib/mcp/access');
const t={accountId:'owner',blogId:'1'},other={accountId:'owner',blogId:'2'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});
cfg.saveAccountBlogs('owner',Array.from({length:3},(_,i)=>({blogId:String(i+1),name:'News '+(i+1),url:'https://example'+i+'.com/'})));
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const args=a=>({accountId:a.accountId,blogId:a.blogId,articleId:a.id});
const url='https://publisher.example/photo.jpg?private=never-store-this';
function create(scope=t,featured=true){
 const a=s.saveArticle({...scope,newsArticle:true,title:'News '+scope.blogId,body:'News report. [Source](https://publisher.example/report)'});
 if(!featured)return a;
 const input={...args(a),image:{url,sourceUrl:'https://publisher.example/report',publisher:'Publisher',credit:'Reporter',rightToUse:true,permissionBasis:'Licensed',alt:'Rail station'}};
 return m.apply({...input,previewToken:m.preview(input).previewToken,confirm:true});
}
test('RC95 explicit checks retain minimal scoped evidence; issue, partial, expiry and changed revision stay distinct',async()=>{
 const a=create(),b=create(other),c=create(t,false),fixture={status:404,type:'image/jpeg',bytes:0};
 let calls=0;const checked=await h.check(args(a),{fetcher:async()=>{calls++;return fixture;}});
 assert.equal(calls,1);assert.equal(checked.historySaved,true);assert.deepEqual(s.getArticle(a.id),a);
 const current=monitor.report(t),row=current.articles.find(x=>x.articleId===a.id);
 assert.equal(row.health.state,'issue');assert.ok(row.flags.includes('healthIssues'));assert.ok(current.articles.find(x=>x.articleId===c.id).flags.includes('missingFeatured'));
 assert.equal(current.articles.some(x=>x.articleId===b.id),false);
 s.mutate('articles',[],rows=>rows.map(x=>x.id===a.id?{...x,remoteSyncedAt:new Date().toISOString()}:x));
 assert.equal(monitor.report(t).articles.find(x=>x.articleId===a.id).health.state,'issue','unchanged metadata polling does not invalidate evidence');
 const stored=JSON.stringify(s.read('news-media-checks',[]));assert.doesNotMatch(stored,/never-store-this|publisher\.example|refresh_token/);
 const future=Date.parse(checked.checkedAt)+24*3600000;assert.equal(monitor.report(t,future).articles.find(x=>x.articleId===a.id).health.state,'expired');
 const edit=s.saveArticle({...a,title:'Edited title'},a.id);assert.equal(monitor.report(t).articles.find(x=>x.articleId===edit.id).health.state,'changed');
 await h.check(args(b),{fetcher:async()=>({status:403,type:'text/html'})});
 const r=monitor.report(other);assert.equal(r.articles.find(x=>x.articleId===b.id).health.state,'partial');assert.equal(r.totals.healthIssues,0);
 assert.throws(()=>monitor.report({accountId:'owner',blogId:'3'}),/tidak terdaftar/);
 assert.equal(access.visible({profile:'blog-read'},'get_news_media_monitor'),true);
 assert.throws(()=>access.authorize({profile:'blog-read',...t},'get_news_media_monitor',other),/di luar akses/);
});
test('RC95 LIVE markup evidence is independent, no article edits and no automatic remote requests',async()=>{
 const a=create(),live={...a,remoteId:'123',remoteStatus:'published',status:'published',remoteUrl:'https://example0.com/news'};
 s.mutate('articles',[],rows=>rows.map(x=>x.id===a.id?live:x));
 let calls=0;
 const r=await h.verify(args(live),{clientFactory:()=>({posts:{get:async()=>{calls++;return {data:{id:'123',blog:{id:'1'},status:'LIVE',url:live.remoteUrl,content:'<p>Missing image</p>'}};}}})});
 assert.equal(r.historySaved,true);assert.equal(calls,1);assert.deepEqual(s.getArticle(a.id),live);
 const summary=monitor.report(t),row=summary.articles.find(x=>x.articleId===a.id);
 assert.equal(row.live.state,'issue');assert.equal(row.live.counts.missingRemote,1);assert.equal(row.live.publicPageState,'not-requested');assert.equal(row.health.state,'not-checked');assert.equal(calls,1);
});
test('RC95 does not save a check when article changes in flight, workspace excludes unselected blogs',async()=>{
 const a=create();
 const r=await h.check(args(a),{fetcher:async()=>{s.saveArticle({...a,title:'Changed during check'},a.id);return {status:200,type:'image/jpeg',bytes:12};}});
 assert.equal(r.stale,true);assert.equal(r.historySaved,false);assert.equal(s.read('news-media-checks',[]).some(x=>x.articleId===a.id),false);
 const overview=monitor.workspace();assert.equal(overview.registeredBlogs,2);assert.equal(overview.blogs.length,2);assert.equal(overview.blogs.some(x=>x.blogId==='3'),false);
 assert.equal(overview.totals.attention,overview.blogs.reduce((n,b)=>n+b.attention,0));
});
test('RC95 sample limit is per blog, not global; missing image counts are bounded and truncation explicit',()=>{
 // Use local data records to model large inventories without provider calls.
 const base=create(t,false);
 s.mutate('articles',[],rows=>[...rows,...Array.from({length:55},(_,i)=>({...base,id:'sample-'+i,title:'Sample '+i}))]);
 const r=monitor.workspace(),one=r.blogs.find(x=>x.blogId==='1'),two=r.blogs.find(x=>x.blogId==='2');
 assert.equal(one.sampledArticles,50);assert.equal(one.truncated,true);assert.equal(one.missingFeatured,50);
 assert.ok(two.sampledArticles>0);assert.equal(r.truncated,true);
});
test('RC95 30 authorized blogs get a summary each without provider calls',()=>{
 const blogs=Array.from({length:30},(_,i)=>({blogId:String(i+1),name:'News '+(i+1),url:'https://news'+i+'.example/'}));
 cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:blogs.map(b=>b.blogId)});
 cfg.saveAccountBlogs('owner',blogs);
 const fixture=create(t,false);
 s.mutate('articles',[],rows=>[...rows,...blogs.slice(2).map((b,i)=>({...fixture,id:'multi-news-'+i,blogId:b.blogId,title:b.name}))]);
 const r=monitor.workspace();assert.equal(r.registeredBlogs,30);assert.equal(r.blogs.length,30);
 assert.ok(r.blogs.every(b=>b.newsArticles>=1));assert.equal(r.blogsTruncated,false);
 assert.equal(r.totals.newsArticles,r.blogs.reduce((n,b)=>n+b.newsArticles,0));
});
