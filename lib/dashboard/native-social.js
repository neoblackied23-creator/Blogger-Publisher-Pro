'use strict';
const crypto=require('node:crypto'),s=require('./studio'),{loadConfig}=require('../config');
const providers=['google','meta','threads'], TTL=10*60*1000;
const scopes={google:['https://www.googleapis.com/auth/youtube.readonly'],meta:['pages_show_list','pages_read_engagement','instagram_basic'],threads:['threads_basic']};
const publishScopes={meta:['pages_manage_posts','instagram_content_publish'],threads:['threads_content_publish']};
const random=()=>crypto.randomBytes(32).toString('hex');
function origin(env=process.env){
 let u;try{u=new URL(env.SOCIAL_OAUTH_ORIGIN||'http://localhost:1826');}catch{s.fail('SOCIAL_OAUTH_ORIGIN tidak valid.',503);}
 if(u.pathname!=='/'||u.hash||u.search||u.username||u.password||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))s.fail('Isi SOCIAL_OAUTH_ORIGIN dengan origin HTTPS atau HTTP localhost.',503);
 return u.origin;
}
function config(provider,env=process.env){
 if(!providers.includes(provider))s.fail('Provider tidak dikenal.',404);
 const base=origin(env), legacy=provider==='google'&&env===process.env?loadConfig():{};
 const prefix={google:'GOOGLE_SOCIAL',meta:'META',threads:'THREADS'}[provider];
 const explicit=env[prefix+'_CLIENT_ID']||env[prefix+'_CLIENT_SECRET'];
 const id=explicit?env[prefix+'_CLIENT_ID']:legacy.clientId,secret=explicit?env[prefix+'_CLIENT_SECRET']:legacy.clientSecret;
 const version=env.META_GRAPH_VERSION||'';
 if(!id||!secret||provider==='meta'&&!/^v\d{1,2}\.\d+$/.test(version))s.fail('Lengkapi kredensial OAuth '+prefix+' pada .env workspace.',503);
 if(provider!=='google'&&!base.startsWith('https://'))s.fail('Meta dan Threads memerlukan origin HTTPS terdaftar.',503);
 return{provider,base,id,secret,version,redirect:base+'/dashboard/oauth/'+provider+'/callback'};
}
const accountFile='native-social-accounts';
function publicAccounts(){return s.read(accountFile,[]).map(({id,provider,platform,name,externalId,connectedAt,expiresAt,publishEnabled})=>({id,provider,platform,name,externalId,connectedAt,expiresAt,expired:!!expiresAt&&expiresAt<=Date.now(),access:publishEnabled===true?'publish-enabled':'read-only'}));}
function status(){
 const base=origin();
 return{origin:base,providers:providers.map(provider=>{let configured=true;try{config(provider);}catch{configured=false;}return{provider,configured,redirectUri:base+'/dashboard/oauth/'+provider+'/callback'};}),accounts:publicAccounts()};
}
function disconnect(id){const rows=s.read(accountFile,[]);if(!rows.some(a=>a.id===id))s.fail('Koneksi akun tidak ditemukan.',404);s.write(accountFile,rows.filter(a=>a.id!==id));return{removed:true};}
function makeURL(url,params){const u=new URL(url);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);return u.href;}
function authorization(c,state,verifier){
 const p={client_id:c.id,redirect_uri:c.redirect,response_type:'code',state,scope:[...scopes[c.provider],...(c.publish?publishScopes[c.provider]||[]:[])].join(c.provider==='google'?' ':',')};
 if(c.provider==='google')return makeURL('https://accounts.google.com/o/oauth2/v2/auth',{...p,access_type:'offline',prompt:'consent select_account',code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
 if(c.provider==='meta')return makeURL('https://www.facebook.com/'+c.version+'/dialog/oauth',p);
 return makeURL('https://threads.net/oauth/authorize',p);
}
async function json(url,opts={},fetcher=fetch){
 let r;try{r=await fetcher(url,{...opts,redirect:'error',signal:AbortSignal.timeout(15000)});}catch{s.fail('Koneksi OAuth gagal.',502);}
 if(!r.ok)s.fail('Provider OAuth menolak permintaan (HTTP '+r.status+').',502);
 try{const value=await r.json();if(value.error)throw Error();return value;}catch{s.fail('Respons provider OAuth tidak valid.',502);}
}
function bearer(token){return{headers:{Authorization:'Bearer '+token}};}
function form(values){return{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)};}
function checkToken(t){if(typeof t.access_token!=='string'||!t.access_token)s.fail('Token provider tidak tersedia.',502);return t.access_token;}
function expiry(t){return Number(t.expires_in)>0?Date.now()+Number(t.expires_in)*1000:null;}
async function discover(c,code,verifier,fetcher=fetch){
 const common={client_id:c.id,client_secret:c.secret,redirect_uri:c.redirect,code};
 const rows=[];
 if(c.provider==='google'){
  const t=await json('https://oauth2.googleapis.com/token',form({...common,grant_type:'authorization_code',code_verifier:verifier}),fetcher),access=checkToken(t);
  if(!t.refresh_token)s.fail('Google tidak memberikan refresh token. Ulangi consent.',409);
  let page='',count=0;
  do{const res=await json(makeURL('https://www.googleapis.com/youtube/v3/channels',{part:'snippet',mine:'true',maxResults:'50',...(page?{pageToken:page}:{})}),bearer(access),fetcher);
   for(const a of res.items||[])if(a.id)rows.push({platform:'youtube',externalId:String(a.id),name:String(a.snippet?.title||a.id),accessToken:access,refreshToken:t.refresh_token,expiresAt:expiry(t)});
   page=res.nextPageToken||'';if(++count>=20&&page)s.fail('Daftar channel terlalu besar.',502);
  }while(page);
 }else if(c.provider==='meta'){
  const base='https://graph.facebook.com/'+c.version;
  const short=await json(makeURL(base+'/oauth/access_token',common),{},fetcher);
  const t=await json(makeURL(base+'/oauth/access_token',{grant_type:'fb_exchange_token',client_id:c.id,client_secret:c.secret,fb_exchange_token:checkToken(short)}),{},fetcher);
  const access=checkToken(t);let after='',count=0;
  const granted=c.publish?new Set((await json(base+'/me/permissions',bearer(access),fetcher)).data?.filter(x=>x.status==='granted').map(x=>x.permission)||[]):new Set();
  do{const r=await json(makeURL(base+'/me/accounts',{fields:'id,name,access_token,tasks,instagram_business_account',limit:'100',...(after?{after}:{})}),bearer(access),fetcher);
   for(const a of r.data||[]){if(!a.id||!a.access_token)continue;const common={accessToken:a.access_token,expiresAt:expiry(t),pageId:String(a.id)};
    const canCreate=Array.isArray(a.tasks)&&a.tasks.includes('CREATE_CONTENT');
    rows.push({...common,publishEnabled:canCreate&&granted.has('pages_manage_posts'),platform:'facebook',externalId:String(a.id),name:String(a.name||a.id)});
    if(a.instagram_business_account?.id){const ig=a.instagram_business_account.id;rows.push({...common,publishEnabled:canCreate&&granted.has('instagram_content_publish'),platform:'instagram',externalId:String(ig),name:'Instagram · '+String(a.name||ig)});}
   }
   after=r.paging?.next?r.paging?.cursors?.after||'':'';if(++count>=20&&after)s.fail('Daftar halaman terlalu besar.',502);
  }while(after);
 }else{
  const short=await json('https://graph.threads.net/oauth/access_token',form({...common,grant_type:'authorization_code'}),fetcher);
  const t=await json(makeURL('https://graph.threads.net/access_token',{grant_type:'th_exchange_token',client_secret:c.secret,access_token:checkToken(short)}),{},fetcher);
  const access=checkToken(t),a=await json(makeURL('https://graph.threads.net/v1.0/me',{fields:'id,username'}),bearer(access),fetcher);
  if(a.id)rows.push({platform:'threads',publishEnabled:c.publish===true,externalId:String(a.id),name:String(a.username||a.id),accessToken:access,expiresAt:expiry(t)});
 }
 if(!rows.length)s.fail('Tidak ditemukan channel yang dapat diakses untuk akun ini.',409);
 return rows;
}
function save(provider,rows){
 const all=s.read(accountFile,[]),connectedAt=new Date().toISOString();
 for(const a of rows){
  const i=all.findIndex(x=>x.platform===a.platform&&x.externalId===a.externalId);
  const row={...a,provider,id:i>=0?all[i].id:crypto.randomUUID(),connectedAt};
  if(i<0)all.push(row);else all[i]=row;
 }
 s.write(accountFile,all);return publicAccounts();
}
function createFlow({validSession,fetcher=fetch,now=Date.now}){
 const pending=new Map();
 function prune(){for(const [id,r] of pending)if(r.until<=now())pending.delete(id);}
 function start(provider,session,requestOrigin,publish=false){
  if(!validSession(session))s.fail('Sesi berakhir.',401);
  const c={...config(provider),publish:publish===true&&provider!=='google'};if(c.base!==requestOrigin)s.fail('Buka dashboard dari origin yang sama dengan SOCIAL_OAUTH_ORIGIN.',409);
  prune();for(const [id,r] of pending)if(r.session===session&&r.c.provider===provider)pending.delete(id);
  if(pending.size>=100)s.fail('Terlalu banyak koneksi aktif.',429);
  const state=random(),binding=random(),verifier=random();
  pending.set(state,{c,binding,verifier,session,until:now()+TTL});
  return{authUrl:authorization(c,state,verifier),binding};
 }
 async function complete(provider,query,binding,requestOrigin){
  prune();const state=query.state,r=typeof state==='string'?pending.get(state):null;
  if(!r||r.c.provider!==provider||r.c.base!==requestOrigin||typeof binding!=='string'||binding!==r.binding||!validSession(r.session))s.fail('Sesi OAuth tidak valid atau kedaluwarsa.',403);
  pending.delete(state);
  if(query.error||typeof query.code!=='string'||!query.code||query.code.length>4096)s.fail('Otorisasi dibatalkan atau tidak valid.',400);
  const rows=await discover(r.c,query.code,r.verifier,fetcher);
  if(!validSession(r.session))s.fail('Sesi admin telah berakhir.',403);
  return save(provider,rows);
 }
 return{start,complete};
}
module.exports={status,disconnect,config,createFlow,discover,publicAccounts};
