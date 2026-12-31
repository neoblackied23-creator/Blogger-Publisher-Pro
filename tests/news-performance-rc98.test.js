'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc98-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),review=require('../lib/dashboard/news-editorial'),muse=require('../lib/dashboard/muse');
const blogs=Array.from({length:30},(_,i)=>({blogId:String(i+1),url:'https://blog'+i+'.example/'}));
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:blogs.map(x=>x.blogId)});cfg.saveAccountBlogs('owner',blogs);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const scope=i=>({accountId:'owner',blogId:String(i+1)});
const body=i=>Array.from({length:90},(_,j)=>'unique'+i+' topic'+j).join(' ')+' [Source](https://publisher.example/report)';
test('RC98 repeat audit across 30 blogs reuses content fingerprints, invalidates edited content, preserves exact checks',()=>{
 const articles=blogs.map((b,i)=>s.saveArticle({...scope(i),newsArticle:true,title:'Story '+i,body:body(i)}));
 const original=s.renderMarkdown;let count=0;s.renderMarkdown=(...a)=>{count++;return original(...a);};
 try{
  const cold=review.auditArticle(articles[0]),coldCount=count;count=0;
  const warm=review.auditArticle(articles[0]);assert.deepEqual(warm,cold);assert.ok(coldCount>=30);assert.ok(count<=3&&count<coldCount/5,'warm render count: '+count);
  s.saveArticle({...articles[1],body:articles[0].body+' New words.'},articles[1].id);
  const changed=review.auditArticle(articles[0]);assert.ok(changed.matches.some(x=>x.articleId===articles[1].id&&x.kind==='shared-phrases'&&x.score>=0.7));
  s.saveArticle({...articles[1],body:articles[0].body},articles[1].id);
  assert.ok(review.auditArticle(articles[0]).matches.some(x=>x.articleId===articles[1].id&&x.kind==='exact-body'));
  const info=review.cacheInfo();assert.ok(info.entries<=info.entryLimit&&info.characters<=info.characterLimit&&info.keys<=info.keyLimit);
 }finally{s.renderMarkdown=original;}
});
test('RC98 incomplete legacy article does not crash comparison or silently pass auto mode',()=>{
 const a=s.saveArticle({...scope(2),newsArticle:true,title:'Legacy check',body:'[Source](https://publisher.example/news)',featuredImageUrl:'https://publisher.example/photo.jpg',featuredImageAlt:'Photo'});
 s.mutate('articles',[],rows=>[...rows,{id:'legacy',...scope(3),title:'Old imported story',status:'draft'}]);
 require('../lib/dashboard/news-editorial-policy').save({...scope(2),mode:'auto',confirm:true});
 const r=review.decision(a);assert.equal(r.incompleteArchiveCount,1);assert.ok(r.autoBlockers.some(x=>x.includes('arsip lokal tanpa naskah')));assert.equal(r.publishAllowed,false);assert.throws(()=>review.auditArticle(s.getArticle('legacy')),/Naskah artikel tidak lengkap/);
});
test('RC98 recovery index preserves distinct scope and does not queue recovered drafts',()=>{
 const t=muse.create({...scope(0),topics:['Recover one']})[0];muse.claim(t.id);
 s.saveArticle({...scope(1),title:'Wrong blog',body:'Wrong scope'},undefined,{source:'mcp',sourceTaskId:t.id});
 assert.equal(muse.list().find(x=>x.id===t.id).status,'claimed');
 const a=s.saveArticle({...scope(0),title:'Correct blog',body:'Correct scope'},undefined,{source:'mcp',sourceTaskId:t.id});
 const recovered=muse.list().find(x=>x.id===t.id);assert.equal(recovered.articleId,a.id);assert.equal(recovered.status,'completed');assert.equal(s.getArticle(a.id).status,'draft');
});
