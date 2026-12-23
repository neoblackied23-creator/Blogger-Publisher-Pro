'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-repurpose-'));process.env.HOME=process.env.USERPROFILE=tmp;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),r=require('../lib/dashboard/repurpose'),native=require('../lib/dashboard/native-publish'),social=require('../lib/dashboard/social');
process.env.POSTIZ_API_KEY='fixture';process.env.POSTIZ_API_URL='http://127.0.0.1:4000/public/v1';
cfg.saveAccountCredentials('a',{tokens:{refresh_token:'secret'}});cfg.saveAccountBlogs('a',[{blogId:'1',name:'Blog'}]);
const live={id:'article',accountId:'a',blogId:'1',title:'Tips blogging',description:'Pembahasan mengenai blogging. '.repeat(40),body:'![cover](https://example.test/cover.jpg)',remoteStatus:'published',remoteUrl:'https://example.test/blog',status:'published'};
s.write('articles',[live,{...live,id:'draft',remoteStatus:'draft'}, {...live,id:'unknown',status:'uncertain'}]);
s.write('native-social-accounts',[{id:'ig',platform:'instagram',provider:'meta',name:'IG',externalId:'1',accessToken:'secret',publishEnabled:true}]);
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('generates bounded platform-specific drafts, original link, no provider call or persistence',()=>{
 const result=r.generate({articleId:'article',style:'casual',hashtags:['Tips','#Blog','Tips']});
 assert.equal(result.variants.length,13);
 for(const v of result.variants){assert(Array.from(v.caption).length<=v.limit);assert(v.caption.includes(live.remoteUrl));assert(v.caption.includes('#Tips'));}
 assert.notEqual(result.variants.find(v=>v.platform==='x').caption,result.variants.find(v=>v.platform==='linkedin').caption);
 assert.equal(result.variants.find(v=>v.platform==='instagram').imageUrl,'https://example.test/cover.jpg');
 assert.equal(r.load('article').draft,null);assert.deepEqual(s.read('native-publications',[]),[]);
});
test('custom CTA, English CTA language and unicode-safe truncation',()=>{
 const v=r.generate({articleId:'article',language:'en',style:'professional',cta:'Learn more:',hashtags:['Teknik_Kimia']});
 assert(v.variants.every(v=>v.caption.includes('Learn more:')));
 const unicode={...live,title:'🙂'.repeat(400),description:'🙂'.repeat(500)};s.write('articles',[unicode]);
 for(const v of r.generate({articleId:'article'}).variants){assert(Array.from(v.caption).length<=v.limit);assert(!v.caption.includes('\ufffd'));}
 s.write('articles',[live,{...live,id:'draft',remoteStatus:'draft'},{...live,id:'unknown',status:'uncertain'}]);
});
test('rejects drafts, uncertain articles, invalid hashtag, image URL and platform',()=>{
 assert.throws(()=>r.generate({articleId:'draft'}),/tayang/);
 assert.throws(()=>r.generate({articleId:'unknown'}),/tayang/);
 assert.throws(()=>r.generate({articleId:'article',hashtags:['bad tag']}),/Hashtag/);
 assert.throws(()=>r.generate({articleId:'article',imageUrl:'http://example.test/a.jpg'}),/HTTPS/);
 assert.throws(()=>r.save({articleId:'article',variants:[{platform:'__proto__',caption:'fake'}]}),/Platform/);
 assert.throws(()=>r.save({articleId:'article',variants:[{platform:'threads',caption:'no link'}]}),/URL asli/);
});
test('saved editable variants prefill native and Postiz, manual no duplicated URL, stale URL invalidates draft',async()=>{
 const v=r.generate({articleId:'article'}).variants;
 v.find(x=>x.platform==='instagram').caption='Edit IG '+live.remoteUrl;
 v.find(x=>x.platform==='threads').caption='Edit Threads '+live.remoteUrl;
 const saved=r.save({articleId:'article',variants:v});
 assert.equal(r.load('article').draft.variants.length,13);
 assert.equal(native.preview('article').accounts[0].caption,'Edit IG '+live.remoteUrl);
 assert.equal(native.preview('article').accounts[0].imageUrl,'https://example.test/cover.jpg');
 const p=await social.preview('article',async()=>Response.json([{id:'th',identifier:'threads',name:'Threads'}]));
 assert.equal(p.channels[0].caption,'Edit Threads '+live.remoteUrl);
 assert(!r.personalCaption(live).includes(live.remoteUrl));
 assert(!JSON.stringify(saved).includes('secret'));
 s.write('articles',[{...live,remoteUrl:live.remoteUrl+'/changed'}]);
 assert.equal(r.load('article').draft,null);
});
