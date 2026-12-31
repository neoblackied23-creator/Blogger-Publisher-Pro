'use strict';
const crypto=require('node:crypto'),s=require('./studio'),news=require('./news-discovery'),intelligence=require('./news-intelligence'),brand=require('./brand');
const STORE='news-automation',HOUR=3600000;
const own=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const rows=()=>s.read(STORE,[]);
const stamp=n=>new Date(n).toISOString();
function scopes(a){s.target(a.accountId,a.blogId);return {accountId:a.accountId,blogId:a.blogId};}
function preview(a){
 const story=intelligence.get({...scopes(a),id:a.storyId});
 if(!Array.isArray(a.destinations)||!a.destinations.length||a.destinations.length>30)s.fail('Pilih 1–30 blog dengan sudut pandang berbeda.');
 const seen=new Set(),angles=new Set(),destinations=a.destinations.map(d=>{
  const t=scopes(d),k=JSON.stringify(t),angle=s.text(d.angle,300,'Sudut pandang editorial',true),ak=s.contentKey(angle);
  if(seen.has(k)||angles.has(ak))s.fail('Blog atau sudut pandang identik. Pilih satu artikel per blog dan sudut yang berbeda.');
  seen.add(k);angles.add(ak);const p=brand.get(t),n=news.profile(t);
  return {...t,angle,niche:p?.niche||'',audience:p?.audience||'',region:n.region,language:n.language,matches:intelligence.matches({...t,topic:angle,eventKey:story.eventKey}).slice(0,5)};
 });
 const warnings=[];for(let i=0;i<destinations.length;i++)for(let j=0;j<i;j++)if(intelligence.similarity(destinations[i].angle,destinations[j].angle)>=0.65)warnings.push('Sudut pandang mirip: '+destinations[j].angle+' / '+destinations[i].angle);
 if(story.assessment.warnings.length)warnings.push(...story.assessment.warnings);
 const token=crypto.createHash('sha256').update(JSON.stringify([story.id,story.revision,destinations.map(({accountId,blogId,angle,niche,audience,region,language})=>({accountId,blogId,angle,niche,audience,region,language})),a.words??800])).digest('hex');
 return {storyId:story.id,revision:story.revision,topic:story.topic,destinations,warnings,token,reviewRequired:destinations.some(d=>require('./news-editorial-policy').effective(d)!=='auto'),liveEvidenceVerified:false};
}
function dispatch(a){
 if(a.confirm!==true)s.fail('Konfirmasi pembuatan tugas lintas blog diperlukan.');
 const plan=preview(a);if(a.token!==plan.token)s.fail('Rencana berubah; tampilkan preview terbaru.',409);
 const story=intelligence.get({...scopes(a),id:a.storyId});if(story.revision!==plan.revision)s.fail('Kandidat berubah.',409);
 const words=a.words??800;if(!Number.isInteger(words)||words<300||words>2000)s.fail('Jumlah kata 300–2000.');
 const results=[];for(const d of plan.destinations){
  try{const task=news.createFromStory({...d,words,queue:false,newsDispatchId:plan.token},story);results.push({accountId:d.accountId,blogId:d.blogId,angle:d.angle,taskId:task.id,status:'created'});}
  catch(e){results.push({accountId:d.accountId,blogId:d.blogId,angle:d.angle,status:'skipped',reason:e.studioError?e.message:'Pembuatan tugas gagal.'});}
 }
 return {results,created:results.filter(x=>x.status==='created').length,reviewRequired:plan.reviewRequired};
}
function status(t){scopes(t);return rows().find(x=>own(x,t))||{...scopes(t),enabled:false,intervalHours:24,mode:'muse',words:800,queueOnComplete:false,nextRunAt:null};}
function update(t,fields){let out;s.mutate(STORE,[],all=>{out={...(all.find(x=>own(x,t))||scopes(t)),...fields};return [...all.filter(x=>!own(x,t)),out];});return out;}
function configure(a,now=Date.now()){
 scopes(a);if(typeof a.enabled!=='boolean'||a.enabled&&a.confirm!==true)s.fail('Konfirmasi jadwal berita diperlukan.');
 const intervalHours=a.intervalHours??24,words=a.words??800,mode=a.mode??'muse';
 if(!Number.isInteger(intervalHours)||intervalHours<6||intervalHours>168||!Number.isInteger(words)||words<300||words>2000||!['muse','youtube'].includes(mode))s.fail('Interval 6–168 jam, mode dan jumlah kata 300–2000 diperlukan.');
 const queueOnComplete=a.queueOnComplete===true;if(queueOnComplete&&(a.confirm!==true||require('./news-editorial-policy').effective(a)!=='auto'))s.fail('Aktifkan Auto Publish dan konfirmasi antrean berita terlebih dahulu.');
 return update(a,{enabled:a.enabled,intervalHours,words,mode,queueOnComplete,configRevision:crypto.randomUUID(),nextRunAt:a.enabled?stamp(now+intervalHours*HOUR):null,updatedAt:stamp(now)});
}
let timer=null,busy=false,epoch=0;
async function tick(now=Date.now(),discover=news.discover){
 const runEpoch=epoch;if(busy||require('./migration').locked())return;busy=true;
 try{
  const r=rows().filter(x=>x.enabled&&Date.parse(x.nextRunAt)<=now).sort((a,b)=>Date.parse(a.nextRunAt)-Date.parse(b.nextRunAt))[0];if(!r)return;
  // Reserve the next slot before fetching/creating. After a crash, do not replay an uncertain slot.
  const dispatchId=crypto.randomUUID();update(r,{nextRunAt:stamp(now+r.intervalHours*HOUR),lastRunAt:stamp(now),lastResult:{status:'reserved',dispatchId}});
  let result;
  try{
   const p=news.profile(r),b=brand.get(r),context=p.query||b?.niche||'current international news',slot=stamp(now).slice(0,16)+' UTC';
   let candidate=null;if(r.mode==='youtube'){try{const found=await discover({...r,mode:'recent-views'});const used=new Set(s.read('muse-tasks',[]).filter(x=>own(x,r)&&!['failed','cancelled'].includes(x.status)).map(x=>x.newsVideoId));candidate=found.candidates.find(x=>!used.has(x.videoId)&&(p.languagePolicy==='any'||!['mismatch','likely-mismatch'].includes(x.languageEvidence?.status)))||null;}catch{/* use independent Muse research, no invented counts */}}
   if(runEpoch!==epoch||require('./migration').locked()||!rows().some(x=>own(x,r)&&x.configRevision===r.configRevision&&x.enabled))return;
   const input={...r,topic:candidate?.title||('Find a fresh, not-yet-covered story about '+context+' for '+p.region+' — '+slot).slice(0,300),videoUrl:candidate?.url||'',queue:r.queueOnComplete===true&&require('./news-editorial-policy').effective(r)==='auto',confirm:true,newsDispatchId:dispatchId,discoveryAssignment:!candidate};
   // Internal task creation has the same editorial gate as manually selected news.
   const task=news.createFromStory(input,null);result={status:'created',taskId:task.id,dispatchId,source:candidate?'youtube-seed':'muse-independent-research'};
  }catch(e){result={status:'skipped',dispatchId,reason:e.studioError?e.message:'Tugas berita gagal dibuat.'};}
  if(runEpoch===epoch&&rows().some(x=>own(x,r)&&x.configRevision===r.configRevision))update(r,{lastResult:result});
 }finally{busy=false;}
}
function start(){if(!timer){timer=setInterval(()=>tick().catch(()=>console.warn('News automation failed.')),60000);timer.unref?.();}}
function stop(){epoch++;clearInterval(timer);timer=null;}
module.exports={preview,dispatch,status,configure,tick,start,stop};
