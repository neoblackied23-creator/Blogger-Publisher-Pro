'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const s=require('../dashboard/studio'),{BASE_DIR}=require('../multiconfig');
const protectedTools=new Set(['optimize_news_featured_image','transfer_authorized_news_video','create_draft','send_draft','publish_article','schedule_social_publication','publish_social_now','create_social_proposal']);
const active=new Set();
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
function fail(code,message){const e=new Error(message);e.studioError=true;e.status=409;e.toolCode=code;throw e;}
function keyName(tool,key,principal='legacy'){return 'mcp-idem-'+hash(JSON.stringify(principal==='legacy'?[tool,key]:[principal,tool,key]));}
function errorCode(e){
 if(e.toolCode)return e.toolCode;
 if(!e.studioError)return 'OPERATION_FAILED';
 if(/Akun tidak ditemukan/i.test(e.message))return 'ACCOUNT_NOT_FOUND';
 if(/Blog tidak terdaftar/i.test(e.message))return 'BLOG_NOT_FOUND';
 if(/Artikel tidak ditemukan/i.test(e.message))return 'ARTICLE_NOT_FOUND';
 if(/tidak pasti|belum diketahui|belum pasti|Periksa status artikel/i.test(e.message))return 'UNCERTAIN_PUBLISH';
 if(/duplikat|sudah pernah dikirim|Usulan serupa|sudah masuk antrean/i.test(e.message))return 'DUPLICATE_ARTICLE';
 return ({400:'INVALID_ARGUMENT',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',502:'UPSTREAM_ERROR',503:'UNAVAILABLE'})[e.status]||'OPERATION_FAILED';
}
function safeError(e){return {code:errorCode(e),message:e.studioError?e.message:'Operation failed. Check arguments, connection and server logs.'};}
async function execute(tool,args,handler,principal='legacy'){
 const {idempotencyKey:key,...payload}=args;
 if(!protectedTools.has(tool)||key===undefined)return handler(args);
 const name=keyName(tool,key,principal),digest=hash(JSON.stringify(canonical(payload)));
 const existing=s.read(name,null);
 if(existing){
  if(existing.digest!==digest)fail('IDEMPOTENCY_CONFLICT','Key sudah digunakan dengan argumen berbeda.');
  if(existing.state==='completed')return existing.result;
  if(existing.state==='failed')fail(existing.error.code,existing.error.message);
  if(active.has(name))fail('REQUEST_IN_PROGRESS','Permintaan sedang diproses; ulangi dengan key yang sama untuk membaca hasil.');
  fail('UNCERTAIN_PUBLISH','Permintaan sebelumnya terhenti. Periksa hasil sebelum mengirim ulang.');
 }
 const row={digest,tool,state:'pending',createdAt:new Date().toISOString()};
 // Reserve exclusively before executing; no remote retry after an ambiguous interruption.
 const dir=path.join(BASE_DIR,'studio');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const f=path.join(dir,name+'.json');
 let fd;
 try{fd=fs.openSync(f,'wx',0o600);}catch(e){if(e.code==='EEXIST')fail('REQUEST_IN_PROGRESS','Key telah direservasi; periksa kembali dengan key yang sama.');throw e;}
 try{fs.writeFileSync(fd,JSON.stringify(row));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 active.add(name);
 try{
  let result;
  try{result=await handler(payload);}catch(e){
   const error=safeError(e);
   // Upstream or internal failures may have reached the destination.
   if(!e.studioError||e.status>=500||error.code==='UNCERTAIN_PUBLISH'||(['send_draft','publish_article'].includes(tool)&&s.listArticles().some(a=>a.id===payload.id&&a.status==='uncertain')))error.code='UNCERTAIN_PUBLISH';
   s.write(name,{...row,state:'failed',error,finishedAt:new Date().toISOString()});
   fail(error.code,error.message);
  }
  s.write(name,{...row,state:'completed',result,finishedAt:new Date().toISOString()});
  return result;
 }finally{active.delete(name);}
}
function status({tool,idempotencyKey},principal='legacy'){
 const row=s.read(keyName(tool,idempotencyKey,principal),null);
 if(!row)return {state:'not-found'};
 return {tool,state:row.state==='pending'?(active.has(keyName(tool,idempotencyKey,principal))?'in-progress':'uncertain'):row.state,createdAt:row.createdAt,finishedAt:row.finishedAt,error:row.error};
}
module.exports={protectedTools,execute,status,safeError};
