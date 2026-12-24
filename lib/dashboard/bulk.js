'use strict';
const crypto=require('node:crypto'),s=require('./studio'),editorial=require('./editorial'),muse=require('./muse'),automation=require('./automation'),providers=require('./providers');
const MAX=100;
const scope=(r,input)=>r.accountId===input.accountId&&r.blogId===input.blogId;
const key=s.contentKey;
// Strict CSV with quoted fields, escaped quotes, CRLF and optional UTF-8 BOM.
// Require an explicit header to avoid silently treating data as column metadata.
function csv(text){
 const lines=[];let row=[],cell='',quoted=false,closed=false;
 const field=()=>{row.push(cell);cell='';closed=false;};
 const end=()=>{field();if(row.some(v=>v.trim()))lines.push(row);row=[];};
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
  if(c===','){field();continue;}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;end();continue;}
  if(closed)s.fail('CSV: karakter setelah tanda kutip penutup tidak valid.');
  if(c==='"'){if(cell)s.fail('CSV: tanda kutip tidak valid.');quoted=true;}else cell+=c;
 }
 if(quoted)s.fail('CSV: tanda kutip belum ditutup.');end();
 const header=lines.shift()?.map(x=>x.trim().toLowerCase())||[];
 if(!['topic','topik','judul'].includes(header[0])||header.length>2||header.length===2&&!['keyword','kata kunci'].includes(header[1]))s.fail('Header CSV harus topic atau topic,keyword.');
 return lines.map(row=>{if(row.length!==header.length)s.fail('Jumlah kolom CSV tidak sesuai header.');return{topic:row[0],keyword:row[1]};});
}
function rows(input){
 let data=input.rows;
 if(data!==undefined&&input.content!==undefined)s.fail('Pilih satu sumber: rows atau content.');
 if(data===undefined){const raw=s.text(input.content,100000,'Daftar topik',true).replace(/^\uFEFF/,'');if(input.format==='csv')data=csv(raw);else if(input.format==='txt')data=raw.split(/\r\n?|\n/).filter(t=>t.trim()).map(topic=>({topic}));else s.fail('Format harus txt atau csv.');}
 if(!Array.isArray(data)||!data.length||data.length>MAX)s.fail('Masukkan 1–100 topik per batch.');
 return data.map(r=>{if(!r||typeof r!=='object'||Array.isArray(r))s.fail('Baris topik tidak valid.');const topic=s.text(r.topic,250,'Topik',true),keyword=s.text(r.keyword??'',250,'Keyword')||topic;if(/[\r\n\t]/.test(topic+keyword))s.fail('Topik dan keyword harus satu baris.');return{topic,keyword};});
}
function preview(input){
 s.target(input.accountId,input.blogId);if(input.researchId)s.fail('Gunakan brief atau preset untuk batch; dokumen riset khusus tersedia pada AI Writer.');
 const settings=editorial.resolve(input),data=rows(input),prior=new Set();
 for(const a of s.listArticles().filter(r=>scope(r,input)))prior.add(key(a.title));
 for(const t of muse.list().filter(r=>scope(r,input)&&r.status!=='cancelled')){prior.add(key(t.topic));if(t.editorialTitle)prior.add(key(t.editorialTitle));}
 for(const b of automation.batchList().filter(r=>scope(r.config,input)))for(const i of b.items){if(i.status==='pending'&&['cancelled','interrupted'].includes(b.status))continue;prior.add(key(i.topic));if(i.expectedTitle)prior.add(key(i.expectedTitle));}
 for(const b of automation.jobs().filter(r=>scope(r.config,input)))for(const i of b.items)prior.add(key(i.topic));
 const seen=new Set(),accepted=[],skipped=[];
 for(const row of data){
  const brief=editorial.prepare({...settings,...row}),keys=[key(row.topic),key(brief.title)];
  const reason=keys.some(k=>seen.has(k))?'duplicate-in-input':keys.some(k=>prior.has(k))?'existing-local-work':'';
  for(const k of keys)seen.add(k);
  if(reason)skipped.push({...row,reason});else accepted.push({...row,expectedTitle:brief.title});
 }
 return{accepted,skipped,total:data.length,settings:{language:settings.language,tone:settings.tone,words:settings.words}};
}
function start(input,launch=true,meta={}){
 if(!['muse','gemini','openai','anthropic','custom'].includes(input.provider))s.fail('Provider tidak valid.');
 const p=preview(input);if(!p.accepted.length)return{created:false,...p};
 const groupId=crypto.randomUUID(),config={...editorial.resolve(input),queue:false,image:false};
 if(input.provider==='muse'){
  const tasks=muse.create({...config,topics:p.accepted.map(r=>r.topic)},{rows:p.accepted,groupId,...(meta.campaignId?{campaignId:meta.campaignId}:{})});
  return{created:true,id:groupId,provider:'muse',count:tasks.length,skipped:p.skipped};
 }
 const cfg=providers.aiSettings()[input.provider];if(!cfg?.model||input.provider!=='custom'&&!cfg.hasKey)s.fail('Konfigurasi provider AI belum tersedia.');
 // Existing worker, same cancellation/restart protections. Explicit confirmation is provider-use consent only.
 const batch=automation.createBatch({...config,topics:p.accepted.map(r=>r.topic)},launch,{rows:p.accepted,groupId,...(meta.campaignId?{campaignId:meta.campaignId}:{})});
 return{created:true,id:groupId,provider:input.provider,count:batch.items.length,skipped:p.skipped};
}
function list(input){
 s.target(input.accountId,input.blogId);const groups=new Map();
 for(const t of muse.list().filter(r=>r.bulkId&&scope(r,input))){if(!groups.has(t.bulkId))groups.set(t.bulkId,{id:t.bulkId,provider:'muse',createdAt:t.createdAt,items:[]});groups.get(t.bulkId).items.push({topic:t.topic,keyword:t.keyword,status:t.status,articleId:t.articleId,taskId:t.id});}
 for(const b of automation.batchList().filter(r=>r.bulkId&&scope(r.config,input)))groups.set(b.bulkId,{id:b.bulkId,provider:b.config.provider,createdAt:b.createdAt,status:b.status,workerId:b.id,items:b.items.map(i=>({...i,status:i.status==='pending'&&b.status!=='running'?'not-run':i.status}))});
 const articles=new Map(s.listArticles().filter(a=>scope(a,input)).map(a=>[a.id,a]));
 return [...groups.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(g=>({...g,items:g.items.map(i=>({...i,articleStatus:articles.get(i.articleId)?.status,title:articles.get(i.articleId)?.title}))}));
}
function queue(input){
 if(input.confirm!==true)s.fail('Konfirmasi penggunaan jadwal publikasi diperlukan.');
 const g=list(input).find(g=>g.id===input.id);if(!g)s.fail('Batch tidak ditemukan pada blog ini.',404);
 if(!s.listJobs().some(j=>scope(j,input)&&j.enabled))s.fail('Aktifkan jadwal posting untuk blog ini terlebih dahulu.',409);
 const results=[];
 for(const i of g.items){if(!['done','completed'].includes(i.status)||!i.articleId)continue;
  if(i.warning){results.push({id:i.articleId,status:'needs-review'});continue;}
  if(!['draft','edited','remote-draft','queued'].includes(i.articleStatus)){results.push({id:i.articleId,status:'skipped'});continue;}
  try{results.push({id:i.articleId,status:i.articleStatus==='queued'?'queued':s.queueArticle(i.articleId,true).status});}catch{results.push({id:i.articleId,status:'failed'});}
 }
 return{results};
}
module.exports={preview,start,list,queue};
