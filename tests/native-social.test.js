'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bp-native-'));process.env.HOME=process.env.USERPROFILE=tmp;
Object.assign(process.env,{SOCIAL_OAUTH_ORIGIN:'https://social.example.test',GOOGLE_SOCIAL_CLIENT_ID:'g-id',GOOGLE_SOCIAL_CLIENT_SECRET:'g-secret',META_CLIENT_ID:'m-id',META_CLIENT_SECRET:'m-secret',META_GRAPH_VERSION:'v24.0',THREADS_CLIENT_ID:'t-id',THREADS_CLIENT_SECRET:'t-secret'});
const native=require('../lib/dashboard/native-social'),s=require('../lib/dashboard/studio');
after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
let calls=[];
const fake=async(url,opts)=>{const u=new URL(url);calls.push({u,opts});assert.equal(opts.redirect,'error');
 if(u.hostname==='oauth2.googleapis.com')return Response.json({access_token:'g-access',refresh_token:'g-refresh',expires_in:3600});
 if(u.hostname==='www.googleapis.com')return Response.json({items:[{id:'yt1',snippet:{title:'Video channel'}},{id:'yt2',snippet:{title:'Second channel'}}]});
 if(u.hostname==='graph.facebook.com'&&u.pathname.endsWith('/oauth/access_token'))return Response.json({access_token:u.searchParams.has('fb_exchange_token')?'meta-long':'meta-short',expires_in:5000});
 if(u.hostname==='graph.facebook.com'&&u.pathname.endsWith('/me/accounts'))return Response.json({data:[{id:'page1',name:'Page One',access_token:'page-secret',instagram_business_account:{id:'ig1'}},{id:'page2',name:'Page Two',access_token:'page-secret2'}]});
 if(u.hostname==='graph.threads.net'&&u.pathname==='/oauth/access_token')return Response.json({access_token:'th-short'});
 if(u.hostname==='graph.threads.net'&&u.pathname==='/access_token')return Response.json({access_token:'th-long',expires_in:5000});
 if(u.hostname==='graph.threads.net'&&u.pathname==='/v1.0/me')return Response.json({id:'th1',username:'alice'});
 throw Error('Unexpected endpoint');
};
const base='https://social.example.test';let active=true,now=1;
const flow=native.createFlow({validSession:t=>active&&t==='session',fetcher:fake,now:()=>now});
function start(p){const r=flow.start(p,'session',base);return{...r,url:new URL(r.authUrl),state:new URL(r.authUrl).searchParams.get('state')};}
test('Google OAuth separates YouTube from Blogger, uses PKCE and checks state/browser/session',async()=>{
 const r=start('google');assert.equal(r.url.hostname,'accounts.google.com');assert.equal(r.url.searchParams.get('scope'),'https://www.googleapis.com/auth/youtube.readonly');assert.equal(r.url.searchParams.get('code_challenge_method'),'S256');assert(!r.authUrl.includes('g-secret'));
 await assert.rejects(flow.complete('google',{state:r.state,code:'code'},'bad',base),/tidak valid/);
 await assert.rejects(flow.complete('meta',{state:r.state,code:'code'},r.binding,base),/tidak valid/);
 const result=await flow.complete('google',{state:r.state,code:'code'},r.binding,base);
 assert.equal(result.filter(x=>x.platform==='youtube').length,2);assert(!JSON.stringify(result).includes('g-refresh'));assert(calls[0].opts.body.get('code_verifier'));
 await assert.rejects(flow.complete('google',{state:r.state,code:'code'},r.binding,base),/tidak valid/);
});
test('Meta OAuth discovers linked Instagram and Pages; Threads uses independent OAuth',async()=>{
 const m=start('meta');assert.equal(m.url.hostname,'www.facebook.com');assert(m.url.searchParams.get('scope').includes('instagram_basic'));await flow.complete('meta',{state:m.state,code:'code'},m.binding,base);
 const t=start('threads');assert.equal(t.url.hostname,'threads.net');await flow.complete('threads',{state:t.state,code:'code'},t.binding,base);
 const a=native.publicAccounts();assert.deepEqual(a.map(x=>x.platform).sort(),['facebook','facebook','instagram','threads','youtube','youtube']);assert(!JSON.stringify(a).includes('page-secret'));
 assert.equal(s.read('native-social-accounts',[]).find(x=>x.platform==='instagram').accessToken,'page-secret');
 const r=start('meta');await flow.complete('meta',{state:r.state,code:'code'},r.binding,base);assert.equal(native.publicAccounts().length,6);
 native.disconnect(a.find(x=>x.platform==='threads').id);assert.equal(native.publicAccounts().length,5);
});
test('OAuth refuses wrong origin, expired state and logged-out session',async()=>{
 assert.throws(()=>flow.start('google','session','https://other.test'),/origin/);
 const r=start('google');now+=600001;await assert.rejects(flow.complete('google',{state:r.state,code:'x'},r.binding,base),/kedaluwarsa/);
 const t=start('google');active=false;await assert.rejects(flow.complete('google',{state:t.state,code:'x'},t.binding,base),/tidak valid/);active=true;
 assert.throws(()=>native.config('meta',{META_CLIENT_ID:'x',META_CLIENT_SECRET:'y',META_GRAPH_VERSION:'v24.0',SOCIAL_OAUTH_ORIGIN:'http://localhost:1826'}),/HTTPS/);
});
