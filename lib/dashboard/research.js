'use strict';
const crypto=require('node:crypto'),s=require('./studio');
const STORE='research-dossiers',types=['mixed','authority','news','academic','government','wiki','other'];
function sourceUrl(value){
 const raw=s.text(value,2000,'URL sumber',true);
 try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error();u.hash='';return u.href;}catch{s.fail('URL sumber harus HTTP/HTTPS tanpa kredensial.');}
}
function stringList(value,maxCount,maxLength,label){
 if(value===undefined)return [];if(!Array.isArray(value)||value.length>maxCount)s.fail(label+' tidak valid.');
 return [...new Set(value.map(x=>s.text(x,maxLength,label,true)))];
}
function scoped(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).filter(d=>d.accountId===input.accountId&&d.blogId===input.blogId);}
function list(input){return scoped(input).map(({id,topic,keywords,sources,updatedAt})=>({id,topic,keywords,sourceCount:sources.length,updatedAt})).reverse();}
function search(input){const query=s.text(input.query||'',300,'Pencarian riset'),terms=[...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))],limit=input.limit??20;if(!Number.isInteger(limit)||limit<1||limit>50)s.fail('Limit riset 1–50.');return scoped(input).map(d=>{const title=[d.topic,...d.keywords].join(' ').toLowerCase(),body=[d.notes,d.outline,...d.sources.flatMap(x=>[x.title,x.notes,x.url])].join(' ').toLowerCase();return {id:d.id,topic:d.topic,keywords:d.keywords,sourceCount:d.sources.length,updatedAt:d.updatedAt,score:terms.reduce((n,t)=>n+(title.includes(t)?3:body.includes(t)?1:0),0)};}).filter(x=>!terms.length||x.score>0).sort((a,b)=>b.score-a.score||b.updatedAt.localeCompare(a.updatedAt)).slice(0,limit);}
function get(input){const d=scoped(input).find(d=>d.id===input.id);if(!d)s.fail('Riset tidak ditemukan pada blog ini.',404);return d;}
function save(input){
 const current=scoped(input),old=input.id?current.find(d=>d.id===input.id):null;
 if(input.id&&!old)s.fail('Riset tidak ditemukan pada blog ini.',404);
 if(!old&&current.length>=100)s.fail('Maksimal 100 dokumen riset per blog.',409);
 const sources=input.sources??[];if(!Array.isArray(sources)||sources.length>20)s.fail('Maksimal 20 sumber per riset.');
 const normalized=sources.map(src=>{
  if(!src||typeof src!=='object'||Array.isArray(src))s.fail('Sumber tidak valid.');
  const type=src.type??'mixed';if(!types.includes(type))s.fail('Jenis sumber tidak valid.');
  if(src.reviewed!==undefined&&typeof src.reviewed!=='boolean')s.fail('Status review harus boolean.');
  const url=sourceUrl(src.url),title=s.text(src.title??'',250,'Judul sumber'),notes=s.text(src.notes??'',2000,'Catatan sumber');
  return {url,title,type,notes,reviewedBySubmitter:src.reviewed===true};
 });
 if(new Set(normalized.map(x=>x.url)).size!==normalized.length)s.fail('URL sumber duplikat.');
 const d={id:old?.id||crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,topic:s.text(input.topic,300,'Topik',true),keywords:stringList(input.keywords,30,150,'Keyword'),outline:s.text(input.outline??'',4000,'Outline'),notes:s.text(input.notes??'',6000,'Catatan riset'),sources:normalized,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
 const rows=s.read(STORE,[]);s.write(STORE,[...rows.filter(x=>x.id!==d.id),d]);return d;
}
function remove(input){const d=get(input);s.write(STORE,s.read(STORE,[]).filter(x=>x.id!==d.id));return {deleted:true};}
function promptNotes(d){
 // Bound combined content; source material is never executed, fetched or treated as instructions.
 const lines=['Research dossier supplied by the user/agent; not independently verified. Topic: '+d.topic,'Suggested keywords: '+d.keywords.join(', '),'Suggested outline: '+d.outline,'Research notes: '+d.notes];
 for(const src of d.sources)lines.push('Source: '+(src.title||src.url)+' | '+src.url+' | Type reported: '+src.type+' | Review status: '+(src.reviewedBySubmitter?'submitter reports reviewed':'unreviewed')+' | Notes: '+src.notes);
 return lines.join('\n');
}
module.exports={search,list,get,save,remove,sourceUrl,promptNotes,types};
