'use strict';
const crypto=require('node:crypto'),{google}=require('googleapis'),s=require('./studio'),cfg=require('../multiconfig');
const KEY='blogger-web-oauth',CALLBACK='/dashboard/oauth/blogger/callback',TTL=10*60*1000;
const random=()=>crypto.randomBytes(32).toString('base64url');
function validateOrigin(raw){
 let u;try{u=new URL(raw);}catch{s.fail('Origin dashboard tidak valid.');}
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))s.fail('Gunakan origin HTTPS atau localhost HTTP tanpa path.');
 return u.origin;
}
function settings(){return s.read(KEY,null);}
function status(){const c=settings();return{configured:!!c?.clientId&&!!c?.clientSecret,origin:c?.origin||'',redirectUri:c?c.origin+CALLBACK:'',clientId:c?.clientId||''};}
function configure(a){const origin=validateOrigin(a.origin),old=settings(),clientId=String(a.clientId||'').trim(),clientSecret=typeof a.clientSecret==='string'&&a.clientSecret.trim()?a.clientSecret.trim():old?.clientId===clientId?old.clientSecret:'';
 if(!/^[A-Za-z0-9_.-]{5,250}\.apps\.googleusercontent\.com$/.test(clientId)||!clientSecret||clientSecret.length>1024)s.fail('Client ID dan Client Secret OAuth Web diperlukan.');
 s.write(KEY,{origin,clientId,clientSecret});return status();
}
async function discover(c,code,verifier,nonce){
 const client=new google.auth.OAuth2(c.clientId,c.clientSecret,c.origin+CALLBACK);
 const {tokens}=await client.getToken({code,codeVerifier:verifier,redirect_uri:c.origin+CALLBACK});
 if(!tokens.id_token||!tokens.refresh_token)s.fail('Google belum memberikan akses offline. Ulangi persetujuan OAuth.',409);
 const ticket=await client.verifyIdToken({idToken:tokens.id_token,audience:c.clientId}),p=ticket.getPayload();
 if(!p?.sub||p.email_verified!==true||!p.email||p.nonce!==nonce)s.fail('Identitas Google tidak valid.',403);
 // Do not persist ID tokens.
 delete tokens.id_token;client.setCredentials(tokens);
 const result=await google.blogger({version:'v3',auth:client}).blogs.listByUser({userId:'self'},{timeout:15000,retry:false});
 return {sub:p.sub,email:p.email,tokens,blogs:result.data.items||[]};
}
function createFlow({validSession,discoverer=discover,now=Date.now,getConfig=settings}){
 const pending=new Map(),staged=new Map();
 function prune(){for(const [k,r] of pending)if(r.until<=now()||!validSession(r.session))pending.delete(k);for(const [k,r] of staged)if(r.until<=now()||!validSession(k))staged.delete(k);}
 function start(session,origin){
  prune();if(!validSession(session))s.fail('Sesi berakhir.',401);
  const c=getConfig();if(!c||c.origin!==origin)s.fail('Atur OAuth Web dan buka dashboard dari origin yang sama.',409);
  for(const [key,r] of pending)if(r.session===session)pending.delete(key);staged.delete(session);
  if(pending.size+staged.size>=100)s.fail('Terlalu banyak koneksi aktif.',429);
  const state=random(),binding=random(),verifier=random(),nonce=random();
  const client=new google.auth.OAuth2(c.clientId,c.clientSecret,c.origin+CALLBACK);
  const authUrl=client.generateAuthUrl({access_type:'offline',prompt:'select_account consent',scope:['openid','email','https://www.googleapis.com/auth/blogger','https://www.googleapis.com/auth/drive.file'],state,nonce,code_challenge_method:'S256',code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url')});
  pending.set(state,{session,c,binding,verifier,nonce,until:now()+TTL});
  return{authUrl,binding};
 }
 async function complete(query,binding,origin){
  prune();const r=typeof query.state==='string'&&pending.get(query.state);
  if(!r||r.c.origin!==origin||r.binding!==binding||!validSession(r.session))s.fail('Sesi OAuth tidak valid atau kedaluwarsa.',403);
  pending.delete(query.state);
  if(query.error||typeof query.code!=='string'||!query.code||query.code.length>4096)s.fail('Otorisasi tidak selesai.',400);
  const x=await discoverer(r.c,query.code,r.verifier,r.nonce);
  if(!validSession(r.session)||r.until<=now())s.fail('Sesi admin berakhir.',403);
  if(!x.sub||!x.email||!x.tokens?.refresh_token||!Array.isArray(x.blogs))s.fail('Data Google tidak lengkap.',502);
  const accountId='google-'+crypto.createHash('sha256').update(x.sub).digest('hex').slice(0,40);
  const blogs=[...new Map(x.blogs.filter(b=>typeof b.id==='string'&&b.id.length<=128).map(b=>[b.id,{blogId:b.id,name:String(b.name||b.id),url:String(b.url||'')}])).values()];
  const old=cfg.getAccountCredentials(accountId);if(old&&old.googleSub!==x.sub)s.fail('ID akun sudah digunakan.',409);
  const selected=new Set(old?.selectedBlogIds||[]);
  staged.set(r.session,{accountId,c:r.c,sub:x.sub,email:x.email,tokens:x.tokens,blogs,selected,until:now()+TTL});
 }
 function preview(session){prune();const r=staged.get(session);return r?{pending:true,accountId:r.accountId,email:r.email,blogs:r.blogs.map(b=>({...b,selected:r.selected.has(b.blogId)}))}:{pending:false};}
 function save(session,ids){
  prune();const r=staged.get(session);if(!r)s.fail('Tidak ada daftar blog. Hubungkan Google lagi.',409);
  const known=new Set(r.blogs.map(b=>b.blogId));
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'||!known.has(id)))s.fail('Pilih minimal satu blog dari akun ini.');
  const old=cfg.getAccountCredentials(r.accountId);if(old&&old.googleSub!==r.sub)s.fail('ID akun sudah digunakan.',409);
  // Add-only on reconnection: never silently remove a destination used by active schedules.
  const selected=[...new Set([...(old?.selectedBlogIds||[]),...ids])];
  const blogs=r.blogs.filter(b=>selected.includes(b.blogId));
  cfg.saveAccountCredentials(r.accountId,{tokens:r.tokens,googleSub:r.sub,email:r.email,selectedBlogIds:selected,oauthClient:{clientId:r.c.clientId,clientSecret:r.c.clientSecret,redirectUri:r.c.origin+CALLBACK}});
  cfg.saveAccountBlogs(r.accountId,blogs);
  staged.delete(session);return{accountId:r.accountId,email:r.email,blogs};
 }
 function cancel(session){staged.delete(session);for(const [k,r] of pending)if(r.session===session)pending.delete(k);return{cancelled:true};}
 return{start,complete,preview,save,cancel};
}
module.exports={status,configure,createFlow,validateOrigin,CALLBACK};
