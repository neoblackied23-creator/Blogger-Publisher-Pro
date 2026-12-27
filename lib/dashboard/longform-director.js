'use strict';
const s=require('./studio'),lf=require('./longform'),arch=require('./longform-architecture'),crypto=require('node:crypto');
const key='longform-directors',uid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),rows=()=>s.read(key,[]),batch=()=>require('./longform-batch');
const busy=new Set();let timer,ticking=false;
const terminal=x=>['completed','cancelled'].includes(x.status);
function active(projectId,except){return rows().some(x=>x.projectId===projectId&&x.id!==except&&!terminal(x));}
function get(a){const x=rows().find(z=>z.id===a.directorId&&z.projectId===a.projectId);if(!x)s.fail('Director tidak ditemukan pada proyek ini.',404);return x;}
function list(a){lf.get(a);return rows().filter(x=>x.projectId===a.projectId);}
function save(d){const all=rows(),i=all.findIndex(x=>x.id===d.id);d.updatedAt=now();if(i<0)all.push(d);else all[i]=d;s.write(key,all);return d;}
function event(d,message){d.events.push({at:now(),stage:d.stage,message});d.events=d.events.slice(-100);}
function create(a){const p=lf.get(a);if(p.revision!==a.revision)s.fail('Proyek berubah. Muat ulang.',409);if(active(p.id)||batch().list(a).some(x=>!['completed','cancelled'].includes(x.status)))s.fail('Proyek memiliki Director atau batch aktif.',409);if(a.confirm!==true)s.fail('Konfirmasi ruang lingkup penulisan diperlukan.');const plan=arch.settings(p,a),provider=a.provider||'muse',mode=a.mode||'review';if(!['muse','openai','gemini','anthropic','custom'].includes(provider)||!['review','automatic'].includes(mode))s.fail('Mode atau provider tidak valid.');const targetWords=a.targetWords??1500;if(!Number.isInteger(targetWords)||targetWords<100||targetWords>4000)s.fail('Target kata per bab 100–4000.');for(const k of ['excludeResearch','reviewContinuity','refreshMemory','humanizeDraft','qualityReview','autoRevise'])if(a[k]!==undefined&&typeof a[k]!=='boolean')s.fail(k+' harus boolean.');if(a.autoRevise===true&&a.qualityReview!==true)s.fail('Auto Revision memerlukan Quality Review.');const d={id:uid(),projectId:p.id,workflowSnapshot:p.workflowSnapshot||null,outputLanguage:p.language,startRevision:p.revision,...plan,provider,mode,targetWords,instruction:s.text(a.instruction||'',2800,'Instruksi'),excludeResearch:a.excludeResearch===true,reviewContinuity:a.reviewContinuity===true,refreshMemory:a.refreshMemory===true,humanizeDraft:a.humanizeDraft===true,qualityReview:a.qualityReview===true,autoRevise:a.autoRevise===true,stage:'outline',status:'running',outlineTaskId:null,batchId:null,chapterIds:[],events:[],createdAt:now()};event(d,'Director dimulai; hanya bab baru yang akan dibuat.');return save(d);}
function task(d){if(!d.outlineTaskId)return null;try{return lf.getTask({projectId:d.projectId,taskId:d.outlineTaskId});}catch(e){if(e.status===404)return null;throw e;}}
function getBatch(d){if(!d.batchId)return null;try{return batch().get({projectId:d.projectId,batchId:d.batchId});}catch(e){if(e.status===404)return null;throw e;}}
function snapshot(a){const d=get(a),t=task(d),b=getBatch(d);return {...d,outline:t?{id:t.id,status:t.status,plan:t.plan,error:t.error}:null,batch:b?{id:b.id,status:b.status,reason:b.reason,items:b.items}:null};}
function pause(d,reason){d.status='paused';d.reason=reason;event(d,reason);return save(d);}
function control(a){const d=get(a);if(terminal(d))s.fail('Director sudah selesai.',409);const b=getBatch(d);if(a.action==='cancel'){if(b&&!['completed','cancelled'].includes(b.status))batch().control({...b,batchId:b.id,action:'cancel'});d.status='cancelled';event(d,'Dibatalkan. Hasil yang sudah tersimpan tetap ada.');return save(d);}
 if(a.action==='pause'){if(b?.status==='running'){batch().control({...b,batchId:b.id,action:'pause'});d.pausedBatch=true;}return pause(d,'Dijeda pengguna.');}
 if(busy.has(d.id))s.fail('Director sedang memproses. Coba setelah selesai.',409);
 if(a.action==='approve'){if(d.status!=='awaiting-review'||d.stage!=='outline'||task(d)?.status!=='ready')s.fail('Kerangka belum siap disetujui.',409);d.approved=true;d.status='running';event(d,'Kerangka disetujui.');return save(d);}
 if(a.action==='retry-outline'){if(d.status!=='paused'||d.stage!=='outline')s.fail('Tidak ada tahap outline yang bisa diulang.',409);const t=task(d),p=lf.get(d);if(t&&(p.architectures||[]).some(x=>x.taskId===t.id))s.fail('Kerangka sudah tersimpan; gunakan resume.',409);if(t&&(['pending','claimed','applied'].includes(t.status)||(t.status==='ready'&&t.revision===p.revision)))s.fail('Tugas aktif atau siap; gunakan resume.',409);d.outlineTaskId=null;d.approved=false;d.startRevision=p.revision;d.status='running';delete d.reason;event(d,'Percobaan outline ulang diminta.');return save(d);}
 if(a.action==='resume'){if(d.status!=='paused')s.fail('Director tidak sedang dijeda.',409);if(b?.status==='paused'&&d.pausedBatch){batch().control({...b,batchId:b.id,action:'resume'});}else if(b?.status==='paused')s.fail('Perbaiki batch di panel Auto Writer (retry/resume/skip-review/skip-memory/skip-humanize/skip-quality), kemudian resume Director.',409);d.pausedBatch=false;d.status='running';delete d.reason;event(d,'Dilanjutkan.');return save(d);}
 s.fail('Aksi Director tidak valid.');
}
async function step(a,requestText){let d=get(a);if(d.status!=='running'||busy.has(d.id))return d;busy.add(d.id);try{
 let p=lf.get(d);
 if(d.stage==='outline'){
  let t=task(d);
  if(!t){if(p.revision!==d.startRevision)return pause(d,'Proyek berubah sebelum outline. Gunakan retry outline untuk memakai revisi terbaru.');if(!d.outlineTaskId){d.outlineTaskId=uid();event(d,'Tugas outline disiapkan.');save(d);}await lf.createArchitectureTask({...d,revision:p.revision},requestText,{taskId:d.outlineTaskId,directorId:d.id,...(Object.hasOwn(d,'workflowSnapshot')?{workflowSnapshot:d.workflowSnapshot,outputLanguage:d.outputLanguage}:{})});d=get(a);if(d.status!=='running')return d;t=task(d);}
  if(!t||t.directorId!==d.id)return pause(d,'Identitas tugas outline tidak cocok.');
  if(['pending','claimed'].includes(t.status))return d;
  if(t.status==='ready'&&d.mode==='review'&&!d.approved){d.status='awaiting-review';event(d,'Kerangka siap ditinjau.');return save(d);}
  if(t.status==='ready'){lf.apply({projectId:p.id,taskId:t.id,accept:true});}else if(t.status!=='applied')return pause(d,'Outline gagal atau terputus. Gunakan retry outline secara eksplisit.');
  p=lf.get(d);const plan=(p.architectures||[]).find(x=>x.taskId===t.id);if(!plan)return pause(d,'Kerangka tidak ditemukan setelah apply.');d.chapterIds=plan.parts.flatMap(x=>x.chapterIds);if(d.chapterIds.length!==d.chapterCount)return pause(d,'Jumlah bab tidak sesuai ruang lingkup.');d.stage='writing';event(d,'Outline tersimpan; bab baru siap ditulis.');save(d);return d;
 }
 if(d.stage==='writing'){
  let b=getBatch(d);
  if(!b){if(!d.batchId){d.batchId=uid();save(d);}b=batch().create({projectId:p.id,revision:p.revision,chapterIds:d.chapterIds,provider:d.provider,targetWords:d.targetWords,instruction:d.instruction,reviewContinuity:d.reviewContinuity,refreshMemory:d.refreshMemory,humanizeDraft:d.humanizeDraft,qualityReview:d.qualityReview,autoRevise:d.autoRevise,excludeResearch:d.excludeResearch,autoApply:true},{batchId:d.batchId,directorId:d.id,...(Object.hasOwn(d,'workflowSnapshot')?{workflowSnapshot:d.workflowSnapshot,outputLanguage:d.outputLanguage}:{})});event(d,'Batch penulisan dimulai.');return save(d);}
  if(b.directorId!==d.id)return pause(d,'Identitas batch tidak cocok.');if(b.status==='running')return d;
  if(b.status==='paused')return pause(d,'Batch memerlukan perhatian: '+(b.reason||'periksa Auto Writer.'));
  if(b.status==='cancelled'){d.status='cancelled';event(d,'Batch dibatalkan.');return save(d);}
  if(b.status!=='completed')return pause(d,'Status batch tidak dikenal.');
  d.stage='review';event(d,'Batch selesai. Pemeriksaan kesiapan berikutnya.');return save(d);
 }
 if(d.stage==='review'){const b=getBatch(d);const pre=lf.preflight(d);d.summary={written:b?.items.filter(x=>x.state==='done').length||0,skipped:b?.items.filter(x=>x.state==='skipped').length||0,words:pre.wordCount,emptyChapters:pre.emptyChapters,formatWarnings:pre.formatting?.issues||[],manualReview:pre.manualReview};d.status='completed';d.stage='finished';event(d,'Penulisan selesai; tidak ada publikasi atau pengeluaran tambahan otomatis.');return save(d);}
 return pause(d,'Tahap tidak dikenal.');
 }catch(e){d=get(a);return d.status==='running'?pause(d,e.status?e.message:'Director gagal; tinjau sebelum melanjutkan.'):d;}finally{busy.delete(d.id);}}
async function tick(requestText){if(ticking)return;ticking=true;try{for(const d of rows().filter(x=>x.status==='running'))await step({projectId:d.projectId,directorId:d.id},requestText);}finally{ticking=false;}}
function start(){if(timer)return;const run=()=>tick().catch(()=>console.error('[Director] Worker gagal.'));timer=setInterval(run,10000);timer.unref();run();}
function stop(){clearInterval(timer);timer=null;}
module.exports={active,get,list,snapshot,create,control,step,tick,start,stop};
