'use strict';
// JSON compatibility is deliberate: existing RC files remain authoritative.
const fs=require('node:fs'),path=require('node:path'),{acquire,atomicWrite}=require('./process-lock');
function error(file,code='CORRUPT',status=409){
 const e=new Error('Penyimpanan '+path.basename(file)+' bermasalah ('+code+'). Data tidak ditimpa; periksa integritas/backup offline.');
 e.code='BP_DATA_'+code;e.status=status;e.studioError=true;return e;
}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function shape(v,kind){return kind==='array'?Array.isArray(v):kind==='object'?object(v):kind==='nullable-object'?v===null||object(v):Array.isArray(v)||object(v)||v===null;}
function validate(v,file,kind='any'){
 if(!shape(v,kind))throw error(file,'SHAPE');
 // Minimum record identity, compatible with legacy rows (additional metadata is optional).
 if(['articles.json','longform-projects.json','jobs.json','schedules.json'].includes(path.basename(file))){
  if(!Array.isArray(v))throw error(file,'SHAPE');
  const ids=new Set();
  for(const r of v){if(!object(r)||typeof r.id!=='string'||!r.id||ids.has(r.id))throw error(file,'RECORD');ids.add(r.id);
   if(path.basename(file)==='longform-projects.json'&&(!Array.isArray(r.chapters)||!Number.isInteger(r.revision)))throw error(file,'RECORD');
  }
 }
 return v;
}
function kindOf(v){return Array.isArray(v)?'array':object(v)?'object':v===null?'nullable-object':'any';}
function load(file,kind='any'){
 let raw;try{const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink())throw error(file,'FILE');raw=fs.readFileSync(file,'utf8');}catch(e){if(e.code==='ENOENT')return null;if(e.studioError)throw e;throw error(file,'READ',503);}
 let value;try{value=JSON.parse(raw);}catch{throw error(file,'CORRUPT');}
 return {raw,value:validate(value,file,kind)};
}
function previous(file){return file+'.previous';}
function current(file,kind,keepPrevious){
 const old=load(file,kind);
 if(!old&&keepPrevious&&fs.existsSync(previous(file)))throw error(file,'MISSING');
 return old;
}
function read(file,fallback,opts={}){
 return current(file,opts.kind||kindOf(fallback),opts.keepPrevious)?.value??fallback; // null fallback stays null
}
function update(file,fallback,fn,opts={}){
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 let release;try{release=acquire(file+'.store.lock');}catch(e){if(e.code==='BP_LOCKED')e.studioError=true;throw e;}
 try{
  const kind=opts.kind||kindOf(fallback),old=current(file,kind,opts.keepPrevious),next=fn(old?old.value:fallback);
  if(next===undefined)return old?old.value:fallback; // explicit no-op
  validate(next,file,kind);const raw=JSON.stringify(next,null,2);
  if(raw===old?.raw)return next;
  // Preserve a prior known-valid generation before replacing the live source.
  // Never promote it automatically: stale publication state may cause duplicates.
  if(opts.keepPrevious&&old)atomicWrite(previous(file),old.raw);
  atomicWrite(file,raw);
  return next;
 }finally{release();}
}
function write(file,value,opts={}){
 return update(file,value,()=>value,{...opts,kind:opts.kind||(Array.isArray(value)?'array':'nullable-object')});
}
module.exports={read,write,update,load,previous,validate,kindOf};
