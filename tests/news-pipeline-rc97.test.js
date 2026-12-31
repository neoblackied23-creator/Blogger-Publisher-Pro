'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc97-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),news=require('../lib/dashboard/news-discovery'),muse=require('../lib/dashboard/muse'),pipeline=require('../lib/dashboard/news-pipeline'),monitor=require('../lib/dashboard/news-media-monitor'),media=require('../lib/dashboard/media');
const scope={accountId:'owner',blogId:'1'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1','2']});cfg.saveAccountBlogs('owner',[{blogId:'1',url:'https://blog.example/'},{blogId:'2',url:'https://other.example/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
const source={sourceUrl:'https://publisher.example/report',publisher:'Publisher',credit:'Staff',rightToUse:true,permissionBasis:'Documented license'};
const image={...source,url:'https://publisher.example/photo.jpg',alt:'Station building',caption:'Station'};
const video={...source,url:'https://youtu.be/abc123XYZ_9',mode:'youtube',title:'Official recording',embedAllowed:true};
function task(topic){const t=news.createTask({...scope,topic});return muse.claim(t.id);}
const completion=(t,extra={})=>({id:t.id,leaseToken:t.leaseToken,title:t.topic,body:'The announcement is described in the [source](https://publisher.example/report).',...extra});
test('RC97 atomic structured news completion, idempotency and scoped pipeline evidence',()=>{
 const t=task('New station opening'),input=completion(t,{newsMedia:{image,video}});
 const a=muse.complete(input);assert.equal(a.status,'draft');assert.equal(a.featuredImageUrl,image.url);assert.equal(a.newsMedia.video.mode,'youtube');assert.match(a.featuredImageCaption,/Credit: Staff/);
 const html=s.renderArticle(a,{hero:true}).html;assert.equal((html.match(/<iframe /g)||[]).length,1);assert.match(html,/Image source:/);
 assert.equal(muse.complete(input).id,a.id);assert.equal(s.listArticles().filter(x=>x.sourceTaskId===t.id).length,1);
 const args={...scope,articleId:a.id};let r=pipeline.status(args);assert.equal(r.task.status,'completed');assert.equal(r.editorial.localGateAllows,false);assert.equal(r.media.health.state,'not-checked');assert.equal(r.media.provenance,true);
 assert.ok(!Object.hasOwn(r.editorial,'matches'));assert.ok(!Object.hasOwn(r.task,'leaseToken'));assert.throws(()=>pipeline.status({...args,blogId:'2'}));
 monitor.save(a,'health',{checkedAt:new Date().toISOString(),results:[{state:'reachable'}]});assert.equal(pipeline.status(args).media.health.state,'checked');
 s.saveArticle({...a,body:a.body+' Another sentence.'},a.id);assert.equal(pipeline.status(args).media.health.state,'changed');
});
test('RC97 rejects invalid rights or mismatched gallery asset before a draft is written; retry works',()=>{
 const t=task('Railway extension'),asset=media.register({...scope,title:'Gallery asset',url:'https://publisher.example/other.jpg',alt:'Other building',rightToUse:true});
 const input=completion(t,{newsMedia:{image:{...image,rightToUse:false}}});
 assert.throws(()=>muse.complete(input),/hak penggunaan/);
 assert.throws(()=>muse.complete(completion(t,{imageAssetId:asset.id,newsMedia:{image}})),/tidak cocok/);
 assert.throws(()=>muse.complete(completion(t,{newsMedia:{video:{...video,embedAllowed:false}}})),/embed resmi/);
 assert.equal(s.listArticles().filter(x=>x.sourceTaskId===t.id).length,0);assert.equal(muse.list().find(x=>x.id===t.id).status,'claimed');
 const a=muse.complete(completion(t,{imageAssetId:asset.id,newsMedia:{image:{...image,url:asset.url}}}));assert.equal(a.featuredImageUrl,asset.url);
});
test('RC97 newsMedia rejected on ordinary tasks; no media retains prior behavior',()=>{
 const t=muse.claim(muse.create({...scope,topics:['Ordinary guide']})[0].id);
 assert.throws(()=>muse.complete(completion(t,{newsMedia:{image}})),/hanya untuk tugas berita/);
 const a=muse.complete(completion(t));assert.equal(a.status,'draft');assert.equal(a.newsMedia,undefined);assert.throws(()=>pipeline.status({...scope,articleId:a.id}),/bukan berita/);
});

test('RC99 invalid recovered media URLs do not enter outgoing HTML and auto editorial gate holds',()=>{
 const t=task('Recovered news media'),a=muse.complete(completion(t,{newsMedia:{image,video}}));
 s.mutate('articles',[],rows=>rows.map(x=>x.id===a.id?{...x,newsMedia:{image:{...x.newsMedia.image,sourceUrl:'javascript:alert(1)'},video:{...x.newsMedia.video,url:'javascript:alert(2)'}}}:x));
 const recovered=s.getArticle(a.id),render=s.renderArticle(recovered,{hero:true}).html,review=require('../lib/dashboard/news-editorial');
 assert.doesNotMatch(render,/javascript:|<iframe|Image source:|VideoObject/);
 const report=review.auditArticle(recovered);assert.equal(report.mediaAudit.warnings.filter(w=>w.startsWith('Invalid stored ')).length,2);
 assert.ok(report.warnings.some(w=>w.includes('Metadata media tersimpan tidak valid')));
 require('../lib/dashboard/news-editorial-policy').save({...scope,mode:'auto',confirm:true});
 const gate=review.decision(recovered);assert.equal(gate.publishAllowed,false);
 const readiness=pipeline.status({...scope,articleId:recovered.id});assert.equal(readiness.media.provenance,false);assert.equal(readiness.media.videoMode,null);assert.ok(readiness.next.includes('preview_news_media / apply_news_media'));assert.ok(gate.autoBlockers.some(w=>w.includes('Metadata media tersimpan tidak valid')));
});
