'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-social-'));process.env.HOME=process.env.USERPROFILE=tmp;
process.env.POSTIZ_API_URL='http://127.0.0.1:4200/api/public/v1';process.env.POSTIZ_API_KEY='fixture-secret';
const s=require('../lib/dashboard/studio'),social=require('../lib/dashboard/social'),cfg=require('../lib/multiconfig');
cfg.saveAccountCredentials('a',{tokens:{refresh_token:'fixture'}});cfg.saveAccountBlogs('a',[{blogId:'123',name:'Demo'}]);
s.write('articles',[{id:'article',accountId:'a',blogId:'123',title:'Tips blogging',description:'Artikel baru',remoteStatus:'published',remoteUrl:'https://example.com/post',status:'published'},{id:'draft',accountId:'a',blogId:'123',title:'draft',status:'draft'}]);
const list=[{id:'t',identifier:'threads',name:'Threads'},{id:'x',identifier:'x',name:'X'},{id:'i',identifier:'instagram',name:'IG'},{id:'f',identifier:'facebook',disabled:true}];
let sends=0,last;
const fake=async(url,opts)=>{assert.equal(opts.headers.Authorization,'fixture-secret');assert.equal(opts.redirect,'error');if(url.endsWith('/integrations'))return Response.json(list);sends++;last=JSON.parse(opts.body);return Response.json(last.posts.map(p=>({postId:'p-'+p.integration.id,integration:p.integration.id})));};
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('preview only published articles, masks credentials and blocks media-only or disabled channels',async()=>{
 const r=await social.preview('article',fake);
 assert.equal(r.channels.find(c=>c.id==='i').available,false);assert.equal(r.channels.find(c=>c.id==='f').available,false);assert(r.channels.find(c=>c.id==='t').caption.includes(r.url));assert(!JSON.stringify(social.status()).includes('fixture-secret'));
 await assert.rejects(social.preview('draft',fake),/sudah terbit/);
 assert.throws(()=>social.config({POSTIZ_API_URL:'http://evil.test/public/v1'}));
});
test('confirmed multi-channel scheduling sends exact destination and prevents duplicate/overlap',async()=>{
 const now=Date.now(),date=new Date(now+3600000).toISOString(),posts=[{channelId:'t',content:'Baca https://example.com/post'},{channelId:'x',content:'https://example.com/post'}];
 const req={articleId:'article',posts,mode:'schedule',date,confirm:true};
 await assert.rejects(social.dispatch({...req,confirm:false},fake,now),/Konfirmasi/);
 await assert.rejects(social.dispatch({...req,posts:[{channelId:'i',content:posts[0].content}]},fake,now),/Channel/);
 await assert.rejects(social.dispatch({...req,posts:[{channelId:'t',content:'no link'}]},fake,now),/URL artikel/);
 const r=await social.dispatch(req,fake,now);
 assert.equal(r.status,'scheduled');assert.equal(last.type,'schedule');assert.equal(last.date,date);assert.equal(last.posts[1].settings.who_can_reply_post,'everyone');assert.equal(sends,1);
 await assert.rejects(social.dispatch({...req,posts:[posts[0]]},fake,now),/sudah pernah/);
 assert.equal(sends,1);
});
test('draft mode keeps draft; unknown response persists and cannot automatically duplicate',async()=>{
 const req={articleId:'article',posts:[{channelId:'t',content:'https://example.com/post'}],mode:'draft',confirm:true};
 const r=await social.dispatch(req,fake);assert.equal(r.status,'draft-created');assert.equal(last.type,'draft');
 const uncertain={...req,posts:[{channelId:'x',content:'https://example.com/post'}]};
 const bad=async(url,opts)=>url.endsWith('/integrations')?fake(url,opts):Promise.reject(Error('timeout'));
 await assert.rejects(social.dispatch(uncertain,bad),/belum diketahui/);
 assert.equal(social.status().history[0].status,'uncertain');
 await assert.rejects(social.dispatch(uncertain,fake),/sudah pernah/);
});
