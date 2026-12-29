'use strict';
const crypto=require('node:crypto'),{google}=require('googleapis'),s=require('./studio'),{getCachedConfig}=require('../api/helpers/auth-client'),{fitsProperty}=require('./search-console');
const SCOPE='https://www.googleapis.com/auth/webmasters',CREDS='index-monitor-connections',BIND='index-monitor-bindings',JOBS='index-monitor-jobs',BUDGET='index-monitor-budget',MODERATION='index-monitor-moderation',DAY=86400000;
const stamp=(t=Date.now())=>new Date(t).toISOString(),uid=()=>crypto.randomUUID(),creds=()=>s.read(CREDS,[]),bindings=()=>s.read(BIND,[]),jobs=()=>s.read(JOBS,[]);
const note='Sitemap membantu discovery; URL Inspection membaca status indeks Google, bukan live test atau permintaan indeks. Google menentukan waktu dan kelayakan indexing.';
const opts={timeout:15000,retry:false},permissions=['siteOwner','siteFullUser'],pending=new Map(),exchanging=new Set();
function oauth(redirect){const c=getCachedConfig();if(!c.clientId||!c.clientSecret)s.fail('CLIENT_ID dan CLIENT_SECRET Google belum dikonfigurasi.',409);return new google.auth.OAuth2(c.clientId,c.clientSecret,redirect);}
function listConnections(){return creds().map(({tokens,...x})=>({...x,connected:!!tokens?.refresh_token}));}
function connection(id){const c=creds().find(x=>x.id===id);if(!c?.tokens?.refresh_token||!String(c.tokens.scope||'').split(/\s+/).includes(SCOPE))s.fail('Hubungkan akun Google Index Monitor dahulu.',409);return c;}
function startOAuth(input,redirect,makeClient=oauth){
 const label=s.text(input.label,100,'Nama koneksi',true),now=Date.now();
 for(const [k,x] of pending)if(x.expires<=now)pending.delete(k);
 if(pending.size>=20)s.fail('Terlalu banyak otorisasi tertunda.',429);
 const state='im-'+crypto.randomBytes(32).toString('hex'),verifier=crypto.randomBytes(48).toString('base64url');
 const authUrl=makeClient(redirect).generateAuthUrl({access_type:'offline',scope:[SCOPE],prompt:'consent select_account',state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
 pending.set(state,{label,redirect,verifier,expires:now+600000});return {authUrl,redirectUri:redirect};
}
function isPending(state){return typeof state==='string'&&pending.has(state);}
async function finishOAuth(state,code,redirect,makeClient=oauth){
 const x=pending.get(state);if(!x||x.expires<=Date.now())s.fail('State OAuth Index Monitor tidak valid.',400);
 pending.delete(state);if(x.redirect!==redirect||typeof code!=='string'||!code)s.fail('Callback Index Monitor tidak valid.',400);
 if(exchanging.has(state))s.fail('Otorisasi sedang diproses.',409);exchanging.add(state);
 try{let tokens;try{({tokens}=await makeClient(redirect).getToken({code,codeVerifier:x.verifier}));}catch{s.fail('Otorisasi Index Monitor gagal.',502);}
 if(!tokens?.refresh_token||!String(tokens.scope||'').split(/\s+/).includes(SCOPE))s.fail('Google tidak memberikan izin sitemap dan refresh token.',403);
 const c={id:uid(),label:x.label,createdAt:stamp(),tokens};s.write(CREDS,[...creds(),c]);return {id:c.id,connected:true};}finally{exchanging.delete(state);}
}
function disconnect(input){connection(input.connectionId);if(input.confirm!==true)s.fail('Konfirmasi diperlukan.');if(activeBindings.some(b=>b.connectionId===input.connectionId))s.fail('Pekerjaan sedang berjalan.',409);s.write(CREDS,creds().map(x=>x.id===input.connectionId?{...x,tokens:null}:x));return {disconnected:true};}
function client(connectionId){
 const c=connection(connectionId),auth=oauth();auth.setCredentials(c.tokens);
 auth.on('tokens',tokens=>{const current=creds().find(x=>x.id===c.id);if(current?.tokens?.refresh_token)s.write(CREDS,creds().map(x=>x.id===c.id?{...x,tokens:{...x.tokens,...tokens}}:x));});
 return google.searchconsole({version:'v1',auth});
}
function safeUrl(v){try{const u=new URL(s.text(v,2048,'URL',true));if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||u.hash||!u.hostname.includes('.'))return null;return u;}catch{return null;}}
function prefixFor(v){const u=safeUrl(v);if(!u||u.search)s.fail('URL prefix website tidak valid.');return u.origin+u.pathname.replace(/\/+$/,'')+'/';}
function within(v,prefix){const u=safeUrl(v);return !!u&&u.href.startsWith(prefix);}
function errorStatus(e){const n=e.response?.status??e.code;return [400,401,403,404,429].includes(n)?n:502;}
async function call(fn){try{return await fn();}catch(e){if(e.studioError)throw e;const status=errorStatus(e);s.fail('Search Console HTTP '+status+'. Periksa izin, kuota, atau konfigurasi.',status);}}
async function properties(input,factory=client){
 connection(input.connectionId);const r=await call(()=>factory(input.connectionId).sites.list({},opts));
 if(!Array.isArray(r.data?.siteEntry)&&r.data?.siteEntry!==undefined)s.fail('Daftar properti tidak valid.',502);
 return {properties:(r.data?.siteEntry||[]).filter(x=>permissions.includes(x.permissionLevel)&&typeof x.siteUrl==='string').map(x=>({siteUrl:x.siteUrl,permissionLevel:x.permissionLevel}))};
}
function getBinding(id){const b=bindings().find(x=>x.id===id);if(!b)s.fail('Pengaturan website tidak ditemukan.',404);return b;}
function publicBinding(b){const c=creds().find(x=>x.id===b.connectionId);return {...b,connected:!!c?.tokens?.refresh_token};}
function listBindings(){return {bindings:bindings().map(publicBinding),note};}
const activeBindings=[];
async function bind(input,factory=client,now=Date.now()){
 if(input.confirm!==true)s.fail('Konfirmasi izin pengelolaan sitemap diperlukan.');
 const c=connection(input.connectionId),prefix=prefixFor(input.prefix),siteUrl=s.text(input.siteUrl,2048,'Properti',true),u=safeUrl(input.sitemapUrl);
 if(!fitsProperty(siteUrl,prefix)||!u||!within(u.href,prefix))s.fail('Properti atau sitemap tidak berada dalam URL prefix yang dipilih.',409);
 const old=input.id?getBinding(input.id):null;if(old&&(old.prefix!==prefix||old.siteUrl!==siteUrl||old.sitemapUrl!==u.href))s.fail('Prefix, properti dan sitemap tidak boleh diganti. Otorisasi ulang dapat memakai koneksi Google baru yang terverifikasi.',409);
 if(activeBindings.some(x=>x.id===old?.id))s.fail('Website sedang diproses.',409);
 const list=await properties({connectionId:c.id},factory);if(!list.properties.some(x=>x.siteUrl===siteUrl))s.fail('Properti belum terverifikasi atau izin kurang.',403);connection(c.id);
 if(bindings().some(x=>x.id!==old?.id&&x.prefix===prefix))s.fail('Prefix sudah terdaftar.',409);
 if(old&&getBinding(old.id).updatedAt!==old.updatedAt)s.fail('Pengaturan berubah.',409);
 const b={...old,id:old?.id||uid(),connectionId:c.id,prefix,siteUrl,sitemapUrl:u.href,enabled:input.enabled!==false,...(old&&old.connectionId!==c.id?{lastSitemapCheck:null,sitemapState:null,sitemapDetails:null}:{}),createdAt:old?.createdAt||stamp(now),updatedAt:stamp(now)};
 s.write(BIND,[...bindings().filter(x=>x.id!==b.id),b]);return publicBinding(b);
}
function toggle(input){const b=getBinding(input.id);if(typeof input.enabled!=='boolean')s.fail('Status tidak valid.');if(activeBindings.some(x=>x.id===b.id))s.fail('Website sedang diproses.',409);if(input.enabled)connection(b.connectionId);const x={...b,enabled:input.enabled,updatedAt:stamp()};s.write(BIND,[...bindings().filter(y=>y.id!==x.id),x]);return publicBinding(x);}
function updateBinding(b,v){const x={...getBinding(b.id),...v};s.write(BIND,[...bindings().filter(y=>y.id!==x.id),x]);return x;}
function updateJob(r,v){const x={...r,...v};s.write(JOBS,[...jobs().filter(y=>y.id!==x.id),x]);return x;}
function eligiblePosts(){
 return [
  ...s.listArticles().filter(x=>x.status==='published'&&x.remoteStatus==='published'&&require('./blog-domain').current(x,x.remoteUrl)).map(x=>({platform:'blogger',articleId:x.id,title:x.title,url:x.remoteUrl})),
  ...s.read('wordpress-work',[]).filter(x=>x.status==='sent'&&x.remoteStatus==='publish').map(x=>({platform:'wordpress',articleId:x.id,title:x.title,url:x.url})),
  ...s.read('yield-work',[]).filter(x=>x.status==='sent'&&x.remoteStatus==='published'&&x.moderationStatus==='approved').map(x=>({platform:'yield',articleId:x.id,title:x.title,url:x.url})),
 ].filter(x=>safeUrl(x.url));
}
// Yield accepts a publication before moderation finishes. Recheck the same known
// remote ID only; never create or publish an article from the indexing worker.
async function refreshPendingYield(now=Date.now(),sync=require('./yield-studio').sync){
 const bs=bindings().sort((a,b)=>b.prefix.length-a.prefix.length),rows=s.read(MODERATION,[]);
 const candidate=s.read('yield-work',[]).filter(x=>x.status==='sent'&&x.remoteStatus==='published'&&x.moderationStatus==='pending'&&Number.isSafeInteger(x.remoteId)&&typeof x.connectionId==='string'&&Number.isSafeInteger(x.domainId)).find(x=>{
  const address=safeUrl(x.url||'https://'+x.domainName+'/')?.href,b=bs.find(y=>address&&within(address,y.prefix)),prior=rows.find(y=>y.id===x.id);
  return b?.enabled&&creds().some(c=>c.id===b.connectionId&&c.tokens?.refresh_token)&&(!prior||prior.attempts<24&&Date.parse(prior.nextAt)<=now);
 });
 if(!candidate)return false;
 const prior=rows.find(x=>x.id===candidate.id),record={id:candidate.id,attempts:(prior?.attempts||0)+1,nextAt:stamp(now+60*60000)};
 s.write(MODERATION,[...rows.filter(x=>x.id!==candidate.id),record].slice(-5000));
 try{await sync({connectionId:candidate.connectionId,domainId:candidate.domainId,id:candidate.id,remoteId:candidate.remoteId});}catch{}return true;
}
function discover(now=Date.now()){
 const rows=jobs(),keys=new Set(rows.map(x=>x.url)),bs=bindings().sort((a,b)=>b.prefix.length-a.prefix.length);
 let added=0;for(const post of eligiblePosts()){
  const url=safeUrl(post.url).href;if(keys.has(url))continue;const b=bs.find(x=>within(url,x.prefix));if(!b||!b.enabled||!creds().some(c=>c.id===b.connectionId&&c.tokens?.refresh_token)||rows.length>=10000)continue;
  rows.push({id:uid(),bindingId:b.id,...post,url,status:'waiting-sitemap',discoveredAt:stamp(now),nextAt:stamp(now),attempts:0});keys.add(url);added++;
 }
 if(added)s.write(JOBS,rows);return added;
}
function list(input={}){if(input.bindingId)getBinding(input.bindingId);const rows=jobs().filter(x=>(!input.bindingId||x.bindingId===input.bindingId)&&(!input.status||x.status===input.status));return {jobs:rows.slice().reverse().slice(0,200),total:rows.length,note};}
function publicSitemap(data){return {lastSubmitted:data?.lastSubmitted??null,lastDownloaded:data?.lastDownloaded??null,isPending:data?.isPending===true,errors:Number.isFinite(Number(data?.errors))?Number(data.errors):null,warnings:Number.isFinite(Number(data?.warnings))?Number(data.warnings):null};}
async function ensureSitemap(b,api,now){
 // Check known registration no more than daily. Submit only on explicit 404 (not on timeout, denial or pending).
 let d;try{d=(await api.sitemaps.get({siteUrl:b.siteUrl,feedpath:b.sitemapUrl},opts)).data;if(!d||typeof d!=='object')s.fail('Respons sitemap tidak valid.',502);}
 catch(e){if(errorStatus(e)!==404)throw e;
  await call(()=>api.sitemaps.submit({siteUrl:b.siteUrl,feedpath:b.sitemapUrl},opts));
  return updateBinding(b,{sitemapState:'submitted',lastSitemapCheck:stamp(now),sitemapDetails:null});
 }
 return updateBinding(b,{sitemapState:'registered',lastSitemapCheck:stamp(now),sitemapDetails:publicSitemap(d)});
}
function budget(siteUrl,now){
 const date=stamp(now).slice(0,10),rows=s.read(BUDGET,[]).filter(x=>x.date===date),item=rows.find(x=>x.siteUrl===siteUrl)||{siteUrl,date,count:0};
 if(item.count>=20)return false;item.count++;s.write(BUDGET,[...rows.filter(x=>x.siteUrl!==siteUrl),item]);return true;
}
function known(r,b){return within(r.url,b.prefix)&&eligiblePosts().some(x=>x.platform===r.platform&&x.articleId===r.articleId&&safeUrl(x.url)?.href===r.url);}
const delays=[3*DAY,7*DAY,14*DAY];
let timer=null,running=false;
async function tick({now=Date.now(),factory=client,yieldSync}={}){
 if(running)return;running=true;
 try{await refreshPendingYield(now,yieldSync);discover(now);const r=jobs().filter(x=>['waiting-sitemap','waiting-inspection','not-indexed','retry-later'].includes(x.status)&&Date.parse(x.nextAt)<=now).sort((a,b)=>a.nextAt.localeCompare(b.nextAt)).find(x=>bindings().some(b=>b.id===x.bindingId&&b.enabled&&creds().some(c=>c.id===b.connectionId&&c.tokens?.refresh_token)));
 if(!r)return;let b=getBinding(r.bindingId);if(!known(r,b)){updateJob(r,{status:'no-longer-published',nextAt:null});return;}
 activeBindings.push(b);
 try{
  const api=factory(b.connectionId);
  if(!b.lastSitemapCheck||now-Date.parse(b.lastSitemapCheck)>=DAY||!['registered','submitted'].includes(b.sitemapState))b=await ensureSitemap(b,api,now);
  if(r.status==='waiting-sitemap'){updateJob(r,{status:'waiting-inspection',nextAt:stamp(now+DAY),sitemapState:b.sitemapState,error:null});return;}
  if(!budget(b.siteUrl,now)){updateJob(r,{status:'retry-later',nextAt:stamp(now+DAY),error:'Batas lokal 20 inspeksi/properti/hari.'});return;}
  const d=(await call(()=>api.urlInspection.index.inspect({requestBody:{siteUrl:b.siteUrl,inspectionUrl:r.url,languageCode:'id'}},opts))).data?.inspectionResult?.indexStatusResult;
  if(!d||typeof d.verdict!=='string')s.fail('Status indeks tidak tersedia.',502);
  const result=Object.fromEntries(['verdict','coverageState','robotsTxtState','indexingState','pageFetchState','lastCrawlTime','googleCanonical','userCanonical'].map(k=>[k,typeof d[k]==='string'?d[k].slice(0,2048):null]));
  const attempts=r.attempts+1,resultStatus=d.verdict==='PASS'?'indexed':attempts>=4?'needs-review':'not-indexed';
  updateJob(r,{status:resultStatus,attempts,result,inspectedAt:stamp(now),nextAt:resultStatus==='not-indexed'?stamp(now+delays[attempts-1]):null,error:null});
 }catch(e){
  const code=e.studioError?e.status:errorStatus(e);
  // Back off for transient errors; permanent permission/config failures need human review.
  const failures=(r.failures||0)+1,review=[400,401,403,404].includes(code)||failures>=4;
  updateJob(r,{status:review?'needs-review':'retry-later',failures,nextAt:review?null:stamp(now+DAY),error:'Search Console HTTP '+code+'; cek izin, sitemap dan kuota.'});
 }finally{activeBindings.splice(activeBindings.findIndex(x=>x.id===b.id),1);}
 }finally{running=false;}
}
function resume(input,now=Date.now()){const r=jobs().find(x=>x.id===input.jobId&&x.bindingId===input.bindingId);if(!r||r.status!=='needs-review'||input.confirm!==true)s.fail('Pilih pekerjaan needs-review dan konfirmasi.',409);const b=getBinding(r.bindingId);if(activeBindings.some(x=>x.id===b.id)||!known(r,b))s.fail('Pekerjaan tidak tersedia.',409);return updateJob(r,{status:'waiting-sitemap',attempts:0,failures:0,nextAt:stamp(now),error:null});}
function start(){if(timer)return;const run=()=>tick().catch(()=>console.error('[Index Monitor] Worker gagal.'));timer=setInterval(run,60000);timer.unref();run();}
function stop(){if(timer)clearInterval(timer);timer=null;}
module.exports={SCOPE,note,listConnections,startOAuth,isPending,finishOAuth,disconnect,properties,bind,toggle,listBindings,discover,list,resume,refreshPendingYield,tick,start,stop};
