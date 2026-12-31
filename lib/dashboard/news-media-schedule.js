'use strict';
// RC96: opt-in bounded remote reads only, one scheduled job globally at a time.
const crypto=require('node:crypto'),s=require('./studio'),monitor=require('./news-media-monitor'),health=require('./news-media-health');
const STORE='news-media-schedules',MINUTE=60000,HOUR=60*MINUTE,MAX_BLOGS=100;
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const rows=()=>s.read(STORE,[]);
const stamp=n=>new Date(n).toISOString();
const scope=a=>({accountId:a.accountId,blogId:a.blogId});
const locked=()=>require('./migration').locked();
let timer=null,busy=false,epoch=0;
function status(a){
 s.target(a.accountId,a.blogId);
 return rows().find(r=>same(r,a))||{...scope(a),enabled:false,intervalHours:24,maxChecks:5,includeLive:false,nextRunAt:null,remaining:0,lastResult:null};
}
function configure(a,now=Date.now()){
 s.target(a.accountId,a.blogId);
 if(locked())s.fail('Migration mode aktif.',409);
 if(typeof a.enabled!=='boolean'||a.enabled&&a.confirm!==true)s.fail('Konfirmasi jadwal pemeriksaan diperlukan.');
 const intervalHours=a.intervalHours??24,maxChecks=a.maxChecks??5,includeLive=a.includeLive??false;
 if(!Number.isInteger(intervalHours)||intervalHours<6||intervalHours>168||!Number.isInteger(maxChecks)||maxChecks<1||maxChecks>10||typeof includeLive!=='boolean')s.fail('Interval 6–168 jam dan batas 1–10 pemeriksaan per siklus.');
 const r={...scope(a),enabled:a.enabled,intervalHours,maxChecks,includeLive,configRevision:crypto.randomUUID(),nextRunAt:a.enabled?stamp(now+MINUTE):null,remaining:0,lastResult:null,updatedAt:stamp(now)};
 s.mutate(STORE,[],all=>{if(!all.some(x=>same(x,a))&&all.length>=MAX_BLOGS)s.fail('Batas 100 jadwal blog tercapai.',409);return [...all.filter(x=>!same(x,a)),r];});
 return r;
}
// Compare configuration identity on every update; an obsolete worker cannot overwrite a new schedule.
function update(r,fields){
 let changed=false;s.mutate(STORE,[],all=>all.map(x=>{if(!same(x,r)||x.configRevision!==r.configRevision||!x.enabled)return x;changed=true;return {...x,...fields};}));return changed;
}
function stillCurrent(r,e){
 if(e!==epoch||locked()||!rows().some(x=>same(x,r)&&x.configRevision===r.configRevision&&x.enabled))return false;
 try{s.target(r.accountId,r.blogId);return true;}catch{return false;}
}
function choose(r,now){
 const report=monitor.report(r,now);
 const candidates=[];
 for(const a of report.articles){
  if(a.flags.includes('healthNeedsCheck'))candidates.push({articleId:a.articleId,kind:'health',checkedAt:a.health.checkedAt||''});
  if(r.includeLive&&a.flags.includes('liveNeedsCheck'))candidates.push({articleId:a.articleId,kind:'live',checkedAt:a.live.checkedAt||''});
 }
 candidates.sort((a,b)=>a.checkedAt.localeCompare(b.checkedAt));
 return candidates[0]||null;
}
async function tick(now=Date.now(),deps={}){
 if(busy||locked())return;busy=true;const e=epoch;
 try{
  const r=rows().filter(x=>x.enabled&&Date.parse(x.nextRunAt)<=now).sort((a,b)=>Date.parse(a.nextRunAt)-Date.parse(b.nextRunAt))[0];
  if(!r)return;
  const current=()=>stillCurrent(r,e);
  // Reserve before any remote call; crash/restart never replays the same reserved slot immediately.
  const remaining=(r.remaining>0?r.remaining:r.maxChecks)-1,cycleNext=stamp(now+r.intervalHours*HOUR),runId=crypto.randomUUID();
  if(!update(r,{remaining,nextRunAt:remaining?stamp(now+MINUTE):cycleNext,lastRunAt:stamp(now),lastResult:{status:'reserved',runId}}))return;
  try{
   const job=choose(r,now);
   if(!current())return;
   if(!job){update(r,{remaining:0,nextRunAt:cycleNext,lastResult:{status:'no-due-media',runId}});return;}
   const input={...scope(r),articleId:job.articleId};
   const options={...(deps.healthOptions||{}),shouldContinue:current};
   const result=job.kind==='health'?await (deps.check||health.check)(input,options):await (deps.verify||health.verify)({...input,checkPublicPage:true},{...(deps.verifyOptions||{}),shouldContinue:current});
   if(!current())return;
   // Failure to persist evidence or changed article ends the cycle rather than retrying in a tight loop.
   if(result.stale||result.historySaved!==true){update(r,{remaining:0,nextRunAt:cycleNext,lastResult:{status:'recheck-later',runId,...job}});return;}
   update(r,{lastResult:{status:'checked',runId,articleId:job.articleId,kind:job.kind,checkedAt:result.checkedAt}});
  }catch(err){
   if(current())update(r,{remaining:0,nextRunAt:cycleNext,lastResult:{status:'deferred',runId,reason:err?.status===429?'busy-or-rate-limited':'check-failed'}});
  }
 }finally{busy=false;}
}
function start(){if(!timer){timer=setInterval(()=>tick().catch(()=>console.warn('News media schedule failed.')),MINUTE);timer.unref?.();}}
function stop(){epoch++;clearInterval(timer);timer=null;}
module.exports={status,configure,tick,start,stop};
