'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc93-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),m=require('../lib/dashboard/news-media'),t=require('../lib/dashboard/news-video-transfer'),editorial=require('../lib/dashboard/news-editorial');
const scope={accountId:'owner',blogId:'1'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://example.com/'},{blogId:'2',name:'Other',url:'https://other.example/'}]);after(()=>fs.rmSync(home,{recursive:true,force:true}));
const provenance={sourceUrl:'https://publisher.example/report',publisher:'Example News',credit:'Staff photographer',rightToUse:true,permissionBasis:'Permission from original rights holder'};
const video={...provenance,url:'https://www.youtube.com/watch?v=abc123XYZ_9',mode:'youtube',title:'News footage <test>',embedAllowed:true,description:'Actual footage',thumbnailUrl:'https://publisher.example/thumb.jpg',thumbnailRightToUse:true,uploadDate:'2026-12-30',duration:'PT1M30S'};
const image={...provenance,url:'https://publisher.example/photo.jpg',alt:'Train on track',caption:'Rail station'};
function draft(){return s.saveArticle({...scope,newsArticle:true,title:'Rail service opens in the city',body:'A new rail service opened. [Source](https://publisher.example/report)'});}
test('RC93 inspect supplied metadata, relative URLs, HLS, JSON-LD; no unsafe URLs',()=>{
 const r=m.discover({...scope,sourceUrl:provenance.sourceUrl,html:'<meta property="og:image" content="/photo.jpg"><meta property="og:video" content="/clip.m3u8"><video><source src="/clip.mp4"></video><iframe src="javascript:alert(1)"></iframe><script type="application/ld+json">{"@type":"VideoObject","embedUrl":"https://youtu.be/abc123XYZ_9","thumbnailUrl":"https://publisher.example/thumb.jpg"}</script>'});
 assert.equal(r.candidates.length,5);assert.deepEqual(r.candidates.filter(x=>x.type==='video').map(x=>x.format),['hls','mp4','youtube']);assert.ok(r.candidates.every(x=>!x.permissionVerified));assert.throws(()=>m.discover({...scope,sourceUrl:'https://127.0.0.1/',html:'<video>'}));
});
test('RC93 scoped previews, rights and stale revision; render escaped official embed and schema after sanitizer, no publication',()=>{
 const a=draft(),input={...scope,articleId:a.id,image,video},r=m.preview(input);
 assert.equal(r.audit.videoSchema,true);assert.throws(()=>m.preview({...input,blogId:'2'}));assert.throws(()=>m.preview({...input,image:{...image,rightToUse:false}}));
 assert.throws(()=>m.preview({...input,video:{...video,url:'https://evil.example/embed/abc123XYZ_9'}}));assert.throws(()=>m.apply({...input,previewToken:r.previewToken,confirm:false}));
 const revision=editorial.digest(a),b=m.apply({...input,previewToken:r.previewToken,confirm:true});
 assert.equal(a.body,b.body);assert.notEqual(editorial.digest(b),revision);assert.equal(b.status,'draft');
 const html=s.renderArticle(b,{hero:true}).html;assert.match(html,/youtube-nocookie\.com\/embed\/abc123XYZ_9/);assert.match(html,/VideoObject/);assert.match(html,/Credit: Staff photographer/);assert.match(html,/News footage &lt;test&gt;/);assert.doesNotMatch(html,/<test>/);
 assert.doesNotMatch(s.renderMarkdown('<iframe src="https://evil.example"></iframe>'),/<iframe/);
 assert.throws(()=>m.apply({...input,previewToken:r.previewToken,confirm:true}),/kedaluwarsa/);
 const edited=s.saveArticle({...b,title:'Rail opens with new schedule'},b.id);assert.deepEqual(edited.newsMedia,b.newsMedia);
});
test('RC93 HLS link only, direct MP4 with rights, incomplete metadata omits schema, stale image warning',()=>{
 const a=draft(),input={...scope,articleId:a.id,video:{...video,mode:'link',url:'https://publisher.example/stream.m3u8',thumbnailUrl:undefined}};
 const p=m.preview(input),b=m.apply({...input,previewToken:p.previewToken,confirm:true}),html=s.renderArticle(b,{hero:true}).html;assert.match(html,/Watch at source/);assert.doesNotMatch(html,/<video|<iframe|VideoObject/);
 assert.throws(()=>m.preview({...input,video:{...input.video,mode:'mp4'}}));
 const mp={...input,video:{...input.video,mode:'mp4',url:'https://publisher.example/clip.mp4'},image},p2=m.preview(mp),b2=m.apply({...mp,previewToken:p2.previewToken,confirm:true});assert.match(s.renderArticle(b2,{hero:true}).html,/<video src="https:\/\/publisher.example\/clip.mp4"/);
 assert.equal(m.audit(b2).videoSchema,false);const changed=s.saveArticle({...b2,featuredImageUrl:'https://publisher.example/other.jpg'},b2.id);assert.match(m.audit(changed).warnings.join(' '),/changed/);assert.doesNotMatch(s.renderArticle(changed,{hero:true}).html,/Image source:/);
});
test('RC93 authorized transfer validates bytes, public IP, credentials, source and confirmation; mock CDN',async()=>{
 const buf=Buffer.alloc(32);buf.writeUInt32BE(24);buf.write('ftypisom',4);const a={...scope,...provenance,url:'https://publisher.example/clip.mp4',confirm:true};
 let count=0;const deps={credentials:()=>({}),fetcher:async()=>{count++;return buf;},uploader:async(b,id)=>({secure_url:'https://res.cloudinary.com/example/video/upload/'+id+'.mp4'})};
 const r=await t.transfer(a,deps);assert.equal(r.remotePublished,false);assert.equal(r.bytes,32);assert.match(r.posterCandidate,/\.jpg$/);assert.match(r.sha256,/^[a-f0-9]{64}$/);
 await assert.rejects(t.transfer({...a,rightToUse:false},deps));await assert.rejects(t.transfer({...a,confirm:false},deps));await assert.rejects(t.transfer({...a,url:'https://abc.googlevideo.com/file.mp4'},deps));assert.equal(count,1);
 assert.equal(t.publicIP('127.0.0.1'),false);assert.equal(t.publicIP('169.254.169.254'),false);assert.equal(t.publicIP('8.8.8.8'),true);
 await assert.rejects(t.download(a.url,{lookup:async()=>[{address:'127.0.0.1'}],request:()=>assert.fail('Network must not be called')}));assert.throws(()=>t.inspect(Buffer.from('not a video')));
});
