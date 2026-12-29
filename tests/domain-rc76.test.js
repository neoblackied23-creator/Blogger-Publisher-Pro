'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc76-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),domain=require('../lib/dashboard/blog-domain');
const scope={accountId:'owner',blogId:'1'},other={accountId:'owner',blogId:'2'},old='https://sample.blogspot.com/',base='https://www.example.com/',permalink=base+'2026/12/new-slug.html';
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});
cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:old},{blogId:'2',name:'Other',url:'https://other.example.com/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const article=s.saveArticle({...scope,title:'Title',body:'Original manuscript'});
s.mutate('articles',[],all=>all.map(a=>({...a,status:'published',remoteId:'post1',remoteStatus:'published',remoteUrl:old+'2026/12/old-slug.html'})));
const client=()=>({blogs:{get:async q=>({data:{id:q.blogId,url:base}})},posts:{get:async q=>({data:{id:q.postId,blog:{id:q.blogId},status:'LIVE',url:permalink,title:'Remote title'}}),list:async()=>({data:{items:[{id:'post1',blog:{id:'1'},status:'LIVE',url:permalink,title:'Remote title'}]}})}});
test('RC76 detects domain by Blog ID, holds stale URLs and reconciles actual permalink without writes',async()=>{
 assert.equal(domain.status(scope).pending,false);
 const r=await domain.check(scope,client);
 assert.equal(r.currentUrl,base);assert.equal(r.history.length,1);assert.equal(r.history[0].from,old);assert.equal(r.pending,true);assert.equal(r.staleArticles,1);
 assert.equal(cfg.getAccountBlogs('owner')[1].url,'https://other.example.com/');assert.equal(domain.current(scope,s.getArticle(article.id).remoteUrl),false);
 assert.throws(()=>domain.assertArticle(s.getArticle(article.id)),/Domain blog berubah/);
 assert.equal((await domain.check(scope,client)).history.length,1);
 const result=await domain.reconcile(scope,client);assert.equal(result.pending,false);assert.equal(result.staleArticles,0);
 assert.equal(s.getArticle(article.id).remoteUrl,permalink);assert.equal(s.getArticle(article.id).body,'Original manuscript');assert.equal(s.getArticle(article.id).remoteId,'post1');
 assert.equal(require('../lib/dashboard/remote-link-index').get(scope).posts[0].remoteUrl,permalink);
 assert.equal(result.searchConsoleNeedsReview,true);
});
test('RC76 rejects mismatched provider response and records manual refresh independently',async()=>{
 await assert.rejects(domain.check(scope,()=>({blogs:{get:async()=>({data:{id:'2',url:'https://bad.example/'}})}})),/tidak cocok/);
 assert.equal(cfg.getAccountBlogs('owner')[0].url,base);
 const previous=cfg.getAccountBlogs('owner'),fresh=previous.map(b=>b.blogId==='2'?{...b,url:'https://changed.example/'}:b);
 domain.observeAccountRefresh('owner',previous,fresh);cfg.saveAccountBlogs('owner',fresh);
 assert.equal(domain.status(other).history[0].from,'https://other.example.com/');
 assert.equal(domain.status(other).pending,true);assert.equal(domain.status(scope).history.length,1);
});
test('RC76 periodic worker respects due time and holds old manual social links',async()=>{
 const now=Date.now()+7*3600000;let calls=0;await domain.tick((accountId,blogId)=>{
  assert.equal(accountId,'owner');calls++;return {blogs:{get:async()=>({data:{id:blogId,url:cfg.getAccountBlogs(accountId).find(b=>b.blogId===blogId).url}})}};
 },now);
 assert.equal(calls,1);
 const personal=require('../lib/dashboard/facebook-personal');
 const job=personal.create({articleId:article.id,profileLabel:'Fixture',scheduledAt:new Date(now+60000).toISOString()},now);
 const next='https://new.example.com/';await domain.check(scope,()=>({blogs:{get:async()=>({data:{id:'1',url:next}})}}),now);
 assert.equal(personal.list(scope,now+60000).find(x=>x.id===job.id).state,'domain-review');
 assert.throws(()=>personal.shareLink(job.id,now+60000),/URL artikel berubah/);
 assert.equal(domain.status(scope).manualSocialReview,1);
 const r=await domain.reconcile(scope,client,now);
 assert.equal(r.pending,true);assert.equal(r.staleArticles,1);assert.equal(r.lastSync.staleIndex,1);
});
