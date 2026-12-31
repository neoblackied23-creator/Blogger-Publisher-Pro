'use strict';
const crypto=require('node:crypto'),s=require('./studio'),index=require('./remote-link-index');
const STORE='blogger-sync',LIMIT=50,AUTO_LIMIT=10,MAX_ACTIVE=3,ACCOUNT_LIMIT=1,MINUTE=60000;
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const active=new Map(),key=t=>JSON.stringify([t.accountId,t.blogId]);
let timer=null,epoch=0;
const rows=()=>s.read(STORE,[]);
const stamp=ms=>new Date(ms).toISOString();
const accountActive=t=>[...active.values()].filter(a=>a.accountId===t.accountId).length;
function available(t){return !active.has(key(t))&&active.size<MAX_ACTIVE&&accountActive(t)<ACCOUNT_LIMIT;}
function status(t){s.target(t.accountId,t.blogId);const all=rows(),r={accountId:t.accountId,blogId:t.blogId,enabled:false,intervalMinutes:360,cursor:null,nextRunAt:null,...all.find(x=>same(x,t))};
 return {...r,running:active.has(key(t)),scheduler:{active:active.size,maxConcurrent:MAX_ACTIVE,maxPerAccount:ACCOUNT_LIMIT,automaticBatchSize:AUTO_LIMIT,due:all.filter(x=>x.enabled&&Date.parse(x.nextRunAt)<=Date.now()).length},readOnlyRemote:true};}
function save(t,fields){let row;s.mutate(STORE,[],old=>{const i=old.findIndex(a=>same(a,t));row={...(i<0?{accountId:t.accountId,blogId:t.blogId}:old[i]),...fields};if(i<0)old.push(row);else old[i]=row;return old;});return row;}
function configure(t){status(t);if(typeof t.enabled!=='boolean')s.fail('Status otomatis harus boolean.');
 const intervalMinutes=t.intervalMinutes??360;if(!Number.isInteger(intervalMinutes)||intervalMinutes<60||intervalMinutes>1440)s.fail('Interval 60–1440 menit.');
 // Small deterministic staggering avoids firing all newly configured blogs together.
 const stagger=crypto.createHash('sha256').update(key(t)).digest().readUInt16BE(0)%60000;
 save(t,{enabled:t.enabled,intervalMinutes,cursor:null,indexPending:false,failureStreak:0,nextRunAt:t.enabled?stamp(Date.now()+intervalMinutes*MINUTE+stagger):null,configuredAt:stamp(Date.now()),configRevision:crypto.randomUUID()});return status(t);
}
function problem(e,now=Date.now()){
 const status=Number(e?.response?.status),errors=e?.response?.data?.error?.errors,reason=Array.isArray(errors)?errors.map(x=>x?.reason).join(' '):'';
 const raw=e?.response?.headers?.get?.('retry-after')??e?.response?.headers?.['retry-after'];
 const parsed=raw===undefined?0:/^\d+(?:\.\d+)?$/.test(String(raw))?Number(raw)*1000:Date.parse(raw)-now;
 const retryAfterMs=Number.isFinite(parsed)?Math.max(0,Math.min(86400000,parsed)):0;
 if(status===429||status===403&&/quota|rateLimit|dailyLimit/i.test(reason))return {kind:'rate-limit',retryAfterMs,accountCooldown:true};
 if(status===401||status===403)return {kind:'authorization',retryAfterMs,accountCooldown:false};
 if(e?.studioError&&e.status===409&&/sedang berjalan|slot sinkronisasi/i.test(e.message))return {kind:'busy',retryAfterMs:0,accountCooldown:false};
 if(status>=500||['ETIMEDOUT','ECONNRESET','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT'].includes(e?.code)||!e?.studioError&&!status)return {kind:'transient',retryAfterMs,accountCooldown:false};
 return null;
}
function canRun(t){return !require('./migration').locked()&&(!t||t());}
async function batch(t,clientFactory=s.blogger,options={}){
 status(t);const limit=t.limit??LIMIT;if(!Number.isInteger(limit)||limit<1||limit>LIMIT)s.fail('Limit 1–50.');
 if(t.afterId!==undefined&&t.afterId!==null&&(typeof t.afterId!=='string'||t.afterId.length>250))s.fail('Cursor tidak valid.');
 if(rows().some(r=>r.accountId===t.accountId&&Date.parse(r.cooldownUntil)>(options.now??Date.now())))s.fail('Akun sedang menunggu jeda kuota Blogger. Coba kembali setelah waktu retry.',429);
 if(!available(t))s.fail('Slot sinkronisasi penuh atau akun/blog ini sedang diproses. Coba lagi nanti.',409);
 if(!canRun(options.keepGoing))s.fail('Sinkronisasi dihentikan atau mode migrasi aktif.',409);
 const k=key(t);active.set(k,{accountId:t.accountId,blogId:t.blogId});let results=[],resumeCursor=t.afterId??null,interrupted=false,retry=null,indexResult=null,indexPending=false;
 try{
  // Reuse one auth/client instance per batch rather than rebuilding per article.
  let client;const factory=()=>client??(client=clientFactory(t.accountId,t.blogId));
  const all=options.indexOnly?[]:s.listArticles().filter(a=>same(a,t)&&a.remoteId&&a.status!=='uncertain'&&(!t.afterId||a.id>t.afterId)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  let advanced=0;
  for(const a of all.slice(0,limit)){
   if(!canRun(options.keepGoing)){interrupted=true;break;}
   try{results.push(await s.syncKnownArticle({...t,articleId:a.id},factory));}
   catch(e){results.push({articleId:a.id,remoteId:a.remoteId,error:e.studioError?e.message:'Permintaan Blogger gagal; metadata lama dipertahankan.'});retry=problem(e,options.now);if(retry)break;}
   resumeCursor=a.id;advanced++;
  }
  const nextCursor=all.length>advanced?resumeCursor:null;
  if(t.refreshIndex===true&&!retry&&!interrupted&&all.length===advanced){
   if(!canRun(options.keepGoing))interrupted=true;
   else try{indexResult=await index.sync(t,factory,{keepGoing:options.keepGoing});}catch(e){indexResult={error:e.studioError?e.message:'Indeks gagal diperbarui.'};retry=problem(e,options.now);indexPending=!!retry;}
  }
  if(retry?.accountCooldown&&options.now===undefined){const until=stamp(Date.now()+Math.max(5*MINUTE,retry.retryAfterMs||0));save(t,{cooldownUntil:until});}
  return {processed:results.length,changed:results.filter(x=>x.changed).length,missing:results.filter(x=>x.remoteStatus==='missing').length,failed:results.filter(x=>x.error).length,results,nextCursor,resumeCursor,retryPending:!!retry,indexPending,retry,interrupted,index:indexResult,readOnlyRemote:true};
 }finally{active.delete(k);}
}
const current=t=>rows().find(x=>same(x,t));
async function runScheduled(t,clientFactory,now,runEpoch){
 const keepGoing=()=>{const r=current(t);return epoch===runEpoch&&r?.enabled===true&&r?.configRevision===t.configRevision;};
 let result;try{result=await batch({...t,limit:AUTO_LIMIT,afterId:t.cursor,refreshIndex:true},clientFactory,{indexOnly:t.indexPending===true,keepGoing,now});}
 catch(e){result={failed:1,error:'Sinkronisasi gagal.',retry:problem(e,now)||{kind:'local-error',retryAfterMs:0},retryPending:true,resumeCursor:t.cursor,indexPending:t.indexPending===true};}
 if(!keepGoing()||require('./migration').locked())return;
 const previous=current(t),failureStreak=result.retryPending?Math.min(12,(previous.failureStreak||0)+1):0;
 const delay=result.retryPending?Math.max(result.retry?.retryAfterMs||0,Math.min(6*60*MINUTE,5*MINUTE*2**(failureStreak-1)),result.retry?.kind==='authorization'?60*MINUTE:0):result.nextCursor||result.interrupted?MINUTE:t.intervalMinutes*MINUTE;
 const base=Math.max(now,Date.now()),nextRunAt=stamp(base+delay);
 save(t,{cursor:result.retryPending?(result.resumeCursor??null):result.nextCursor??null,indexPending:result.indexPending===true,failureStreak,cooldownUntil:result.retry?.accountCooldown?nextRunAt:null,nextRunAt,lastRunAt:stamp(base),lastResult:{processed:result.processed??0,changed:result.changed??0,missing:result.missing??0,failed:result.failed??0,indexError:result.index?.error??null,retryKind:result.retry?.kind??null,retryAt:result.retryPending?nextRunAt:null,interrupted:result.interrupted===true}});
}
async function tick(clientFactory=s.blogger,now=Date.now()){
 if(require('./migration').locked())return;
 const runEpoch=epoch,all=rows(),cooldowns=new Map();
 for(const row of all)if(Date.parse(row.cooldownUntil)>now)cooldowns.set(row.accountId,Math.max(cooldowns.get(row.accountId)||0,Date.parse(row.cooldownUntil)));
 const due=all.filter(x=>x.enabled&&Date.parse(x.nextRunAt)<=now&&!cooldowns.has(x.accountId)).sort((a,b)=>Date.parse(a.nextRunAt)-Date.parse(b.nextRunAt)||key(a).localeCompare(key(b)));
 const jobs=[];for(const t of due){if(active.size>=MAX_ACTIVE||jobs.length>=MAX_ACTIVE)break;if(!available(t))continue;jobs.push(runScheduled(t,clientFactory,now,runEpoch));}
 await Promise.allSettled(jobs);
}
function start(){if(!timer){timer=setInterval(()=>tick().catch(()=>console.warn('Blogger metadata sync failed.')),MINUTE);timer.unref?.();}}
function stop(){epoch++;clearInterval(timer);timer=null;}
module.exports={status,configure,batch,tick,start,stop};
