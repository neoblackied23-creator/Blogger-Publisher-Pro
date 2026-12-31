'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc94-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),m=require('../lib/dashboard/news-media'),h=require('../lib/dashboard/news-media-health'),access=require('../lib/mcp/access');
const scope={accountId:'owner',blogId:'1'},other={accountId:'owner',blogId:'2'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://example.com/'},{blogId:'2',name:'Other',url:'https://other.example/'}]);after(()=>fs.rmSync(home,{recursive:true,force:true}));
const prov={sourceUrl:'https://publisher.example/report',publisher:'Publisher',credit:'Reporter',rightToUse:true,permissionBasis:'Licensed'};
const image={...prov,url:'https://publisher.example/photo.jpg',alt:'Rail station',caption:'Station'};
const video={...prov,url:'https://publisher.example/clip.mp4',mode:'mp4',title:'Rail footage',description:'Rail service',thumbnailUrl:'https://publisher.example/thumb.jpg',thumbnailRightToUse:true,uploadDate:'2026-12-30'};
function draft(t=scope,media={image,video}){const a=s.saveArticle({...t,newsArticle:true,title:'Rail service opens in the city',body:'A new rail service opened. [Source](https://publisher.example/report)'});const input={...t,articleId:a.id,...media};return m.apply({...input,previewToken:m.preview(input).previewToken,confirm:true});}
const args=a=>({accountId:a.accountId,blogId:a.blogId,articleId:a.id});
test('RC94 bounded HEAD and embed status distinguish definitive failures from inconclusive; fallback preview only',async()=>{
 const a=draft(),calls=[];const fetcher=async(u,o)=>{calls.push([u,o]);return {status:u.endsWith('clip.mp4')?404:u.endsWith('thumb.jpg')?403:200,type:u.endsWith('mp4')?'video/mp4':'image/jpeg',bytes:400000};};
 const r=await h.check(args(a),{fetcher});assert.deepEqual(r.results.map(x=>x.state),['reachable','unavailable','inconclusive']);assert.ok(r.results[0].optimizationSuggested);assert(calls.every(x=>x[1].method==='HEAD'));
 const f=await h.fallback(args(a),{fetcher});assert.equal(f.proposal.request.video.mode,'link');assert.equal(f.proposal.request.video.url,prov.sourceUrl);assert.deepEqual(s.getArticle(a.id),a);
 const applied=m.apply({...f.proposal.request,previewToken:f.proposal.previewToken,confirm:true});assert.equal(applied.newsMedia.video.mode,'link');assert.doesNotMatch(s.renderArticle(applied,{hero:true}).html,/<video/);
 const yt=draft(scope,{video:{...video,url:'https://youtu.be/abc123XYZ_9',mode:'youtube',embedAllowed:true}});const out=await h.fallback(args(yt),{fetcher,youtubeDetails:async()=>({video:{embeddable:false}})});assert.equal(out.proposal.reason,'video-source-link-fallback');
 const inconclusive=draft();const none=await h.fallback(args(inconclusive),{fetcher:async()=>({status:403,type:'text/html'})});assert.equal(none.proposal,null);
 await assert.rejects(h.check({...args(a),blogId:'2'},{fetcher}),/tidak ditemukan/);
});
test('RC94 pinned public transport rejects private DNS before connecting, rejects redirects as confirmed failure',async()=>{
 await assert.rejects(h.requestPublic('https://publisher.example/photo.jpg',{lookup:async()=>[{address:'127.0.0.1'}],request:()=>assert.fail('network request made')}),/publik/);
 assert.equal(h.classify({status:302,type:'text/html'},'image'),'redirect-unverified');assert.equal(h.classify({status:200,type:'text/html'},'video'),'unexpected-type');assert.equal(h.classify({status:429},'image'),'inconclusive');
});
test('RC94 duplicate detection exact URL, canonical YouTube and stored hash across blogs; restricted to full keys',()=>{
 const a=draft(scope,{image,video:{...video,url:'https://youtu.be/abc123XYZ_9',mode:'youtube',embedAllowed:true}}),b=draft(other,{image:{...image,url:'https://cdn.example/other.jpg'},video:{...video,url:'https://www.youtube.com/watch?v=abc123XYZ_9',mode:'youtube',embedAllowed:true}});
 s.write('media-assets',[{id:'1',...scope,url:image.url,imageInfo:{sha256:'fixture'}},{id:'2',...other,url:b.featuredImageUrl,imageInfo:{sha256:'fixture'}}]);
 const r=h.scan(args(a)),match=r.matches.find(x=>x.articleId===b.id);assert.equal(match.sameBlog,false);assert.equal(match.matches.find(x=>x.role==='featured').match,'same-stored-sha256');assert.equal(match.matches.find(x=>x.role==='video').match,'same-url-or-youtube-id');assert.equal(match.matches.find(x=>x.role==='thumbnail').match,'same-url-or-youtube-id');
 assert.equal(access.visible({profile:'blog-read'},'find_news_media_duplicates'),false);assert.equal(access.visible({profile:'full'},'find_news_media_duplicates'),true);
 const ranked=h.rank({...args(a),candidates:[{url:'https://publisher.example/stock.jpg',type:'image',title:'Dog outdoors'},{url:image.url,type:'image',title:'Rail service station',rightToUse:true,permissionBasis:'licensed'}]});assert.equal(ranked.candidates[0].url,image.url);assert.equal(ranked.candidates[0].requiresVerification,true);
});
test('RC94 LIVE verification reads only, detects missing video and optional public HTML; requires matching live identity',async()=>{
 const a=draft(),live={...a,remoteId:'123',remoteStatus:'published',remoteUrl:'https://example.com/news.html',status:'published'};
 s.mutate('articles',[],rows=>rows.map(x=>x.id===a.id?live:x));
 let calls=0;const clientFactory=()=>({posts:{get:async req=>{calls++;assert.equal(req.postId,'123');return {data:{id:'123',blog:{id:'1'},status:'LIVE',url:live.remoteUrl,content:'<img src="'+image.url+'"><video src="'+video.url+'"></video>'}};}}});
 const out=await h.verify({...args(live),checkPublicPage:true},{clientFactory,fetcher:async(url,opts)=>{assert.equal(url,live.remoteUrl);assert.equal(opts.maxBytes,2*1024*1024);return {status:200,type:'text/html',body:Buffer.from('<img data-src="'+image.url+'">')};}});
 assert.equal(calls,1);assert.equal(out.publicPageState,'html-read');assert.equal(out.results.find(x=>x.role==='video').presentInPublicHtml,false);assert.equal(out.results.find(x=>x.role==='video').storedInBlogger,true);assert.equal(out.results.find(x=>x.role==='featured').presentInPublicHtml,true);assert.deepEqual(s.getArticle(a.id),live);
 await assert.rejects(h.verify(args(live),{clientFactory:()=>({posts:{get:async()=>({data:{id:'wrong'}})}})}),/tidak cocok/);
});
test('RC94 optimized authorized image creates new asset and preview preserving original source; no automatic draft write',async()=>{
 const a=draft();const buf=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==','base64');
 // Construct valid PNG fixture with CRCs using existing zlib helper.
 const z=require('node:zlib'),chunk=(type,data)=>{const header=Buffer.alloc(8);header.writeUInt32BE(data.length);header.write(type,4);const crc=Buffer.alloc(4);crc.writeUInt32BE(z.crc32(Buffer.concat([Buffer.from(type),data])));return Buffer.concat([header,data,crc]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;const png=Buffer.concat([buf.subarray(0,8),chunk('IHDR',ihdr),chunk('IDAT',z.deflateSync(Buffer.from([0,0,0,0]))),chunk('IEND',Buffer.alloc(0))]);
 let calls=0;const deps={fetcher:async(u,o)=>{assert.equal(o.accept,'image/*');return {status:200,body:png};},upload:async input=>{calls++;assert.equal(input.optimize.format,'webp');return {url:'https://cdn.example/optimized.webp'};}};
 await assert.rejects(h.optimize({...args(a),confirm:true,rightToModify:false},deps));assert.equal(calls,0);
 const r=await h.optimize({...args(a),confirm:true,rightToModify:true},deps);assert.equal(calls,1);assert.equal(r.proposal.request.image.sourceUrl,prov.sourceUrl);assert.equal(r.proposal.request.image.credit,prov.credit);assert.deepEqual(s.getArticle(a.id),a);
});
test('RC94 safe transport pins approved IP, sends no credentials, and never follows redirects',async()=>{
 const {EventEmitter}=require('node:events');let calls=0,seen;
 const result=await h.requestPublic('https://publisher.example/photo.jpg',{lookup:async()=>[{address:'8.8.8.8',family:4}],request:(url,opts,callback)=>{
  calls++;seen=opts;const req=new EventEmitter();req.destroy=e=>{if(e)req.emit('error',e);req.emit('close');};
  req.end=()=>{opts.lookup('publisher.example',{all:false},(e,address,family)=>{assert.equal(address,'8.8.8.8');assert.equal(family,4);});
   const res=new EventEmitter();res.statusCode=302;res.headers={location:'https://127.0.0.1/private','content-type':'text/html'};res.destroy=()=>req.emit('close');callback(res);};return req;
 }});
 assert.equal(calls,1);assert.equal(result.status,302);assert.equal(seen.method,'HEAD');assert.equal(seen.agent,false);assert.equal(seen.headers.Authorization,undefined);assert.equal(seen.headers.Cookie,undefined);
});
