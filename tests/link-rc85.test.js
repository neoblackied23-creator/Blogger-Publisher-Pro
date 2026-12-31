'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc85-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),index=require('../lib/dashboard/remote-link-index'),links=require('../lib/dashboard/internal-links');
const scope={accountId:'owner',blogId:'1'},old='https://sample.blogspot.com/2026/12/story.html',fresh='https://example.com/2026/12/new-story.html';
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1']});
cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://sample.blogspot.com/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC85 confirmed live creates partial index; canonical aliases survive complete sync',async()=>{
 const a=s.saveArticle({...scope,title:'Solar power savings',body:'Test manuscript'});
 const mock=()=>({posts:{insert:async()=>({data:{id:'post1',url:old}})}});
 await s.publishArticle(a.id,'published',mock);
 assert.equal(index.status(scope).complete,false);assert.equal(index.status(scope).count,1);
 const draft=s.saveArticle({...scope,title:'Solar power savings update',body:'[Original]('+old+') and [New]('+fresh+')'});
 const next=()=>({posts:{get:async()=>({data:{id:'post1',blog:{id:'1'},status:'LIVE',url:fresh,title:'Solar power savings'}}),list:async()=>({data:{items:[{id:'post1',status:'LIVE',url:fresh,title:'Solar power savings'}]}})}});
 await s.syncKnownArticle({...scope,articleId:a.id},next);
 await index.sync(scope,next);
 assert.equal(index.status(scope).complete,true);
 assert.deepEqual(index.get(scope).posts[0].aliases,[old]);
 const audit=links.audit({...scope,id:draft.id});
 assert.equal(audit.links[0].kind,'stale-domain-link');assert.equal(audit.links[0].replacementUrl,fresh);assert.equal(audit.links[1].duplicate,true);assert.equal(audit.summary.staleLinks,1);
 assert.equal(links.suggest({...scope,id:draft.id}).suggestions.length,0);
 assert.equal(s.getArticle(draft.id).body,'[Original]('+old+') and [New]('+fresh+')');
});
test('RC85 classified news never auto-appends related heading',()=>{
 const body='Solar costs are affected by power markets. The savings vary.';
 const r=links.augmentDraft({...scope,title:'Solar power savings update',body,newsArticle:true});
 assert.equal(r,body);
});
