'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc86-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),review=require('../lib/dashboard/news-editorial'),media=require('../lib/dashboard/media');
const scope={accountId:'owner',blogId:'1'},url='https://example.org/image.jpg';
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1']});cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://sample.blogspot.com/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC86 fact hints exclude URL dates and ID, retain numbers readers see',()=>{
 const a=s.saveArticle({...scope,newsArticle:true,title:'Report',body:'On December 28, the figure reached 25%. [Source](https://news.example/2026/99231). https://news.example/2025/7777. <span title="12345">Another figure: 37.</span>'});
 assert.deepEqual(review.auditArticle(a).factHints.articleNumbers,['28','25%','37']);
});
test('RC86 caption selected from gallery, escaped, revision-bound and cleared with new image',()=>{
 const asset=media.register({...scope,title:'Illustration',url,alt:'A landscape',caption:'AI illustration <not a photo> & reference',rightToUse:true});
 const a=s.saveArticle({...scope,title:'Landscape news',body:'Text [Source](https://news.example/story)',newsArticle:true});
 const opts={...scope,articleId:a.id,assetId:asset.id},p=media.previewFeatured(opts),r=media.applyFeatured({...opts,previewToken:p.previewToken,confirm:true});
 assert.equal(r.featuredImageCaption,asset.caption);assert.notEqual(review.digest(r),review.digest(a));
 const html=s.renderArticle(r,{hero:true}).html;assert.match(html,/AI illustration &lt;not a photo&gt; &amp; reference/);assert.equal((html.match(/AI illustration/g)||[]).length,1);
 const dupe=s.renderArticle({...r,body:'![]('+url+')\n\nAI illustration &lt;not a photo&gt; &amp; reference\n\nBody'},{hero:true});assert.equal((dupe.html.match(/AI illustration/g)||[]).length,1);
 const mid=s.renderArticle({...r,body:'Lead text.\n\n![]('+url+')\n\nAI illustration &lt;not a photo&gt; &amp; reference\n\nBody'},{hero:true});assert.equal((mid.html.match(/AI illustration/g)||[]).length,1);assert.ok(mid.html.indexOf('AI illustration')<mid.html.indexOf('Lead text'));
 assert.equal(s.saveArticle({accountId:r.accountId,blogId:r.blogId,title:r.title,body:r.body,featuredImageUrl:'https://example.org/other.jpg'},r.id).featuredImageCaption,'');
});
test('RC86 generation snapshot carries actual caption and no news related section',()=>{
 const r=require('../lib/dashboard/generation-finish').prepare({...scope,newsTask:true,postProcess:{featuredImage:true,internalLinks:true}}, {title:'Different news item',body:'News body with reference [Source](https://other.example/report)'},{image:{url,alt:'A scene',caption:'Editorial illustration'}});
 assert.equal(r.data.featuredImageCaption,'Editorial illustration');
});
