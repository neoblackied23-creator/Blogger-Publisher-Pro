'use strict';
const s=require('./studio'),cfg=require('../multiconfig');
const STORE='blog-domains',INTERVAL=6*3600000,active=new Set();
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const key=t=>JSON.stringify([t.accountId,t.blogId]);
const stamp=n=>new Date(n).toISOString();
const rows=()=>s.read(STORE,[]);
const get=t=>rows().find(x=>same(x,t));
function url(v){if(typeof v!=='string'||v.length>2048)return null;try{const u=new URL(v);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||u.search||u.hash)return null;return u.href.replace(/\/+$/,'')+'/';}catch{return null;}}
function cached(t){return cfg.getAccountBlogs(t.accountId).find(b=>String(b.blogId)===t.blogId);}
function save(t,fields){let result;s.mutate(STORE,[],all=>{result={...(all.find(x=>same(x,t))||{accountId:t.accountId,blogId:t.blogId,history:[]}),...fields};return [...all.filter(x=>!same(x,t)),result];});return result;}
function matches(r,value){if(!r?.history?.length)return true;try{const a=new URL(value),b=new URL(r.currentUrl);return a.origin===b.origin&&!a.username&&!a.password&&a.pathname.startsWith(b.pathname);}catch{return false;}}
function current(t,value){return matches(get(t),value);}
function snapshotMatcher(t){const r=get(t);return value=>matches(r,value);}
function assertArticle(a){if(!current(a,a.remoteUrl))s.fail('Domain blog berubah. Sinkronkan permalink Blogger sebelum membagikan artikel.',409);}
function status(t){
 s.target(t.accountId,t.blogId);const r=get(t),blog=cached(t),articles=s.listArticles().filter(a=>same(a,t)),ids=new Set(articles.map(a=>a.id));
 let property=null;try{property=require('./search-console').status(t).property;}catch(e){if(!e.studioError)throw e;}
 return {...(r||{accountId:t.accountId,blogId:t.blogId,currentUrl:url(blog?.url),history:[],pending:false}),cachedUrl:url(blog?.url),staleArticles:articles.filter(a=>a.remoteStatus==='published'&&!matches(r,a.remoteUrl)).length,scheduledSocialReview:s.read('social-calendar',[]).filter(x=>x.status==='scheduled'&&ids.has(x.articleId)&&!matches(r,x.url)).length,manualSocialReview:s.read('facebook-personal-tasks',[]).filter(x=>same(x,t)&&x.status==='pending'&&!matches(r,x.url)).length,searchConsoleProperty:property,searchConsoleNeedsReview:!!r?.history?.length&&!property,readOnlyRemote:true,redirectVerified:false,searchConsoleNote:'Periksa properti/sitemap Search Console untuk domain baru; kepemilikan dan pengalihan tidak diverifikasi otomatis.'};
}
function observe(t,oldUrl,newUrl,now=Date.now()){
 const previous=get(t),before=previous?.currentUrl||url(oldUrl),after=url(newUrl);
 if(!after)s.fail('URL blog dari Blogger tidak valid.',409);
 const changed=!!before&&before!==after;
 return save(t,{currentUrl:after,lastCheckedAt:stamp(now),nextCheckAt:stamp(now+INTERVAL),lastError:null,...(changed?{history:[...(previous?.history||[]),{from:before,to:after,detectedAt:stamp(now)}].slice(-20),pending:true,cursor:null,nextSyncAt:stamp(now),lastSync:null}:{})});
}
function observeAccountRefresh(accountId,previous,fresh,now=Date.now()){
 for(const b of fresh){const t={accountId,blogId:String(b.blogId)},old=previous.find(x=>String(x.blogId)===t.blogId);
 if(old&&url(b.url))observe(t,old.url,b.url,now);}
}
async function check(t,clientFactory=s.blogger,now=Date.now()){
 s.target(t.accountId,t.blogId);if(require('./migration').locked())s.fail('Mode migrasi aktif.',409);
 const k=key(t);if(active.has(k))s.fail('Pemeriksaan domain sedang berjalan.',409);active.add(k);
 const old=cached(t);
 try{
 const result=await clientFactory(t.accountId,t.blogId).blogs.get({blogId:t.blogId},{timeout:15000,retry:false});
 const b=result?.data;if(String(b?.id)!==t.blogId||!url(b?.url))s.fail('Identitas atau URL blog tidak cocok.',409);
 s.target(t.accountId,t.blogId);if(require('./migration').locked()||cached(t)?.url!==old?.url)s.fail('Blog berubah selama pemeriksaan; ulangi.',409);
 // Record the migration before replacing the cache, so interrupted writes can be retried.
 observe(t,old.url,b.url,now);
 cfg.updateAccountBlogs(t.accountId,all=>all.map(x=>String(x.blogId)===t.blogId?{...x,url:url(b.url)}:x));
 return status(t);
 }catch(e){save(t,{...(!get(t)?{currentUrl:url(old?.url),pending:false}:{}),lastError:'Pemeriksaan gagal; URL tidak ditebak.',nextCheckAt:stamp(now+INTERVAL)});throw e;}finally{active.delete(k);}
}
async function reconcile(t,clientFactory=s.blogger,now=Date.now()){
 const initial=status(t);if(!initial.pending)return initial;
 if(require('./migration').locked())s.fail('Mode migrasi aktif.',409);
 const k=key(t);if(active.has(k))s.fail('Pemeriksaan domain sedang berjalan.',409);active.add(k);
 try{
 const r=await require('./blogger-sync').batch({...t,limit:10,afterId:initial.cursor,refreshIndex:true},clientFactory);
 if(get(t)?.currentUrl!==initial.currentUrl||require('./migration').locked())return status(t);
 const stale=status(t).staleArticles,staleIndex=(require('./remote-link-index').get(t)?.posts||[]).filter(p=>!current(t,p.remoteUrl)).length,failed=r.failed+(initial.cursor?(initial.lastSync?.failed||0):0),pending=!!r.nextCursor||!!failed||!!r.index?.error||stale>0||staleIndex>0;
 save(t,{pending,cursor:r.nextCursor||null,nextSyncAt:stamp(now+(r.nextCursor?60000:INTERVAL)),lastSync:{processed:r.processed,changed:r.changed,missing:r.missing,failed,staleIndex,indexError:r.index?.error||null}});
 return status(t);
 }finally{active.delete(k);}
}
let timer,running=false;
async function tick(clientFactory=s.blogger,now=Date.now()){
 if(running||require('./migration').locked())return;running=true;
 try{
 const targets=[];for(const accountId of cfg.listAccounts()){const c=cfg.getAccountCredentials(accountId);if(!c?.tokens?.refresh_token)continue;for(const b of cfg.getAccountBlogs(accountId)){const blogId=String(b.blogId);if(Array.isArray(c.selectedBlogIds)&&!c.selectedBlogIds.includes(blogId))continue;targets.push({accountId,blogId});}}
 const due=targets.map(t=>({t,r:get(t)})).filter(({t,r})=>!active.has(key(t))&&(!r||Date.parse(r.nextCheckAt)<=now||(r.pending&&Date.parse(r.nextSyncAt)<=now))).sort((a,b)=>Math.min(Date.parse(a.r?.nextCheckAt)||0,a.r?.pending?Date.parse(a.r.nextSyncAt)||0:Infinity)-Math.min(Date.parse(b.r?.nextCheckAt)||0,b.r?.pending?Date.parse(b.r.nextSyncAt)||0:Infinity))[0];
 if(!due)return;const {t,r}=due;
 try{if(!r||Date.parse(r.nextCheckAt)<=now)await check(t,clientFactory,now);else await reconcile(t,clientFactory,now);}catch{if(r?.pending)save(t,{nextSyncAt:stamp(now+INTERVAL)});}
 }finally{running=false;}
}
function start(){if(!timer){timer=setInterval(()=>tick().catch(()=>console.warn('Blog domain monitoring failed.')),60000);timer.unref?.();}}
function stop(){clearInterval(timer);timer=null;}
module.exports={status,check,reconcile,tick,start,stop,observeAccountRefresh,current,snapshotMatcher,assertArticle};
