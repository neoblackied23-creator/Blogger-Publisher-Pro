'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-native-pub-'));process.env.HOME=process.env.USERPROFILE=tmp;
Object.assign(process.env,{SOCIAL_OAUTH_ORIGIN:'https://example.test',META_CLIENT_ID:'m',META_CLIENT_SECRET:'s',META_GRAPH_VERSION:'v24.0',THREADS_CLIENT_ID:'t',THREADS_CLIENT_SECRET:'s'});
const s=require('../lib/dashboard/studio'),pub=require('../lib/dashboard/native-publish'),cfg=require('../lib/multiconfig'),native=require('../lib/dashboard/native-social');
cfg.saveAccountCredentials('a',{tokens:{refresh_token:'fixture'}});cfg.saveAccountBlogs('a',[{blogId:'123',name:'Demo'}]);
s.write('articles',[{id:'article',accountId:'a',blogId:'123',title:'Tips',remoteStatus:'published',remoteUrl:'https://example.com/post'},{id:'draft',accountId:'a',blogId:'123',title:'Draft'}]);
const profiles=[['fb','facebook','meta',true],['ig','instagram','meta',true],['th','threads','threads',true],['ro','facebook','meta',false],['exp','threads','threads',true],['bad','facebook','meta',true]];
s.write('native-social-accounts',profiles.map(([id,platform,provider,publishEnabled])=>({id,platform,provider,publishEnabled,name:id,externalId:id,accessToken:'private-token',expiresAt:id==='exp'?1:null})));
const req={articleId:'article',caption:'Read https://example.com/post',confirm:true};
let calls=[];
const fake=async (url,opts)=>{calls.push({url,opts});assert.equal(opts.headers.Authorization,'Bearer private-token');assert.equal(opts.redirect,'error');assert(!url.includes('private-token'));if(url.includes('?fields=status_code'))return Response.json({status_code:'FINISHED'});return Response.json({id:'remote-'+calls.length});};
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('native preview redacts credentials and requires live article',()=>{
 assert(!JSON.stringify(pub.preview('article')).includes('private-token'));
 assert.throws(()=>pub.preview('draft'),/sudah tayang/);
});
test('native publish rejects no confirmation, readonly, expired and wrong caption',async()=>{
 for(const [p,re] of [[{accountId:'fb',confirm:false},/Konfirmasi/],[{accountId:'ro'},/izin/],[{accountId:'exp'},/kedaluwarsa/],[{accountId:'fb',caption:'wrong'},/URL artikel/],[{accountId:'ig'},/URL gambar/]])await assert.rejects(pub.publish({...req,...p},fake),re);
 assert.equal(calls.length,0);
});
test('Facebook Page and Threads use official endpoints, remember response ID and block duplicates',async()=>{
 const fb=await pub.publish({...req,accountId:'fb'},fake);
 assert.equal(fb.status,'published');assert.equal(calls[0].url,'https://graph.facebook.com/v24.0/fb/feed');assert.equal(calls[0].opts.body.get('link'),'https://example.com/post');
 const th=await pub.publish({...req,accountId:'th'},fake);
 assert.equal(th.status,'published');assert.equal(calls[1].url,'https://graph.threads.net/v1.0/th/threads');assert.equal(calls[2].opts.body.get('creation_id'),'remote-2');
 await assert.rejects(pub.publish({...req,accountId:'fb'},fake),/sudah pernah/);
 assert.equal(calls.length,3);
});
test('Instagram image requires HTTPS and two-stage publish; uncertain status blocks repeat',async()=>{
 await assert.rejects(pub.publish({...req,accountId:'ig',imageUrl:'http://example.com/img.jpg'},fake),/HTTPS/);
 const r=await pub.publish({...req,accountId:'ig',imageUrl:'https://example.com/img.jpg'},fake);
 assert.equal(r.remoteId,'remote-6');assert.equal(calls[3].opts.body.get('image_url'),'https://example.com/img.jpg');assert(calls[4].url.includes('status_code'));assert(calls[5].url.endsWith('/media_publish'));
 await assert.rejects(pub.publish({...req,accountId:'bad'},async()=>{throw Error('secret');}),/belum diketahui/);
 assert.equal(pub.status().history[0].status,'uncertain');
 await assert.rejects(pub.publish({...req,accountId:'bad'},fake),/sudah pernah/);
});
test('publish scopes are opt-in, Meta checks grant and Page task',async()=>{
 const fakeMeta=async(url)=>{if(url.endsWith('/me/permissions'))return Response.json({data:[{permission:'pages_manage_posts',status:'granted'},{permission:'instagram_content_publish',status:'declined'}]});
 if(url.includes('/me/accounts'))return Response.json({data:[{id:'page',name:'page',tasks:['CREATE_CONTENT'],access_token:'token',instagram_business_account:{id:'ig'}},{id:'readonly',tasks:['ANALYZE'],access_token:'token'}]});
 return Response.json({access_token:'token',expires_in:3600});};
 const flow=native.createFlow({validSession:()=>true,fetcher:fakeMeta});
 const read=flow.start('meta','s','https://example.test');assert(!read.authUrl.includes('pages_manage_posts'));
 const p=flow.start('meta','s','https://example.test',true),state=new URL(p.authUrl).searchParams.get('state');assert(p.authUrl.includes('pages_manage_posts'));
 const rows=await flow.complete('meta',{state,code:'x'},p.binding,'https://example.test');
 assert.equal(rows.find(x=>x.externalId==='page').access,'publish-enabled');
 assert.equal(rows.find(x=>x.externalId==='ig'&&x.provider==='meta'&&x.name.startsWith('Instagram')).access,'read-only');
 assert.equal(rows.find(x=>x.externalId==='readonly').access,'read-only');
});
