'use strict';
const fs=require('node:fs'),path=require('node:path'),json=require('../sdk/json-store'),{BASE_DIR}=require('../multiconfig');
const arrayNames=new Set(['articles','jobs','longform-projects','longform-tasks','muse-tasks','generation-jobs','queue-failures','publish-job-runs','news-profiles','news-stories','news-reviews','news-media-checks','news-media-schedules','news-automation','activity','blogger-sync','blog-domains','remote-link-index','social-calendar','native-publications','social-dispatch','facebook-personal-tasks','muse-social-proposals','batches','research-dossiers','media-assets','blog-profiles','editorial-presets','search-console-bindings','search-console-reports','search-console-inspections']);
const objectNames=new Set(['ai','blogger-web-oauth','mcp-access','news-youtube-settings','article-format','news-editorial-policy']);
const retained=['articles','longform-projects'];
function inspect(base=BASE_DIR){
 const issues=[],limit=1000,maxBytes=128*1024*1024;let scanned=0,attempted=0,bytes=0,complete=true;
 function issue(store,code,previousAvailable=false){issues.push({store,code,previousAvailable});}
 function check(file,label,kind='any',required=false,previous=false){
  if(attempted++>=limit||bytes>=maxBytes){complete=false;return;}
  let stat;try{stat=fs.lstatSync(file);}catch(e){if(e.code!=='ENOENT')issue(label,'READ');else if(required)issue(label,'MISSING',previous);return;}
  scanned++;if(!stat.isFile()||stat.isSymbolicLink()){issue(label,'FILE');return;}if(bytes+stat.size>maxBytes){complete=false;return;}bytes+=stat.size;
  try{const r=json.load(file,kind);if(label.endsWith('.previous'))json.validate(r.value,path.join(studio,label.slice(0,-9)+'.json'),'array');}catch(e){issue(label,e.code?.replace(/^BP_DATA_/,'')||'READ',previous);}
 }
 function listing(dir){try{const st=fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink()){issue('storage-directory','FILE');return [];}return fs.readdirSync(dir,{withFileTypes:true});}catch(e){if(e.code!=='ENOENT')issue('storage-directory','READ');return [];}}
 for(const [name,kind] of [['config.json','object'],['dashboard-admin.json','object'],['schedules.json','array']])check(path.join(base,name),name,kind);
 const studio=path.join(base,'studio'),entries=listing(studio);
 const previous=new Map();
 for(const stem of retained){
  const file=path.join(studio,stem+'.json.previous');if(!fs.existsSync(file))continue;
  const start=issues.length;check(file,stem+'.previous','array');previous.set(stem,issues.length===start&&complete);
 }
 for(const d of entries){
  if(attempted>=limit){complete=false;break;}
  if(d.name.endsWith('.store.lock')){issue('studio-store','LOCK_PRESENT');continue;}
  if(!/^[a-zA-Z0-9_-]+\.json$/.test(d.name))continue;
  const stem=d.name.slice(0,-5);check(path.join(studio,d.name),stem,arrayNames.has(stem)?'array':objectNames.has(stem)?'object':'any',false,previous.get(stem)===true);
 }
 for(const [stem,valid] of previous)if(!entries.some(d=>d.name===stem+'.json'))issue(stem,'MISSING',valid);
 const accounts=path.join(base,'accounts');
 for(const d of listing(accounts)){if(attempted>=limit){complete=false;break;}if(!d.isDirectory()||d.isSymbolicLink())continue;
  for(const [name,kind] of [['credentials.json','object'],['blogs.json','array'],['search-console.json','object']])check(path.join(accounts,d.name,name),'account/'+name,kind);
 }
 return {status:issues.length?'review-required':complete?'healthy':'partial',filesChecked:scanned,bytesChecked:bytes,complete,issues,readOnly:true,automaticRestore:false,note:'Validasi sintaks dan struktur dasar; bukan validasi seluruh hubungan data. Lock aktif dapat muncul saat operasi berjalan.'};
}
module.exports={inspect};
