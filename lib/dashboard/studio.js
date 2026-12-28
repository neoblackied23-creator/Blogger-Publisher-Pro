'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {google}=require('googleapis'), {marked}=require('marked'), cron=require('node-cron');
const {BASE_DIR,listAccounts,getAccountBlogs,getAccountCredentials}=require('../multiconfig');
const {buildAuthClient}=require('../api/helpers/auth-client');
const sanitize=require('sanitize-html');
const dir=path.join(BASE_DIR,'studio');
function renderMarkdown(body){return sanitize(marked(body),{allowedTags:[...sanitize.defaults.allowedTags,'img','h1','h2','h3','h4','h5','h6','table','thead','tbody','tr','th','td','del'],allowedAttributes:{a:['href','title','rel'],img:['src','alt','title'],th:['align'],td:['align'],code:['class']},allowedSchemes:['http','https','mailto'],allowProtocolRelative:false});}
function read(name,fallback){const p=path.join(dir,name+'.json');try{return JSON.parse(fs.readFileSync(p,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
function write(name,value){fs.mkdirSync(dir,{recursive:true,mode:0o700});const p=path.join(dir,name+'.json'), tmp=p+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(tmp,p);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
function fail(message,status=400){const e=new Error(message);e.status=status;e.studioError=true;throw e;}
function text(value,max,field,required=false){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))fail(field+' tidak valid.');return value.trim();}
function contentKey(v){return String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();}
function hasTitle(input,title){return listArticles().some(a=>a.accountId===input.accountId&&a.blogId===input.blogId&&contentKey(a.title)===contentKey(title));}
function target(accountId,blogId){if(typeof accountId!=='string'||!listAccounts().includes(accountId))fail('Akun tidak ditemukan.',404);const c=getAccountCredentials(accountId);if(!c?.tokens?.refresh_token)fail('Akun belum terotorisasi.',409);if(typeof blogId!=='string'||!getAccountBlogs(accountId).some(b=>String(b.blogId)===blogId))fail('Blog tidak terdaftar pada akun ini.',404);return c;}
function blogger(accountId,blogId){return google.blogger({version:'v3',auth:buildAuthClient(accountId,target(accountId,blogId))});}
const listArticles=()=>read('articles',[]);
function getArticle(id){const a=listArticles().find(a=>a.id===id);if(!a)fail('Artikel tidak ditemukan.',404);return a;}
const active=new Set();
function upsert(a){const items=listArticles();const i=items.findIndex(x=>x.id===a.id);if(i<0)items.push(a);else items[i]=a;write('articles',items);return a;}
function saveArticle(input,id,meta={}){const old=id?getArticle(id):null;if(old?.status==='uncertain')fail('Periksa status artikel di Blogger sebelum mengubah atau mengirim ulang.',409);if(old&&active.has(id))fail('Artikel sedang diproses.',409);if(old&&(input.accountId!==old.accountId||input.blogId!==old.blogId))fail('Target artikel tidak boleh diubah. Buat artikel baru.');target(input.accountId,input.blogId);const title=text(input.title,250,'Judul',true),body=text(input.body,100000,'Isi artikel',true);const labels=Array.isArray(input.labels)?input.labels.map(x=>text(x,100,'Label',true)).slice(0,20):[];return upsert({...old,...require('./article-metadata').normalize(input,old||{}),...(!old&&meta.source==='mcp'?{source:'mcp',...(meta.sourceTaskId?{sourceTaskId:meta.sourceTaskId}:{})}:{}),...(!old&&meta.rewriteVersionId?{rewriteVersionId:meta.rewriteVersionId}:{}),...(!old&&meta.campaignId?{campaignId:meta.campaignId}:{}),id:old?.id||crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,title,body,labels,description:text(input.description||'',160,'Deskripsi'),status:old?.status==='queued'?'queued':old?.remoteId?'edited':'draft',createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()});}
function log(action,status,details={}){const entries=read('activity',[]);entries.unshift({at:new Date().toISOString(),action,status,...details});write('activity',entries.slice(0,500));}
function queueArticle(id,queued=true){const a=getArticle(id);if(active.has(id))fail('Artikel sedang diproses.',409);if(a.status==='uncertain')fail('Periksa artikel di Blogger sebelum mengantrekannya kembali.',409);if(a.status==='published'||a.remoteId&&a.remoteStatus==='published')fail('Artikel yang sudah tayang tidak dapat dimasukkan ke antrean.');target(a.accountId,a.blogId);return upsert({...a,status:queued?'queued':'draft',updatedAt:new Date().toISOString()});}
async function publishArticle(id,mode='draft',clientFactory=blogger){if(!['draft','published'].includes(mode))fail('Mode publikasi tidak valid.');if(active.has(id))fail('Artikel sedang diproses.',409);active.add(id);let a;
try{a=getArticle(id);if(a.status==='uncertain')fail('Status pengiriman tidak pasti. Periksa Blogger sebelum mencoba kembali.',409);if(a.remoteStatus==='published'&&mode==='draft')fail('Artikel sudah tayang; tidak dapat dikembalikan menjadi draft melalui Studio.',409);let client;try{client=clientFactory(a.accountId,a.blogId);}catch(e){e.beforeProviderWrite=true;throw e;}const body={title:a.title,content:renderMarkdown(a.body),labels:a.labels};let result;
if(!a.remoteId){upsert({...a,status:'uncertain',updatedAt:new Date().toISOString()});try{result=await client.posts.insert({blogId:a.blogId,isDraft:mode==='draft',requestBody:body},{retry:false});}catch(e){const code=e.response?.status;if([400,401,403,404,422].includes(code))upsert(a);else log('publish','uncertain',{articleId:id,accountId:a.accountId,blogId:a.blogId});throw e;}if(!result?.data?.id){fail('Blogger tidak memberikan ID. Periksa hasilnya secara manual.',409);}a=upsert({...a,remoteId:String(result.data.id),remoteStatus:mode,remoteUrl:result.data.url||'',status:mode==='draft'?'remote-draft':'published',updatedAt:new Date().toISOString()});}
else {upsert({...a,status:'uncertain',updatedAt:new Date().toISOString()});result=await client.posts.patch({blogId:a.blogId,postId:a.remoteId,requestBody:body},{retry:false});if(String(result?.data?.id)!==a.remoteId||result.data.blog?.id&&String(result.data.blog.id)!==a.blogId)fail('Respons Blogger tidak cocok dengan artikel remote.',409);if(mode==='published'&&a.remoteStatus!=='published'){result=await client.posts.publish({blogId:a.blogId,postId:a.remoteId},{retry:false});if(String(result?.data?.id)!==a.remoteId||result.data.blog?.id&&String(result.data.blog.id)!==a.blogId)fail('Respons publikasi tidak cocok dengan artikel remote.',409);}a=upsert({...a,remoteStatus:mode,remoteUrl:result.data.url||a.remoteUrl||'',status:mode==='draft'?'remote-draft':'published',updatedAt:new Date().toISOString()});}
log('publish','success',{articleId:id,accountId:a.accountId,blogId:a.blogId,mode});return a;
}catch(e){if(a)log('publish','failed',{articleId:id,accountId:a.accountId,blogId:a.blogId});throw e;}finally{active.delete(id);}}
async function remotePosts(accountId,blogId,pageToken){const c=blogger(accountId,blogId);const r=await c.posts.list({blogId,view:'ADMIN',status:['live','draft','scheduled'],fetchBodies:false,maxResults:30,pageToken:pageToken||undefined});return{posts:(r.data.items||[]).map(p=>({id:p.id,title:p.title,status:p.status,url:p.url,published:p.published,updated:p.updated})),nextPageToken:r.data.nextPageToken||''};}
async function importRemote(accountId,blogId,postId,clientFactory=blogger){
 target(accountId,blogId);text(postId,250,'Post ID',true);
 const existing=listArticles().find(a=>a.accountId===accountId&&a.blogId===blogId&&a.remoteId===postId);if(existing)return existing;
 const c=clientFactory(accountId,blogId),r=await c.posts.get({blogId,postId,view:'ADMIN'}),post=r.data;
 if(String(post.id)!==postId||post.blog?.id&&String(post.blog.id)!==blogId)fail('Post ID tidak cocok.',409);
 const state=String(post.status||'').toLowerCase();
 if(!['live','draft'].includes(state))fail('Impor mendukung post LIVE atau DRAFT. Artikel terjadwal tetap dikelola di Blogger.');
 const concurrent=listArticles().find(a=>a.accountId===accountId&&a.blogId===blogId&&a.remoteId===postId);if(concurrent)return concurrent;
 const markdown=new (require('turndown'))({headingStyle:'atx'}).turndown(post.content||'');
 const a=saveArticle({accountId,blogId,title:post.title||'Untitled',body:markdown||' ',labels:post.labels||[],description:''});
 return upsert({...a,remoteId:postId,remoteStatus:state==='live'?'published':'draft',remoteUrl:post.url||'',status:state==='live'?'published':'remote-draft'});
}
async function recoverArticle(id,postId,clientFactory=blogger){
 if(active.has(id))fail('Artikel sedang diproses.',409);
 active.add(id);
 try{
  const a=getArticle(id);if(a.status!=='uncertain')fail('Artikel tidak memerlukan pemulihan.',409);
  postId=text(postId,250,'Post ID',true);if(a.remoteId&&a.remoteId!==postId)fail('Post ID remote tidak boleh diganti.',409);target(a.accountId,a.blogId);
  const r=await clientFactory(a.accountId,a.blogId).posts.get({blogId:a.blogId,postId,view:'ADMIN'}),p=r.data;
  if(String(p.id)!==postId||String(p.blog?.id)!==a.blogId||!a.remoteId&&p.title!==a.title)fail('Post ID, blog, atau judul tidak cocok.',409);
  const state=String(p.status||'').toLowerCase();if(!['live','draft'].includes(state))fail('Status Blogger bukan LIVE atau DRAFT.',409);
  if(listArticles().some(x=>x.id!==id&&x.accountId===a.accountId&&x.blogId===a.blogId&&x.remoteId===postId))fail('Post tersebut sudah terhubung ke artikel lain.',409);
  const changed=!!a.remoteId&&(p.title!==a.title||p.content!==renderMarkdown(a.body));
  const recovered=upsert({...a,remoteId:postId,remoteStatus:state==='live'?'published':'draft',remoteUrl:p.url||'',status:changed?'edited':state==='live'?'published':'remote-draft',updatedAt:new Date().toISOString()});
  log('recover','success',{articleId:id,accountId:a.accountId,blogId:a.blogId});return recovered;
 }finally{active.delete(id);}
}
const tasks=new Map(), running=new Set();
const listJobs=()=>read('jobs',[]);
function startJob(job){if(tasks.has(job.id))tasks.get(job.id).destroy();tasks.delete(job.id);if(!job.enabled)return;const task=cron.schedule(job.cron,async()=>{const key=job.accountId+'|'+job.blogId;if(running.has(key))return;running.add(key);let a;try{a=listArticles().filter(x=>x.accountId===job.accountId&&x.blogId===job.blogId&&x.status==='queued'&&(!x.scheduledAt||Date.parse(x.scheduledAt)<=Date.now())&&require('./queue-safety').eligible(x)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt))[0];if(!a){log('schedule','skipped',{jobId:job.id,accountId:job.accountId,blogId:job.blogId});return;}await publishArticle(a.id,'published');require('./queue-safety').clear(a.id);}catch(e){if(a)require('./queue-safety').record(a,e);log('schedule','failed',{jobId:job.id,accountId:job.accountId,blogId:job.blogId});}finally{running.delete(key);}},{timezone:job.timezone,noOverlap:true});tasks.set(job.id,task);}
function createJob(input,enabled=true){target(input.accountId,input.blogId);const expr=text(input.cron,100,'Cron',true);if(expr.trim().split(/\s+/).length!==5||!cron.validate(expr))fail('Gunakan cron 5 kolom (menit, jam, tanggal, bulan, hari).');const timezone=text(input.timezone||'Asia/Jakarta',80,'Zona waktu',true);try{new Intl.DateTimeFormat('id',{timeZone:timezone});}catch{fail('Zona waktu tidak valid.');}const jobs=listJobs();const job={id:crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,cron:expr,timezone,label:text(input.label||'',100,'Nama jadwal'),enabled:enabled===true,createdAt:new Date().toISOString()};jobs.push(job);write('jobs',jobs);startJob(job);return job;}
function changeJob(id,enabled){const jobs=listJobs(),job=jobs.find(j=>j.id===id);if(!job)fail('Jadwal tidak ditemukan.',404);if(typeof enabled!=='boolean')fail('Status jadwal tidak valid.');job.enabled=enabled;write('jobs',jobs);startJob(job);return job;}
function restoreJobs(){for(const job of listJobs())try{if(job.enabled)startJob(job);}catch{log('schedule','failed',{jobId:job.id});}}
function stopJobs(){for(const task of tasks.values())task.destroy();tasks.clear();}
function metrics(){const articles=listArticles(), activity=read('activity',[]);return{total:articles.length,draft:articles.filter(a=>['draft','edited','remote-draft'].includes(a.status)).length,queued:articles.filter(a=>a.status==='queued').length,published:articles.filter(a=>a.status==='published').length,uncertain:articles.filter(a=>a.status==='uncertain').length,jobs:listJobs().length,activity:activity.slice(0,80)};}
module.exports={contentKey,hasTitle,renderMarkdown,read,write,fail,text,target,blogger,listArticles,getArticle,saveArticle,queueArticle,publishArticle,remotePosts,importRemote,recoverArticle,listJobs,createJob,changeJob,restoreJobs,stopJobs,metrics,log};
