'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{google}=require('googleapis');
const s=require('./studio'),cfg=require('../multiconfig'),{getCachedConfig}=require('../api/helpers/auth-client');
const SCOPE='https://www.googleapis.com/auth/webmasters.readonly',DAY=86400000,periods=[7,28,90];
const BIND='search-console-bindings',REPORT='search-console-reports',INSPECT='search-console-inspections';
const NOTE='Data resmi Search Console, pencarian web, berdasarkan halaman kanonis dan tanggal Pacific Time. Data final dapat terlambat; baris teratas bukan seluruh kueri. Tidak ada permintaan indexing atau live test.';
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
function tokenFile(id){return path.join(cfg.getAccountDir(id),'search-console.json');}
function credential(id){try{return JSON.parse(fs.readFileSync(tokenFile(id),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function writeCredential(id,c){
 const p=tokenFile(id),tmp=p+'.'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(c),{mode:0o600});fs.renameSync(tmp,p);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function connected(c,id){const current=cfg.getAccountCredentials(id);return !!(current?.tokens?.refresh_token&&c?.bloggerFingerprint===fingerprint(current)&&c.connectionId&&c.tokens?.refresh_token&&String(c.tokens.scope||'').split(/\s+/).includes(SCOPE));}
function url(v){try{if(typeof v!=='string'||v.length>2048)return null;const u=new URL(v);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||u.hash)return null;return u;}catch{return null;}}
function blogPrefix(input){
 s.target(input.accountId,input.blogId);
 const b=cfg.getAccountBlogs(input.accountId).find(x=>String(x.blogId)===input.blogId),u=url(b?.url);
 if(!u||u.search)s.fail('URL blog belum valid. Muat ulang daftar blog dahulu.',409);
 return u.origin+u.pathname.replace(/\/+$/,'')+'/';
}
function fitsProperty(site,prefix){
 const b=url(prefix);if(!b||typeof site!=='string')return false;
 if(site.startsWith('sc-domain:')){const name=site.slice(10).toLowerCase();return /^[a-z0-9.-]+$/.test(name)&&!!name&&(b.hostname===name||b.hostname.endsWith('.'+name));}
 const u=url(site);return !!u&&!u.search&&site.endsWith('/')&&prefix.startsWith(u.href);
}
function within(value,prefix){const u=url(value);return !!u&&u.href.startsWith(prefix);}
const permissionLevels=['siteOwner','siteFullUser','siteRestrictedUser'];
function status(input){
 const prefix=blogPrefix(input),c=credential(input.accountId),b=s.read(BIND,[]).find(x=>same(x,input)&&x.connectionId===c?.connectionId&&x.prefix===prefix);
 return {accountId:input.accountId,blogId:input.blogId,blogPrefix:prefix,connected:connected(c,input.accountId),property:connected(c,input.accountId)&&b?b.siteUrl:null,alerts:connected(c,input.accountId)&&b?b.alerts:null,note:NOTE};
}
const pending=new Map(),exchanging=new Map();
const fingerprint=c=>crypto.createHash('sha256').update(c.tokens.refresh_token).digest('hex');
function oauthClient(redirect){const c=getCachedConfig();if(!c.clientId||!c.clientSecret)s.fail('CLIENT_ID dan CLIENT_SECRET Google belum dikonfigurasi.',409);return new google.auth.OAuth2(c.clientId,c.clientSecret,redirect);}
function startOAuth(input,redirect,makeClient=oauthClient){
 const c=s.target(input.accountId,input.blogId),now=Date.now();
 for(const [k,v] of pending)if(v.expires<=now)pending.delete(k);
 if(exchanging.has(input.accountId))s.fail('Otorisasi Search Console akun sedang diproses.',409);
 for(const [k,v] of pending)if(v.accountId===input.accountId)pending.delete(k);
 if(pending.size>=100)s.fail('Terlalu banyak otorisasi tertunda.',429);
 const state=crypto.randomBytes(32).toString('hex'),verifier=crypto.randomBytes(48).toString('base64url'),client=makeClient(redirect);
 const authUrl=client.generateAuthUrl({access_type:'offline',scope:[SCOPE],prompt:'consent select_account',state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
 pending.set(state,{accountId:input.accountId,blogId:input.blogId,redirect,verifier,fingerprint:fingerprint(c),expires:now+600000});
 return {authUrl,redirectUri:redirect};
}
function isPending(state){return typeof state==='string'&&pending.has(state);}
async function finishOAuth(state,code,redirect,makeClient=oauthClient){
 const e=typeof state==='string'?pending.get(state):null;
 if(!e||e.expires<=Date.now())s.fail('State OAuth Search Console tidak valid atau kedaluwarsa.',400);
 pending.delete(state);
 if(e.redirect!==redirect||typeof code!=='string'||!code)s.fail('Callback Search Console tidak valid.',400);
 const ensure=()=>{if(fingerprint(s.target(e.accountId,e.blogId))!==e.fingerprint)s.fail('Akun Blogger berubah selama otorisasi.',409);};
 ensure();
 if(exchanging.has(e.accountId))s.fail('Otorisasi Search Console akun sedang diproses.',409);
 exchanging.set(e.accountId,e);
 try{
  let tokens;try{({tokens}=await makeClient(redirect).getToken({code,codeVerifier:e.verifier}));}catch{s.fail('Otorisasi Google Search Console gagal. Mulai ulang dari dashboard lokal.',502);}
  ensure();if(e.cancelled)s.fail('Otorisasi Search Console dibatalkan.',409);
  if(!tokens?.refresh_token||!String(tokens.scope||'').split(/\s+/).includes(SCOPE))s.fail('Google tidak memberikan izin baca atau refresh token Search Console. Ulangi consent.',409);
  writeCredential(e.accountId,{connectionId:crypto.randomUUID(),bloggerFingerprint:e.fingerprint,tokens});return {connected:true};
 }finally{exchanging.delete(e.accountId);}
}
function disconnect(input){
 blogPrefix(input);
 for(const [k,v] of pending)if(v.accountId===input.accountId)pending.delete(k);
 const inFlight=exchanging.get(input.accountId);if(inFlight)inFlight.cancelled=true;
 const c=credential(input.accountId);if(c)fs.unlinkSync(tokenFile(input.accountId));
 // Local disconnect affects all blogs in this Blogger account; Google grant can be revoked separately.
 for(const store of [BIND,REPORT,INSPECT])s.write(store,s.read(store,[]).filter(x=>x.accountId!==input.accountId));
 return {connected:false};
}
function client(input){
 const c=credential(input.accountId);if(!connected(c,input.accountId))s.fail('Hubungkan Search Console melalui dashboard lokal dahulu.',409);
 const auth=oauthClient();auth.setCredentials(c.tokens);
 auth.on('tokens',tokens=>{const current=credential(input.accountId);if(current?.connectionId===c.connectionId)writeCredential(input.accountId,{...current,tokens:{...current.tokens,...tokens}});});
 return google.searchconsole({version:'v1',auth});
}
function context(input,needBinding=false){
 const st=status(input),c=credential(input.accountId);if(!st.connected)s.fail('Hubungkan Search Console melalui dashboard lokal dahulu.',409);
 if(needBinding&&!st.property)s.fail('Pilih properti Search Console yang cocok dengan URL blog.',409);
 return {accountId:input.accountId,blogId:input.blogId,prefix:st.blogPrefix,connectionId:c.connectionId,siteUrl:st.property,alerts:st.alerts};
}
function verifyContext(ctx,needBinding=true){const current=context(ctx,needBinding);if(current.connectionId!==ctx.connectionId||current.prefix!==ctx.prefix||(needBinding&&current.siteUrl!==ctx.siteUrl))s.fail('Koneksi atau properti berubah. Ulangi permintaan.',409);}
async function request(fn){
 try{const data=(await fn()).data;if(!data||typeof data!=='object'||Array.isArray(data))s.fail('Respons Search Console tidak valid. Data lama tidak diganti.',502);return data;}catch(e){
  if(e.studioError)throw e;
  const code=e.response?.status??e.code;
  if(code===401||code===403)s.fail('Google menolak akses Search Console. Periksa izin, API aktif, dan otorisasi ulang jika perlu.',403);
  if(code===429)s.fail('Batas kuota Search Console tercapai. Coba kembali nanti.',429);
  s.fail('Permintaan Search Console gagal. Data lama tidak diganti.',502);
 }
}
const opts={timeout:15000,retry:false};
async function matching(ctx,api){
 const data=await request(()=>api.sites.list({},opts));
 return (data?.siteEntry||[]).filter(x=>permissionLevels.includes(x.permissionLevel)&&fitsProperty(x.siteUrl,ctx.prefix)).map(({siteUrl,permissionLevel})=>({siteUrl,permissionLevel}));
}
async function properties(input,factory=client){const ctx=context(input),items=await matching(ctx,factory(input));verifyContext(ctx,false);return {properties:items,blogPrefix:ctx.prefix};}
function alertSettings(v){
 const a=v??{},minImpressions=a.minImpressions??100,lowCtrPercent=a.lowCtrPercent??0;
 if(typeof a!=='object'||Array.isArray(a)||!Number.isInteger(minImpressions)||minImpressions<1||minImpressions>10000000||typeof lowCtrPercent!=='number'||!Number.isFinite(lowCtrPercent)||lowCtrPercent<0||lowCtrPercent>100)s.fail('Preferensi notifikasi CTR tidak valid.');
 return {minImpressions,lowCtrPercent};
}
async function bind(input,factory=client){
 const ctx=context(input),siteUrl=s.text(input.siteUrl,2048,'Properti',true),alerts=alertSettings(input.alerts);
 if(!fitsProperty(siteUrl,ctx.prefix))s.fail('Properti tidak cocok dengan URL blog.',409);
 const list=await matching(ctx,factory(input));if(!list.some(x=>x.siteUrl===siteUrl))s.fail('Properti tidak ditemukan pada akun Search Console atau izin tidak cukup.',403);
 verifyContext(ctx,false);
 const b={accountId:ctx.accountId,blogId:ctx.blogId,prefix:ctx.prefix,connectionId:ctx.connectionId,siteUrl,alerts};
 s.write(BIND,[...s.read(BIND,[]).filter(x=>!same(x,ctx)),b]);return status(input);
}
function scopedRow(x,ctx){return same(x,ctx)&&x.connectionId===ctx.connectionId&&x.prefix===ctx.prefix&&x.siteUrl===ctx.siteUrl;}
function daysFor(input){const d=input.days??28;if(!periods.includes(d))s.fail('Periode Search Console harus 7, 28 atau 90 hari.');return d;}
function range(days,now){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 const today=parts.year+'-'+parts.month+'-'+parts.day;
 const end=Date.parse(today+'T00:00:00Z')-3*DAY;
 return {startDate:new Date(end-(days-1)*DAY).toISOString().slice(0,10),endDate:new Date(end).toISOString().slice(0,10)};
}
function metrics(r){const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;return {clicks:number(r?.clicks),impressions:number(r?.impressions),ctr:number(r?.ctr),position:number(r?.position)};}
function rows(data){return (data?.rows||[]).slice(0,100).map(r=>({key:typeof r.keys?.[0]==='string'?r.keys[0].slice(0,2048):'',...metrics(r)}));}
function reportAlerts(r,settings){
 const alerts=[];if(r?.totals?.ctr!=null&&r?.totals?.impressions>=settings.minImpressions&&settings.lowCtrPercent>0&&r.totals.ctr*100<settings.lowCtrPercent)alerts.push({code:'low-ctr',message:'CTR blog di bawah ambang yang Anda tentukan.'});return alerts;
}
function cachedReport(input){
 const ctx=context(input,true),days=daysFor(input),r=s.read(REPORT,[]).find(x=>scopedRow(x,ctx)&&x.days===days);
 return {report:r?publicReport(r,ctx):null,note:NOTE};
}
function publicReport(r,ctx){const {connectionId,...data}=r;return {...data,alerts:reportAlerts(data,ctx.alerts||alertSettings()),note:NOTE};}
const running=new Set();
async function refresh(input,factory=client,now=Date.now()){
 const ctx=context(input,true),days=daysFor(input),key=JSON.stringify([ctx.accountId,ctx.blogId,'report']);
 if(running.has(key))s.fail('Laporan blog sedang diproses.',409);
 running.add(key);
 try{
  const api=factory(input),dates=range(days,now),expression='^'+ctx.prefix.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const query=async(dimensions,limit)=>request(()=>api.searchanalytics.query({siteUrl:ctx.siteUrl,requestBody:{...dates,type:'web',dataState:'final',aggregationType:'byPage',dimensions,rowLimit:limit,dimensionFilterGroups:[{groupType:'and',filters:[{dimension:'page',operator:'includingRegex',expression}]}]}},opts));
  const total=await query([],1),queries=await query(['query'],100),pages=await query(['page'],100),daily=await query(['date'],90);
  verifyContext(ctx);
  const r={accountId:ctx.accountId,blogId:ctx.blogId,prefix:ctx.prefix,connectionId:ctx.connectionId,siteUrl:ctx.siteUrl,days,...dates,fetchedAt:new Date(now).toISOString(),totals:metrics(total?.rows?.[0]),queries:rows(queries),pages:rows(pages).filter(x=>within(x.key,ctx.prefix)),daily:rows(daily)};
  s.write(REPORT,[r,...s.read(REPORT,[]).filter(x=>!(scopedRow(x,ctx)&&x.days===days))].slice(0,100));
  return publicReport(r,context(input,true));
 }finally{running.delete(key);}
}
function inspectTargets(input){
 const ctx=context(input,true);
 const articles=s.listArticles().filter(a=>same(a,ctx)&&a.remoteStatus==='published'&&a.status!=='uncertain'&&within(a.remoteUrl,ctx.prefix));
 const records=s.read(INSPECT,[]).filter(x=>scopedRow(x,ctx));
 return {articles:articles.map(a=>{const r=records.find(x=>x.articleId===a.id&&x.url===a.remoteUrl);return {id:a.id,title:a.title,url:a.remoteUrl,lastInspection:r?publicInspection(r):null};}),note:NOTE};
}
function publicInspection(r){const {connectionId,...data}=r;return data;}
async function inspect(input,factory=client,now=Date.now()){
 const ctx=context(input,true),a=s.getArticle(input.id);
 if(!same(a,ctx)||a.remoteStatus!=='published'||a.status==='uncertain'||!within(a.remoteUrl,ctx.prefix))s.fail('Pilih artikel publikasi yang dikenal dan sesuai URL blog.',409);
 const key=JSON.stringify([ctx.accountId,ctx.blogId,a.id]);if(running.has(key))s.fail('Inspeksi artikel sedang berjalan.',409);running.add(key);
 try{
  const api=factory(input),data=await request(()=>api.urlInspection.index.inspect({requestBody:{inspectionUrl:a.remoteUrl,siteUrl:ctx.siteUrl,languageCode:'id'}},opts));
  verifyContext(ctx);const latest=s.getArticle(a.id);if(!same(latest,ctx)||latest.remoteUrl!==a.remoteUrl||latest.remoteStatus!=='published'||latest.status==='uncertain')s.fail('Artikel berubah selama inspeksi.',409);
  const d=data?.inspectionResult?.indexStatusResult;if(!d)s.fail('Google tidak mengembalikan status indeks. Data lama tidak diganti.',502);
  const fields=['verdict','coverageState','robotsTxtState','indexingState','lastCrawlTime','pageFetchState','googleCanonical','userCanonical','crawledAs'];
  const result=Object.fromEntries(fields.map(k=>[k,typeof d[k]==='string'?d[k].slice(0,2048):null]));
  const r={accountId:ctx.accountId,blogId:ctx.blogId,prefix:ctx.prefix,connectionId:ctx.connectionId,siteUrl:ctx.siteUrl,articleId:a.id,url:a.remoteUrl,fetchedAt:new Date(now).toISOString(),...result,attention:result.verdict==='FAIL'||result.verdict==='NEUTRAL',note:'Status versi indeks Google, bukan live test atau permintaan indexing.'};
  s.write(INSPECT,[r,...s.read(INSPECT,[]).filter(x=>!(scopedRow(x,ctx)&&x.articleId===a.id))].slice(0,1000));return publicInspection(r);
 }finally{running.delete(key);}
}
module.exports={SCOPE,periods,status,startOAuth,isPending,finishOAuth,disconnect,properties,bind,cachedReport,refresh,inspectTargets,inspect,fitsProperty,range};
