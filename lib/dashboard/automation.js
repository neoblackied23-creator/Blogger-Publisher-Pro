'use strict';
const crypto=require('node:crypto'),cron=require('node-cron');
const s=require('./studio'),p=require('./providers'),brand=require('./brand');
const {audit:seo,safeUrl}=require('./seo'),finish=require('./generation-finish');
const batchList=()=>s.read('batches',[]);
const jobs=()=>s.read('generation-jobs',[]);
const active=new Set(),running=new Set(),tasks=new Map();let stopping=false;
function patch(name,id,changes){let updated;s.mutate(name,[],rows=>{const i=rows.findIndex(x=>x.id===id);if(i<0)s.fail('Item tidak ditemukan.',404);updated=rows[i]={...rows[i],...changes};return rows;});return updated;}
function validate(input){s.target(input.accountId,input.blogId);input=require('./editorial').resolve(input);const provider=s.text(input.provider,30,'Provider',true);const cfg=p.aiSettings()[provider];if(!cfg?.model)s.fail('Konfigurasi provider AI belum tersedia.');if(input.confirm!==true)s.fail('Konfirmasi penggunaan kuota AI diperlukan.');const postProcess=finish.normalize(input.postProcess);if(postProcess?.featuredImage&&input.image!==true)s.fail('Pilih generate gambar untuk featured image provider langsung.');if(input.image===true&&!p.aiSettings().openai?.hasKey)s.fail('Konfigurasikan API Key OpenAI untuk gambar.');return {accountId:input.accountId,blogId:input.blogId,provider,keyword:s.text(input.keyword||'',300,'Keyword'),language:s.text(input.language||require('./content-language').defaultName(),50,'Bahasa'),tone:s.text(input.tone||'informatif',80,'Gaya'),words:Math.min(2000,Math.max(300,Math.round(Number(input.words)||800))),advanced:input.advanced,brandSnapshot:input.brandSnapshot,workflowSnapshot:input.workflowSnapshot,image:input.image===true,imageModel:s.text(input.imageModel||'gpt-image-1',100,'Model gambar'),internalLinks:input.internalLinks===true,queue:input.queue===true,...(postProcess?{postProcess}:{})};}
function topics(input,limit=10){if(!Array.isArray(input)||input.length<1||input.length>limit)s.fail('Masukkan 1 sampai '+limit+' topik.');const result=input.map(t=>s.text(t,250,'Topik',true));if(new Set(result.map(x=>x.toLowerCase())).size!==result.length)s.fail('Topik duplikat dalam daftar.');return result;}
async function generateOne(config,topic,deps={}) {
 config={...config,brandSnapshot:config.brandSnapshot??null};
 if(config.postProcess?.avoidDuplicate)finish.assertUnique(config,require('./editorial').prepare({...config,topic}).title);
 const g=await(deps.generate||p.generate)({...config,topic});
 if(config.bulk&&s.hasTitle(config,g.title))s.fail('Judul sudah ada pada blog ini.',409);
 if(config.postProcess?.avoidDuplicate)finish.assertUnique(config,g.title);
 let body=g.body,warning='',image=null;
 if(config.image){try{const pic=await(deps.image||p.generateImage)({...config,size:config.brandSnapshot?.imageSize,prompt:'Original editorial illustration, no text or logo, for article: '+topic+(config.brandSnapshot?'\nVisual style: '+config.brandSnapshot.imageStyle+'. '+config.brandSnapshot.imageNotes:'')});const u=safeUrl(pic.url);if(!u)throw Error('Invalid URL');if(config.postProcess?.featuredImage)image={url:u,alt:''};else body='!['+topic.replace(/[\[\]\\]/g,'')+']('+u+')\n\n'+body;}catch{warning='Gambar gagal dibuat; draft perlu diperiksa.';}}
 const result=finish.prepare(config,{title:g.title,body,labels:brand.labels(config.brandSnapshot,config.keyword?[config.keyword.slice(0,100)]:[])},{image,warning});
 const article=s.saveArticle(result.data,undefined,{campaignId:config.campaignId,generationReport:result.report,generationSource:config.generationSource});
 if(config.queue&&!result.holdQueue)try{s.queueArticle(article.id,true);}catch{result.warning=[result.warning,'Draft tersimpan; antrean gagal, periksa manual.'].filter(Boolean).join(' ');}
 return {articleId:article.id,warning:result.warning,...(result.report?{report:result.report}:{})};
}
// Stable identity is assigned before the provider call; a committed draft is the recovery receipt.
function source(kind,id,index){return kind+':'+id+':'+index;}
function receipt(config,key,articles=s.listArticles()){return articles.find(a=>a.accountId===config.accountId&&a.blogId===config.blogId&&a.generationSource===key);}
function recovered(item,article){return{...item,status:'done',articleId:article.id,recovered:true,warning:'Draft dipulihkan dari penyimpanan; antrean tidak diulang otomatis.'};}
function reconcileItems(kind,row,articles){
 return row.items.map((item,index)=>{
  if(!['running','interrupted','failed'].includes(item.status))return item;
  const a=receipt(row.config,source(kind,row.id,index),articles);
  return a?recovered(item,a):item.status==='running'?{...item,status:'interrupted',warning:'Hasil AI belum terverifikasi; tidak diulang otomatis.'}:item;
 });
}
async function runBatch(id,deps={}){
 if(active.has(id))return;active.add(id);
 try{let batch=batchList().find(b=>b.id===id);if(!batch||batch.status!=='running')return;for(let i=0;i<batch.items.length;i++){batch=batchList().find(b=>b.id===id);if(batch.cancelled||stopping)break;if(batch.items[i].status!=='pending')continue;const key=source('batch',id,i),existing=receipt(batch.config,key);if(existing){patch('batches',id,{items:batch.items.map((x,k)=>k===i?recovered(x,existing):x)});continue;}let items=batch.items.map((x,k)=>k===i?{...x,status:'running',startedAt:new Date().toISOString(),generationSource:key}:x);patch('batches',id,{items});try{const result=await generateOne({...batch.config,generationSource:key,...(batch.bulkId?{bulk:true,keyword:items[i].keyword,campaignId:batch.campaignId}:{} )},items[i].topic,deps);items=items.map((x,k)=>k===i?{...x,...result,status:'done'}:x);}catch(e){const saved=receipt(batch.config,key);items=items.map((x,k)=>k===i?(saved?recovered(x,saved):{...x,status:e.generationDuplicate?'skipped':'failed',...(e.generationDuplicate?{warning:e.message}:{})}):x);}patch('batches',id,{items});}const end=batchList().find(b=>b.id===id);patch('batches',id,{status:end.cancelled||stopping?'cancelled':'finished',endedAt:new Date().toISOString()});}
 finally{active.delete(id);}
}
function createBatch(input,launch=true,bulk=null){const config=validate(input),items=topics(input.topics,bulk?100:10).map((topic,i)=>({topic,status:'pending',...(bulk?{keyword:bulk.rows[i].keyword,expectedTitle:bulk.rows[i].expectedTitle}:{})}));if(batchList().some(b=>b.status==='running'))s.fail('Batch lain masih berjalan.',409);const b={id:crypto.randomUUID(),...(bulk?{bulkId:bulk.groupId,...(bulk.campaignId?{campaignId:bulk.campaignId}:{})}:{}),config,items,status:'running',createdAt:new Date().toISOString()};s.write('batches',[b,...batchList()].slice(0,50));if(launch)setImmediate(()=>runBatch(b.id).catch(()=>{}));return b;}
function createAutoBatch(input,launch=true){
 const postProcess=finish.normalize(input.postProcess??{});
 if(input.provider==='muse'){
  if(input.queue===true&&input.confirm!==true)s.fail('Konfirmasi antrean publikasi diperlukan.');
  if(input.image===true)s.fail('Muse menggunakan aset galeri, bukan panggilan OpenAI dari server.');
  return {provider:'muse',tasks:require('./muse').create({...input,postProcess,queueOnComplete:input.queue===true})};
 }
 return {provider:input.provider,batch:createBatch({...input,postProcess},launch)};
}
function cancelBatch(id){return patch('batches',id,{cancelled:true});}
function dailyCron(value){const expr=s.text(value,100,'Cron',true),parts=expr.split(/\s+/);const minute=Number(parts[0]),hours=(parts[1]||'').split(',');if(parts.length!==5||!/^\d{1,2}$/.test(parts[0])||minute>59||hours.length>4||new Set(hours).size!==hours.length||hours.some(h=>!/^\d{1,2}$/.test(h)||Number(h)>23)||parts.slice(2).some(x=>x!=='*')||!cron.validate(expr))s.fail('Jadwal AI: maksimal 4 waktu per hari, misal 0 8,20 * * *.');return expr;}
function createGenerationJob(input,enabled=true){const config=validate(input),items=topics(input.topics,100).map(topic=>({topic,status:'pending'}));const timezone=s.text(input.timezone||'Asia/Jakarta',80,'Zona waktu',true);try{new Intl.DateTimeFormat('id',{timeZone:timezone});}catch{s.fail('Zona waktu tidak valid.');}const job={id:crypto.randomUUID(),config,items,cron:dailyCron(input.cron),timezone,enabled:enabled===true,createdAt:new Date().toISOString()};s.write('generation-jobs',[...jobs(),job]);start(job);return job;}
async function runGenerationJob(id,deps={}){
 const j=jobs().find(x=>x.id===id);if(!j||!j.enabled||stopping||running.has(id))return;
 if(!j.items.some(x=>x.status==='pending')){toggleJob(id,false);return;}
 running.add(id);const index=j.items.findIndex(x=>x.status==='pending'),key=source('job',id,index);let items=j.items;
 try{
  const existing=receipt(j.config,key);
  if(existing){items=items.map((x,i)=>i===index?recovered(x,existing):x);patch('generation-jobs',id,{items});}
  else{
   items=items.map((x,i)=>i===index?{...x,status:'running',startedAt:new Date().toISOString(),generationSource:key}:x);
   patch('generation-jobs',id,{items});
   try{const result=await generateOne({...j.config,generationSource:key},items[index].topic,deps);items=items.map((x,i)=>i===index?{...x,...result,status:'done'}:x);}
   catch(e){const saved=receipt(j.config,key);items=items.map((x,i)=>i===index?(saved?recovered(x,saved):{...x,status:e.generationDuplicate?'skipped':'failed',...(e.generationDuplicate?{warning:e.message}:{})}):x);}
   patch('generation-jobs',id,{items});
  }
  if(!items.some(x=>x.status==='pending'))toggleJob(id,false);
 }finally{running.delete(id);}
}
function start(job){if(tasks.has(job.id))tasks.get(job.id).destroy();tasks.delete(job.id);if(job.enabled)tasks.set(job.id,cron.schedule(job.cron,()=>runGenerationJob(job.id).catch(()=>{}),{timezone:job.timezone,noOverlap:true}));}
function toggleJob(id,enabled){if(typeof enabled!=='boolean')s.fail('Status tidak valid.');const j=patch('generation-jobs',id,{enabled});start(j);return j;}
function restore(){
 stopping=false;const articles=s.listArticles();
 s.mutate('batches',[],rows=>rows.map(b=>b.status==='running'?{...b,status:'interrupted',items:reconcileItems('batch',b,articles)}:{...b,items:reconcileItems('batch',b,articles)}));
 for(const j of jobs()){const items=reconcileItems('job',j,articles),updated=patch('generation-jobs',j.id,{items,enabled:j.enabled&&items.some(x=>x.status==='pending')});try{start(updated);}catch{s.log('generation','failed',{jobId:j.id});}}
}
// Explicitly resume untouched pending items only. Failed/interrupted generation may already have consumed credits.
function resumeBatch(id,confirm,launch=true){
 if(confirm!==true)s.fail('Konfirmasi penggunaan kuota AI diperlukan.');
 if(active.has(id)||batchList().some(b=>b.status==='running'))s.fail('Batch lain masih berjalan.',409);
 const b=batchList().find(x=>x.id===id);if(!b||b.status!=='interrupted'||b.cancelled||!b.items.some(x=>x.status==='pending'))s.fail('Tidak ada item pending yang aman dilanjutkan.',409);
 const updated=patch('batches',id,{status:'running',resumedAt:new Date().toISOString()});
 if(launch)setImmediate(()=>runBatch(id).catch(()=>{}));return updated;
}
function stop(){stopping=true;for(const task of tasks.values())task.destroy();tasks.clear();}
async function bulkPublish(input,publish=s.publishArticle){if(!Array.isArray(input.ids)||input.ids.length<1||input.ids.length>10||new Set(input.ids).size!==input.ids.length)s.fail('Pilih maksimal 10 artikel unik.');if(!['draft','published','queue'].includes(input.mode)||input.mode!=='draft'&&input.confirm!==true)s.fail('Konfirmasi diperlukan.');const items=input.ids.map(s.getArticle);for(const item of items)if(item.accountId!==input.accountId||item.blogId!==input.blogId)s.fail('Semua artikel harus dari blog yang dipilih.');s.target(input.accountId,input.blogId);const results=[];for(const item of items){try{const r=input.mode==='queue'?s.queueArticle(item.id,true):await publish(item.id,input.mode);results.push({id:item.id,status:r.status});}catch{results.push({id:item.id,status:'failed'});}}return {results};}
function backup(){return {format:'bp-studio-v1',createdAt:new Date().toISOString(),articles:s.listArticles().map(a=>{const {title,body,description,labels,accountId,blogId}=a;return {title,body,description,labels,accountId,blogId,...(require('./news-editorial').metadata(a)?{newsReviewRequired:true}: {})};}),jobs:s.listJobs().map(({accountId,blogId,cron,timezone,label})=>({accountId,blogId,cron,timezone,label})),generationJobs:jobs().map(({config,cron,timezone,items})=>({config,cron,timezone,topics:items.filter(x=>x.status==='pending').map(x=>x.topic)}))};}
function restoreDrafts(input){if(input.confirm!==true||input.backup?.format!=='bp-studio-v1'||!Array.isArray(input.backup.articles)||input.backup.articles.length>200)s.fail('Backup tidak valid (maks 200 artikel, konfirmasi diperlukan).');const results={restored:0,skipped:0,jobsRestored:0,jobsSkipped:0};for(const a of input.backup.articles){try{if(s.listArticles().some(x=>x.accountId===a.accountId&&x.blogId===a.blogId&&x.title===a.title&&x.body===a.body)){results.skipped++;continue;}s.saveArticle(a,undefined,a.newsReviewRequired===true?{newsEditorial:{restored:true,sourceHints:[],openQuestions:"Restored news draft; verify original sources again."}}:{});results.restored++;}catch{results.skipped++;}}
 if(input.restoreSchedules===true){
  const restored=new Set(s.listJobs().map(j=>JSON.stringify([j.accountId,j.blogId,j.cron,j.timezone,j.label])));
  for(const j of (Array.isArray(input.backup.jobs)?input.backup.jobs.slice(0,100):[])){try{const k=JSON.stringify([j.accountId,j.blogId,j.cron,j.timezone,j.label]);if(restored.has(k)){results.jobsSkipped++;continue;}s.createJob(j,false);restored.add(k);results.jobsRestored++;}catch{results.jobsSkipped++;}}
  const gens=new Set(jobs().map(j=>JSON.stringify([j.config.accountId,j.config.blogId,j.cron,j.timezone,j.items.filter(x=>x.status==='pending').map(x=>x.topic)])));
  for(const j of (Array.isArray(input.backup.generationJobs)?input.backup.generationJobs.slice(0,100):[])){try{if(!j.topics?.length){results.jobsSkipped++;continue;}const k=JSON.stringify([j.config.accountId,j.config.blogId,j.cron,j.timezone,j.topics]);if(gens.has(k)){results.jobsSkipped++;continue;}createGenerationJob({...j.config,brandSnapshot:j.config.brandSnapshot??null,topics:j.topics,cron:j.cron,timezone:j.timezone,confirm:true},false);gens.add(k);results.jobsRestored++;}catch{results.jobsSkipped++;}}
 }
 return results;}
module.exports={resumeBatch,createAutoBatch,seo,generateOne,createBatch,runBatch,batchList,cancelBatch,createGenerationJob,runGenerationJob,jobs,toggleJob,restore,stop,bulkPublish,backup,restoreDrafts};
