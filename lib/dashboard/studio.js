'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {google}=require('googleapis'), {marked}=require('marked'), cron=require('node-cron');
const {BASE_DIR,listAccounts,getAccountBlogs,getAccountCredentials}=require('../multiconfig');
const {buildAuthClient}=require('../api/helpers/auth-client');
const sanitize=require('sanitize-html');
const dir=path.join(BASE_DIR,'studio');
function renderMarkdown(body){return sanitize(marked(body),{allowedTags:[...sanitize.defaults.allowedTags,'img','h1','h2','h3','h4','h5','h6','table','thead','tbody','tr','th','td','del'],allowedAttributes:{a:['href','title','rel'],img:['src','alt','title'],th:['align'],td:['align'],code:['class']},allowedSchemes:['http','https','mailto'],allowProtocolRelative:false});}
function renderArticle(article,{hero=false}={}){const r=require('./article-render').normalize(renderMarkdown(article.body),article,{hero});if(hero&&r.html.trim()){const formatting=require('./article-format'),f=formatting.render(r.html,formatting.effective(article));r.html=f.html;r.changes.articleFormatting=f.changes;const media=require('./news-media').render(article);r.html+=media.html;if(media.schema)r.html+='\n'+require('./article-faq').script(media.schema);if(article.newsMedia)r.changes.newsMedia={videoSchema:!!media.schema};}if(article.faqSchemaEnabled===true&&r.html.trim()){const faq=require('./article-faq'),f=faq.extract(r.html);r.changes.faqSchema=f.valid?'included':'invalid-skipped';if(f.valid)r.html+='\n'+faq.script(f.schema);}return r;}
const storage=require('../sdk/json-store');
const retained=new Set(['articles','longform-projects']);
function file(name){if(typeof name!=='string'||! /^[a-zA-Z0-9_-]+$/.test(name))fail('Nama penyimpanan tidak valid.');return path.join(dir,name+'.json');}
function options(name){return {keepPrevious:retained.has(name),...(['articles','longform-projects','jobs','muse-tasks','generation-jobs','batches','queue-failures','publish-job-runs','news-profiles','news-stories','news-reviews','news-media-checks','news-media-schedules','news-automation','blog-domains','remote-link-index','blogger-sync'].includes(name)?{kind:'array'}:['mcp-access','news-youtube-settings','article-format','news-editorial-policy'].includes(name)?{kind:'object'}:{})};}
function read(name,fallback){return storage.read(file(name),fallback,options(name));}
function write(name,value){return storage.write(file(name),value,options(name));}
function mutate(name,fallback,fn){return storage.update(file(name),fallback,fn,options(name));}
function fail(message,status=400){const e=new Error(message);e.status=status;e.studioError=true;throw e;}
function text(value,max,field,required=false){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))fail(field+' tidak valid.');return value.trim();}
function contentKey(v){return String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();}
function hasTitle(input,title){return listArticles().some(a=>a.accountId===input.accountId&&a.blogId===input.blogId&&contentKey(a.title)===contentKey(title));}
function target(accountId,blogId){if(typeof accountId!=='string'||!listAccounts().includes(accountId))fail('Akun tidak ditemukan.',404);const c=getAccountCredentials(accountId);if(!c?.tokens?.refresh_token)fail('Akun belum terotorisasi.',409);if(typeof blogId!=='string'||Array.isArray(c.selectedBlogIds)&&!c.selectedBlogIds.includes(blogId)||!getAccountBlogs(accountId).some(b=>String(b.blogId)===blogId))fail('Blog tidak terdaftar pada akun ini.',404);return c;}
function blogger(accountId,blogId){return google.blogger({version:'v3',auth:buildAuthClient(accountId,target(accountId,blogId))});}
const listArticles=()=>read('articles',[]);
function getArticle(id){const a=listArticles().find(a=>a.id===id);if(!a)fail('Artikel tidak ditemukan.',404);return a;}
const active=new Set();
function upsert(a,expected){mutate('articles',[],items=>{const i=items.findIndex(x=>x.id===a.id),old=i<0?null:items[i];if(JSON.stringify(old)!==JSON.stringify(expected))fail('Artikel berubah pada proses lain. Muat ulang sebelum melanjutkan.',409);if(['sourceTaskId','generationSource'].some(key=>a[key]&&items.some(x=>x.id!==a.id&&x.accountId===a.accountId&&x.blogId===a.blogId&&x[key]===a[key])))fail('Draft sumber pekerjaan sudah tersimpan.',409);if(a.remoteId&&items.some(x=>x.id!==a.id&&x.accountId===a.accountId&&x.blogId===a.blogId&&x.remoteId===a.remoteId))fail('Post ID sudah terhubung ke artikel lain.',409);if(i<0)items.push(a);else items[i]=a;return items;});return a;}
function saveArticle(input,id,meta={}){const old=id?getArticle(id):null;let newsEditorial=old?require('./news-editorial').metadata(old):meta.newsEditorial;if(old?.status==='uncertain')fail('Periksa status artikel di Blogger sebelum mengubah atau mengirim ulang.',409);if(old&&active.has(id))fail('Artikel sedang diproses.',409);if(old&&(input.accountId!==old.accountId||input.blogId!==old.blogId))fail('Target artikel tidak boleh diubah. Buat artikel baru.');target(input.accountId,input.blogId);const title=text(input.title,250,'Judul',true),body=text(input.body,100000,'Isi artikel',true);const labels=Array.isArray(input.labels)?input.labels.map(x=>text(x,100,'Label',true)).slice(0,20):[];if(input.newsArticle!==undefined&&typeof input.newsArticle!=='boolean')fail('newsArticle harus boolean.');if(!newsEditorial)newsEditorial=require('./news-editorial').metadata({...input,labels,sourceTaskId:undefined,newsEditorial:undefined});return upsert({...old,...require('./article-metadata').normalize(input,old||{}),...(Object.hasOwn(meta,'newsMedia')?{newsMedia:meta.newsMedia}:{}),...(!old&&meta.source==='mcp'?{source:'mcp',...(meta.sourceTaskId?{sourceTaskId:meta.sourceTaskId}:{})}:{}),...(!old&&meta.generationSource?{generationSource:meta.generationSource}:{}),...(!old&&meta.rewriteVersionId?{rewriteVersionId:meta.rewriteVersionId}:{}),...(!old&&meta.campaignId?{campaignId:meta.campaignId}:{}),...(!old&&meta.generationReport?{generationReport:meta.generationReport}:{}),...(newsEditorial?{newsEditorial}:{}),id:old?.id||crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,title,body,labels,description:text(input.description||'',160,'Deskripsi'),status:old?.status==='queued'&&!newsEditorial?'queued':old?.remoteId?'edited':'draft',createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()},old);}
function log(action,status,details={}){try{mutate('activity',[],entries=>[{at:new Date().toISOString(),action,status,...details},...entries].slice(0,500));return true;}catch{console.warn('Activity log unavailable; operation outcome is unchanged.');return false;}}
function observeLive(a,previousUrl){try{require('./remote-link-index').observePublished(a,previousUrl);}catch{log('link-index','warning',{articleId:a.id,accountId:a.accountId,blogId:a.blogId});}}
function queueArticle(id,queued=true){const a=getArticle(id);if(active.has(id))fail('Artikel sedang diproses.',409);if(a.status==='uncertain')fail('Periksa artikel di Blogger sebelum mengantrekannya kembali.',409);if(queued&&['scheduled','missing'].includes(a.remoteStatus))fail('Status remote harus diselesaikan di Blogger sebelum antrean.',409);if(a.status==='published'||a.remoteId&&a.remoteStatus==='published')fail('Artikel yang sudah tayang tidak dapat dimasukkan ke antrean.');target(a.accountId,a.blogId);if(queued)require('./news-editorial').assertPublish(a);return upsert({...a,status:queued?'queued':'draft',updatedAt:new Date().toISOString()},a);}
async function publishArticle(id,mode='draft',clientFactory=blogger){if(!['draft','published'].includes(mode))fail('Mode publikasi tidak valid.');if(active.has(id))fail('Artikel sedang diproses.',409);active.add(id);let a,previousUrl;
try{a=getArticle(id);previousUrl=a.remoteStatus==='published'?a.remoteUrl:undefined;if(mode==='published')require('./news-editorial').assertPublish(a);if(a.status==='uncertain')fail('Status pengiriman tidak pasti. Periksa Blogger sebelum mencoba kembali.',409);if(['scheduled','missing'].includes(a.remoteStatus))fail('Status remote harus diselesaikan di Blogger sebelum pengiriman.',409);if(a.remoteStatus==='published'&&mode==='draft')fail('Artikel sudah tayang; tidak dapat dikembalikan menjadi draft melalui Studio.',409);let client;try{client=clientFactory(a.accountId,a.blogId);}catch(e){e.beforeProviderWrite=true;throw e;}const body={title:a.title,content:renderArticle(a,{hero:true}).html,labels:a.labels};let result;if(!body.content.trim())fail('Isi artikel kosong setelah normalisasi judul.');
if(!a.remoteId){const intent=upsert({...a,status:'uncertain',updatedAt:new Date().toISOString()},a);try{result=await client.posts.insert({blogId:a.blogId,isDraft:mode==='draft',requestBody:body},{retry:false,timeout:30000});}catch(e){const code=e.response?.status;if([400,401,403,404,422].includes(code))upsert(a,intent);else log('publish','uncertain',{articleId:id,accountId:a.accountId,blogId:a.blogId});throw e;}if(!result?.data?.id||result.data.blog?.id&&String(result.data.blog.id)!==a.blogId){fail('Respons Blogger tidak cocok. Periksa hasilnya secara manual.',409);}a=upsert({...a,remoteId:String(result.data.id),remoteStatus:mode,remoteTitle:a.title,remoteSyncedAt:new Date().toISOString(),remoteUrl:result.data.url||'',status:mode==='draft'?'remote-draft':'published',updatedAt:new Date().toISOString()},intent);}
else {const intent=upsert({...a,status:'uncertain',updatedAt:new Date().toISOString()},a);result=await client.posts.patch({blogId:a.blogId,postId:a.remoteId,requestBody:body},{retry:false,timeout:30000});if(String(result?.data?.id)!==a.remoteId||result.data.blog?.id&&String(result.data.blog.id)!==a.blogId)fail('Respons Blogger tidak cocok dengan artikel remote.',409);if(mode==='published'&&a.remoteStatus!=='published'){result=await client.posts.publish({blogId:a.blogId,postId:a.remoteId},{retry:false,timeout:30000});if(String(result?.data?.id)!==a.remoteId||result.data.blog?.id&&String(result.data.blog.id)!==a.blogId)fail('Respons publikasi tidak cocok dengan artikel remote.',409);}a=upsert({...a,remoteStatus:mode,remoteTitle:a.title,remoteSyncedAt:new Date().toISOString(),remoteUrl:result.data.url||a.remoteUrl||'',status:mode==='draft'?'remote-draft':'published',updatedAt:new Date().toISOString()},intent);}
if(mode==='published'&&result?.data?.url)observeLive(a,previousUrl);
log('publish','success',{articleId:id,accountId:a.accountId,blogId:a.blogId,mode});return a;
}catch(e){if(a)log('publish','failed',{articleId:id,accountId:a.accountId,blogId:a.blogId});throw e;}finally{active.delete(id);}}
async function remotePosts(accountId,blogId,pageToken){const c=blogger(accountId,blogId);const r=await c.posts.list({blogId,view:'ADMIN',status:['live','draft','scheduled'],fetchBodies:false,maxResults:30,pageToken:pageToken||undefined});return{posts:(r.data.items||[]).map(p=>({id:p.id,title:p.title,status:p.status,url:p.url,published:p.published,updated:p.updated})),nextPageToken:r.data.nextPageToken||''};}
async function importRemote(accountId,blogId,postId,clientFactory=blogger,{newsArticle=false}={}){
 target(accountId,blogId);text(postId,250,'Post ID',true);
 const existing=listArticles().find(a=>a.accountId===accountId&&a.blogId===blogId&&a.remoteId===postId);if(existing)return existing;
 const c=clientFactory(accountId,blogId),r=await c.posts.get({blogId,postId,view:'ADMIN'}),post=r.data;
 if(String(post.id)!==postId||post.blog?.id&&String(post.blog.id)!==blogId)fail('Post ID tidak cocok.',409);
 const state=String(post.status||'').toLowerCase();
 if(!['live','draft'].includes(state))fail('Impor mendukung post LIVE atau DRAFT. Artikel terjadwal tetap dikelola di Blogger.');
 const concurrent=listArticles().find(a=>a.accountId===accountId&&a.blogId===blogId&&a.remoteId===postId);if(concurrent)return concurrent;
 const markdown=new (require('turndown'))({headingStyle:'atx'}).turndown(post.content||'');
 const a=saveArticle({accountId,blogId,title:post.title||'Untitled',body:markdown||' ',labels:post.labels||[],description:'',newsArticle});
 const saved=upsert({...a,remoteId:postId,remoteStatus:state==='live'?'published':'draft',remoteTitle:post.title||a.title,remoteSyncedAt:new Date().toISOString(),remoteUrl:post.url||'',status:state==='live'?'published':'remote-draft'},a);observeLive(saved);return saved;
}
// Read remote metadata only; never import or replace the local manuscript.
async function syncKnownArticle(input,clientFactory=blogger){
 const {accountId,blogId,articleId}=input;target(accountId,blogId);
 const a=getArticle(articleId);if(a.accountId!==accountId||a.blogId!==blogId)fail('Artikel tidak ditemukan pada blog ini.',404);
 if(!a.remoteId||a.status==='uncertain')fail('Post ID belum terverifikasi; gunakan pemulihan manual.',409);
 if(active.has(a.id))fail('Artikel sedang diproses.',409);active.add(a.id);
 try{
  let r;try{r=await clientFactory(accountId,blogId).posts.get({blogId,postId:a.remoteId,view:'ADMIN',fetchBody:false},{timeout:15000,retry:false});}
  catch(e){if(e.response?.status!==404)throw e;
   // Keep the ID, text and last known permalink, but hold future writes until reconfirmed.
   const current=getArticle(a.id);if(JSON.stringify(current)!==JSON.stringify(a))fail('Artikel berubah saat sinkronisasi.',409);
   const next=upsert({...a,remoteStatus:'missing',remoteSyncedAt:new Date().toISOString(),status:a.status==='queued'?'edited':a.status,updatedAt:a.remoteStatus==='missing'&&a.status!=='queued'?a.updatedAt:new Date().toISOString()},a);
   return {articleId:a.id,remoteId:a.remoteId,status:next.status,remoteStatus:'missing',remoteUrl:next.remoteUrl,changed:a.remoteStatus!=='missing',readOnlyRemote:true};
  }
  const p=r?.data;if(!p||String(p.id)!==a.remoteId||String(p.blog?.id)!==blogId)fail('Respons Post ID atau blog tidak cocok.',409);
  const state=String(p.status||'').toLowerCase();if(!['live','draft','scheduled'].includes(state))fail('Status Blogger tidak dikenali.',502);
  const remoteStatus=state==='live'?'published':state;let remoteUrl='';
  if(state==='live'){try{const u=new URL(p.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||u.pathname==='/')throw Error();remoteUrl=u.href;}catch{fail('Permalink LIVE tidak valid.',502);}}
  let status=a.status;
  if(status!=='edited'){
   if(state==='live')status=status==='queued'?'edited':'published';
   else if(state==='scheduled')status=status==='queued'?'edited':'remote-draft';
   else if(status!=='queued')status='remote-draft';
  }
  if(JSON.stringify(getArticle(a.id))!==JSON.stringify(a))fail('Artikel berubah saat sinkronisasi.',409);
  const changed=remoteStatus!==a.remoteStatus||remoteUrl!==(a.remoteUrl||'')||status!==a.status||(typeof p.title==='string'&&p.title.slice(0,250)!==a.remoteTitle),now=new Date().toISOString();
  const next=upsert({...a,status,remoteStatus,remoteUrl,remoteSyncedAt:now,remoteTitle:typeof p.title==='string'?p.title.slice(0,250):a.remoteTitle,...(changed?{updatedAt:now}:{})},a);
  observeLive(next,a.remoteStatus==='published'?a.remoteUrl:undefined);
  return {articleId:a.id,remoteId:a.remoteId,status:next.status,remoteStatus,remoteUrl,changed,readOnlyRemote:true};
 }finally{active.delete(a.id);}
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
  const changed=!!a.remoteId&&(p.title!==a.title||p.content!==renderArticle(a,{hero:true}).html);
  const recovered=upsert({...a,remoteId:postId,remoteStatus:state==='live'?'published':'draft',remoteTitle:p.title||a.title,remoteSyncedAt:new Date().toISOString(),remoteUrl:p.url||'',status:changed?'edited':state==='live'?'published':'remote-draft',updatedAt:new Date().toISOString()},a);
  observeLive(recovered,a.remoteStatus==='published'?a.remoteUrl:undefined);
  log('recover','success',{articleId:id,accountId:a.accountId,blogId:a.blogId});return recovered;
 }finally{active.delete(id);}
}
const tasks=new Map(), running=new Set();
const listJobs=()=>read('jobs',[]);
function startJob(job){if(tasks.has(job.id))tasks.get(job.id).destroy();tasks.delete(job.id);if(!job.enabled)return;const task=cron.schedule(job.cron,async()=>{const key=job.accountId+'|'+job.blogId;if(running.has(key))return;running.add(key);try{await require('./publish-runs').run(job);}catch{log('schedule','failed',{jobId:job.id,accountId:job.accountId,blogId:job.blogId});}finally{running.delete(key);}},{timezone:job.timezone,noOverlap:true});tasks.set(job.id,task);}
function createJob(input,enabled=true){target(input.accountId,input.blogId);const expr=text(input.cron,100,'Cron',true);if(expr.trim().split(/\s+/).length!==5||!cron.validate(expr))fail('Gunakan cron 5 kolom (menit, jam, tanggal, bulan, hari).');const timezone=text(input.timezone||'Asia/Jakarta',80,'Zona waktu',true);try{new Intl.DateTimeFormat('id',{timeZone:timezone});}catch{fail('Zona waktu tidak valid.');}const jobs=listJobs();const job={id:crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,cron:expr,timezone,label:text(input.label||'',100,'Nama jadwal'),enabled:enabled===true,createdAt:new Date().toISOString()};jobs.push(job);write('jobs',jobs);startJob(job);return job;}
function changeJob(id,enabled){const jobs=listJobs(),job=jobs.find(j=>j.id===id);if(!job)fail('Jadwal tidak ditemukan.',404);if(typeof enabled!=='boolean')fail('Status jadwal tidak valid.');job.enabled=enabled;write('jobs',jobs);startJob(job);return job;}
function restoreJobs(){require('./publish-runs').recover();for(const job of listJobs())try{if(job.enabled)startJob(job);}catch{log('schedule','failed',{jobId:job.id});}}
function stopJobs(){for(const task of tasks.values())task.destroy();tasks.clear();}
function metrics(){const articles=listArticles(), activity=read('activity',[]);return{total:articles.length,draft:articles.filter(a=>['draft','edited','remote-draft'].includes(a.status)).length,queued:articles.filter(a=>a.status==='queued').length,published:articles.filter(a=>a.status==='published').length,uncertain:articles.filter(a=>a.status==='uncertain').length,jobs:listJobs().length,activity:activity.slice(0,80)};}
module.exports={isArticleActive:id=>active.has(id),contentKey,hasTitle,renderMarkdown,renderArticle,read,write,mutate,fail,text,target,blogger,listArticles,getArticle,saveArticle,queueArticle,publishArticle,remotePosts,importRemote,syncKnownArticle,recoverArticle,listJobs,createJob,changeJob,restoreJobs,stopJobs,metrics,log};
