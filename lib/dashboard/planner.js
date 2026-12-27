'use strict';
const crypto=require('node:crypto'),s=require('./studio'),muse=require('./muse'),bulk=require('./bulk'),seo=require('./seo');
const STORE='content-plans',intents=['informational','commercial','transactional','navigational','unknown'],cadences=['daily','weekly','monthly'];
const scope=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId,key=s.contentKey;
function stored(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).filter(p=>scope(p,input));}
function raw(input){const p=stored(input).find(p=>p.id===input.id);if(!p)s.fail('Rencana tidak ditemukan pada blog ini.',404);return p;}
function date(value){
 if(typeof value!=='string'||!/^20\d\d-\d\d-\d\d$/.test(value))s.fail('Tanggal mulai harus YYYY-MM-DD (2000–2099).');
 const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==value)s.fail('Tanggal tidak valid.');return d;
}
function plannedAt(start,cadence,slot){
 const d=new Date(+start);
 if(cadence==='monthly'){const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+slot);const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,end));}
 else d.setUTCDate(d.getUTCDate()+slot*(cadence==='weekly'?7:1));
 return d.toISOString().slice(0,10);
}
function ideas(input){
 s.target(input.accountId,input.blogId);const seed=s.text(input.seed,160,'Keyword utama',true),language=input.language??require('./content-language').templateCode();
 if(!['id','en'].includes(language))s.fail('Pilih bahasa id atau en.');
 const templates=language==='id'?[
 ['Panduan lengkap tentang '+seed,seed,'informational'],['Apa itu '+seed+'?','apa itu '+seed,'informational'],['Cara memilih '+seed,'cara memilih '+seed,'commercial'],['Kesalahan umum terkait '+seed,'kesalahan '+seed,'informational'],['Tips menggunakan '+seed,'tips '+seed,'informational'],['Perbandingan pilihan '+seed,'perbandingan '+seed,'commercial'],['Biaya dan pertimbangan '+seed,'biaya '+seed,'commercial'],['Pertanyaan umum seputar '+seed,'faq '+seed,'informational']
 ]:[
 ['A complete guide to '+seed,seed,'informational'],['What is '+seed+'?','what is '+seed,'informational'],['How to choose '+seed,'how to choose '+seed,'commercial'],['Common mistakes with '+seed,seed+' mistakes','informational'],['Practical tips for '+seed,seed+' tips','informational'],['Comparing '+seed+' options',seed+' comparison','commercial'],['Costs and considerations for '+seed,seed+' cost','commercial'],['Frequently asked questions about '+seed,seed+' FAQs','informational']
 ];
 return{source:'local-template',verifiedSearchData:false,ideas:templates.map(([topic,keyword,intent],i)=>({topic,keyword,intent,role:i===0?'pillar':'support'}))};
}
function enrich(p,allArticles=s.listArticles(),allTasks=muse.list()){
 const articles=allArticles.filter(a=>scope(a,p)),tasks=allTasks.filter(t=>scope(t,p)&&t.planning?.planId===p.id);
 const items=p.items.map(i=>{
  const task=tasks.find(t=>t.planning.itemId===i.id);
  const matches=articles.filter(a=>key(a.title)===key(i.topic));
  const article=articles.find(a=>a.id===(task?.articleId||i.articleId))||(!task&&!i.articleId&&matches.length===1?matches[0]:null);
  const url=article?.remoteStatus==='published'?seo.safeUrl(article.remoteUrl):null;
  return{...i,taskId:task?.id||null,taskStatus:task?.status||null,articleId:article?.id||i.articleId||null,articleStatus:article?.status||null,articleTitle:article?.title||null,liveUrl:url||null,status:article?.remoteStatus==='published'?'published':article?.status==='uncertain'?'uncertain':article?'draft':task?task.status:'planned'};
 });
 const enriched=items.map(i=>({...i,linkSuggestions:items.filter(j=>j.id!==i.id&&(i.role==='pillar'||j.role==='pillar')).map(j=>({itemId:j.id,topic:j.topic,role:j.role,url:j.liveUrl,available:!!j.liveUrl}))}));
 return{...p,items:enriched,summary:{total:items.length,planned:items.filter(i=>i.status==='planned').length,drafts:items.filter(i=>i.status==='draft').length,published:items.filter(i=>i.status==='published').length,tasked:items.filter(i=>i.taskId).length}};
}
function get(input){return enrich(raw(input));}
function list(input){const plans=stored(input),articles=s.listArticles(),tasks=muse.list();return plans.map(p=>{const e=enrich(p,articles,tasks);return{id:p.id,name:p.name,niche:p.niche,startDate:p.startDate,cadence:p.cadence,perSlot:p.perSlot,updatedAt:p.updatedAt,summary:e.summary};}).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));}
function save(input){
 const plans=stored(input),old=input.id?raw(input):null,name=s.text(input.name,100,'Nama rencana',true),niche=s.text(input.niche,150,'Niche',true),notes=s.text(input.notes??'',2000,'Catatan'),start=date(input.startDate),cadence=input.cadence??'daily',perSlot=input.perSlot??1;
 if(!cadences.includes(cadence)||!Number.isInteger(perSlot)||perSlot<1||perSlot>5)s.fail('Frekuensi harus harian/mingguan/bulanan, 1–5 topik per periode.');
 if(!Array.isArray(input.items)||input.items.length<1||input.items.length>50)s.fail('Masukkan 1–50 topik dalam satu cluster.');
 if(!old&&plans.length>=100)s.fail('Maksimal 100 rencana per blog.',409);
 const taken=new Set(),seenTopic=new Set(),seenKeyword=new Set(),articleIds=new Set(),articles=s.listArticles().filter(a=>scope(a,input)),tasks=old?muse.list().filter(t=>scope(t,input)&&t.planning?.planId===old.id):[];
 const items=input.items.map((i,index)=>{
  if(!i||typeof i!=='object'||Array.isArray(i))s.fail('Topik tidak valid.');
  const topic=s.text(i.topic,250,'Topik',true),keyword=s.text(i.keyword??'',250,'Keyword')||topic,role=i.role,intent=i.intent??'unknown';
  if(!['pillar','support'].includes(role)||!intents.includes(intent)||/[\r\n\t]/.test(topic+keyword))s.fail('Role, intent atau topik tidak valid.');
  if(seenTopic.has(key(topic))||seenKeyword.has(key(keyword)))s.fail('Topik atau keyword utama duplikat dalam cluster.');seenTopic.add(key(topic));seenKeyword.add(key(keyword));
  const prev=old?.items.find(x=>i.id?x.id===i.id:key(x.topic)===key(topic));
  if(i.id&&!prev)s.fail('ID topik tidak ditemukan pada rencana ini.',404);
  if(prev&&taken.has(prev.id))s.fail('ID topik duplikat.');if(prev)taken.add(prev.id);
  const task=prev&&tasks.find(t=>t.planning.itemId===prev.id);
  if(task&&(prev.topic!==topic||prev.keyword!==keyword||prev.role!==role||prev.intent!==intent))s.fail('Topik yang sudah ditugaskan tidak dapat diubah; brief tugas sudah disimpan.',409);
  const articleId=i.articleId===undefined?prev?.articleId:i.articleId;
  if(articleId){if(!articles.some(a=>a.id===articleId)||articleIds.has(articleId))s.fail('Artikel tidak ditemukan di blog ini atau sudah terhubung ke topik lain.',404);if(task&&task.articleId!==articleId)s.fail('Artikel untuk tugas Muse ditentukan oleh hasil tugas.',409);articleIds.add(articleId);}
  return{id:prev?.id||crypto.randomUUID(),topic,keyword,role,intent,plannedDate:plannedAt(start,cadence,Math.floor(index/perSlot)),...(articleId?{articleId}:{})};
 });
 if(items[0].role!=='pillar'||items.filter(i=>i.role==='pillar').length!==1)s.fail('Pillar article harus menjadi topik pertama dan hanya satu per cluster.');
 if(tasks.some(t=>!items.some(i=>i.id===t.planning.itemId)))s.fail('Topik yang sudah ditugaskan tidak dapat dihapus dari rencana.',409);
 const p={id:old?.id||crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,name,niche,notes,startDate:input.startDate,cadence,perSlot,items,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
 s.write(STORE,[...s.read(STORE,[]).filter(x=>x.id!==p.id),p]);return enrich(p);
}
function remove(input){const p=raw(input);s.write(STORE,s.read(STORE,[]).filter(x=>x.id!==p.id));return{deleted:true,tasksPreserved:true,articlesPreserved:true};}
function dispatch(input){
 const p=get(input);if(input.itemIds!==undefined&&(!Array.isArray(input.itemIds)||!input.itemIds.length||input.itemIds.length>50||new Set(input.itemIds).size!==input.itemIds.length||input.itemIds.some(id=>!p.items.some(i=>i.id===id))))s.fail('Pilih ID topik unik dari rencana ini.');
 const selected=p.items.filter(i=>!input.itemIds||input.itemIds.includes(i.id)),candidates=selected.filter(i=>i.status==='planned'&&!i.taskId&&!i.articleId);
 const skipped=selected.filter(i=>!candidates.includes(i)).map(i=>({topic:i.topic,reason:'already-linked'}));
 if(!candidates.length)return{created:0,skipped};
 const preview=bulk.preview({...input,rows:candidates.map(i=>({topic:i.topic,keyword:i.keyword}))});
 const rows=preview.accepted.map(row=>{const i=candidates.find(i=>i.topic===row.topic);return{...row,planning:{planId:p.id,itemId:i.id,cluster:p.name,niche:p.niche,notes:p.notes,role:i.role,intent:i.intent,plannedDate:i.plannedDate,pillarTopic:p.items[0].topic,related:i.linkSuggestions.map(j=>({topic:j.topic,url:j.url}))}};});
 if(!rows.length)return{created:0,skipped:[...skipped,...preview.skipped]};
 const tasks=muse.create({...input,topics:rows.map(r=>r.topic)},{rows,groupId:crypto.randomUUID()});
 return{created:tasks.length,groupId:tasks[0].bulkId,tasks:tasks.map(t=>({id:t.id,topic:t.topic,planning:t.planning})),skipped:[...skipped,...preview.skipped]};
}
module.exports={ideas,list,get,save,remove,dispatch,intents,cadences};
