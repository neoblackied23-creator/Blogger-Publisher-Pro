'use strict';
const crypto=require('node:crypto'),s=require('./studio'),p=require('./providers'),editorial=require('./editorial'),seo=require('./seo');
const BASE='https://yieldstudio.com/api/v1',CONNS='yield-connections',WORK='yield-work',DAY=86400000,GRACE=15*60000,LEASE=30*60000;
const aiProviders=['muse','gemini','openai','anthropic','custom'],modes=['local','draft','published'];
const stamp=(now=Date.now())=>new Date(now).toISOString();
const all=()=>s.read(WORK,[]),connections=()=>s.read(CONNS,[]);
const uid=()=>crypto.randomUUID();
const numeric=(v,label)=>{if(!Number.isSafeInteger(v)||v<1)s.fail(label+' tidak valid.');return v;};
const optionalId=(v,label)=>v===undefined||v===null?null:numeric(v,label);
const clean=(v,max=250)=>typeof v==='string'?v.slice(0,max):'';
const publicConn=({token,...c})=>({...c,hasToken:!!token});
const publicWork=({leaseToken,prompt,body,...r})=>({...r,hasBody:!!body});
function conn(id){const c=connections().find(x=>x.id===id);if(!c?.token)s.fail('Koneksi Yield Studio belum tersedia.',404);return c;}
function connectionList(){return connections().map(publicConn);}
function safeBase(v){if(v!==undefined&&(typeof v!=='string'||v.replace(/\/$/,'')!==BASE))s.fail('URL dasar harus '+BASE+' (URL yang dikonfirmasi pengguna).');return BASE;}
async function request(c,path,method='GET',body,fetcher=fetch){
 let r;try{r=await fetcher(c.base+path,{method,headers:{Authorization:'Bearer '+c.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(45000)});}catch{s.fail('Tidak dapat menghubungi Yield Studio. Periksa koneksi; hasil pengiriman belum pasti jika sudah mengirim.',502);}
 if(!r.ok){const e=new Error('Yield Studio HTTP '+r.status+'. Periksa izin token, domain, atau validasi artikel.');e.status=[400,401,403,404,409,422,429].includes(r.status)?r.status:502;e.studioError=true;e.remoteStatus=r.status;throw e;}
 let j;try{j=await r.json();}catch{s.fail('Respons Yield Studio tidak valid.',502);}
 if(j?.success!==true||!j.data||typeof j.data!=='object'||Array.isArray(j.data))s.fail('Respons Yield Studio tidak terkonfirmasi.',502);return j.data;
}
async function identity(c,fetcher){
 const d=await request(c,'/','GET',undefined,fetcher);
 if(d.authenticated!==true||!Number.isSafeInteger(d.client_id)||d.client_id<1||!['content_publishing','full_access'].includes(d.scope))s.fail('Token Yield Studio tidak terverifikasi.',403);
 if(c.clientId!==undefined&&c.clientId!==d.client_id)s.fail('Identitas akun Yield Studio berubah.',409);
 return {clientId:d.client_id,scope:d.scope,tokenName:clean(d.token_name,100),allDomainsAccess:d.all_domains_access===true,allowedDomainIds:Array.isArray(d.allowed_domain_ids)?d.allowed_domain_ids.filter(i=>Number.isSafeInteger(i)&&i>0):[]};
}
async function saveConnection(input,fetcher=fetch){
 const old=input.id?connections().find(x=>x.id===input.id):null;if(input.id&&!old)s.fail('Koneksi tidak ditemukan.',404);
 const label=s.text(input.label,100,'Nama akun',true),base=safeBase(input.base),token=input.token?s.text(input.token,4000,'Bearer token',true):old?.token;
 if(!token||/\s/.test(token))s.fail('Masukkan Bearer token tanpa awalan Bearer.');
 const v={id:old?.id||uid(),label,base,token,...(old?{clientId:old.clientId}:{})},id=await identity(v,fetcher);
 const c={...v,...id,updatedAt:stamp()};
 if(old&&connections().find(x=>x.id===old.id)?.updatedAt!==old.updatedAt)s.fail('Koneksi sudah berubah. Muat ulang.',409);
 s.write(CONNS,[...connections().filter(x=>x.id!==c.id),c]);return publicConn(c);
}
function disconnect(input){const c=conn(input.connectionId);if(input.confirm!==true)s.fail('Konfirmasi putus koneksi diperlukan.');
 // Keep identity/history; no silently reassigning existing work to another account.
 if(all().some(x=>x.connectionId===c.id&&['generating','sending'].includes(x.status)))s.fail('Pekerjaan aktif sedang berjalan.',409);
 s.write(CONNS,connections().map(x=>x.id===c.id?{...x,token:null,updatedAt:stamp()}:x));return{disconnected:true};
}
function domainRow(d){
 const id=d?.id??d?.domain_id;let name=clean([d?.domain,d?.domain_name,d?.hostname,d?.name].find(x=>typeof x==='string'&&x.trim()),253);
 try{const u=new URL(name.includes('://')?name:'https://'+name);if(u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!u.hostname.includes('.'))return null;name=u.hostname;}catch{return null;}
 if(!Number.isSafeInteger(id)||id<1||!name)return null;
 return {id,name,status:clean(d.status,50),language:clean(d.language??d.language_code,30)};
}
function allowed(meta,id){return meta.allDomainsAccess||meta.allowedDomainIds.includes(id);}
async function domains(input,fetcher=fetch){
 const c=conn(input.connectionId),meta=await identity(c,fetcher),page=input.page??1;
 numeric(page,'Halaman');const d=await request(c,'/domains?page='+page+'&per_page=100','GET',undefined,fetcher);
 const items=(Array.isArray(d.domains)?d.domains:[]).map(domainRow).filter(x=>x&&allowed(meta,x.id));
 return {domains:items,page,totalPages:Number.isSafeInteger(d.pagination?.total_pages)?d.pagination.total_pages:page};
}
async function target(input,fetcher=fetch){
 const c=conn(input.connectionId),domainId=numeric(input.domainId,'Domain ID'),meta=await identity(c,fetcher);
 if(!allowed(meta,domainId))s.fail('Token tidak berizin untuk domain ini.',403);
 const r=await request(c,'/domains/'+domainId,'GET',undefined,fetcher),d=domainRow(r.domain);
 if(!d||d.id!==domainId)s.fail('Domain Yield Studio tidak cocok atau respons tidak lengkap.',409);
 return {c,domain:d};
}
async function options(input,fetcher=fetch){
 const {c,domain}=await target(input,fetcher),id=domain.id;
 const [cats,authors]=await Promise.all([request(c,'/categories?domain_id='+id,'GET',undefined,fetcher),request(c,'/authors?domain_id='+id,'GET',undefined,fetcher)]);
 return {domain,categories:(cats.categories||[]).filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&(x.domain_id==null||x.domain_id===id)).map(x=>({id:x.id,name:clean(x.name??x.title)})),authors:(authors.authors||[]).filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&(x.domain_id==null||x.domain_id===id)).map(x=>({id:x.id,name:clean(x.name)}))};
}
function featured(value){
 if(!value)return '';
 try{const u=new URL(s.text(value,2048,'Gambar utama'));if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!u.hostname.includes('.')||/^(localhost|\d+(?:\.\d+){3}|.*\.(?:local|internal|localhost))$/i.test(u.hostname))throw Error();return u.href;}catch{s.fail('URL gambar utama harus HTTPS publik yang Anda berhak gunakan.');}
}
function content(input){const title=s.text(input.title,250,'Judul',true),body=s.text(input.body,100000,'Isi artikel',true),description=s.text(input.description??'',160,'Deskripsi'),labels=input.labels??[];
 if(!Array.isArray(labels)||labels.length>20)s.fail('Maksimal 20 tag.');
 const html=s.renderMarkdown(body);if(!html.trim())s.fail('Isi artikel tidak menghasilkan HTML yang valid.');
 return {title,body,description,labels:labels.map(x=>s.text(x,100,'Tag',true))};
}
function time(value,now){if(value===undefined||value===null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value))s.fail('Jadwal harus ISO 8601 dengan zona waktu.');
 const n=Date.parse(value);if(!Number.isFinite(n)||n<now+60000||n>now+366*DAY)s.fail('Jadwal minimal satu menit dan maksimal satu tahun ke depan.');return stamp(n);}
function brief(input){return editorial.prepare({topic:input.topic,keyword:input.keyword,language:input.language,tone:input.tone,words:input.words,advanced:input.advanced});}
function model(provider){if(provider==='muse'||provider==='manual')return;if(!p.aiSettings()[provider]?.model)s.fail('Provider AI belum dikonfigurasi.');}
const same=(r,i)=>r.connectionId===i.connectionId&&r.domainId===i.domainId;
function find(input){conn(input.connectionId);const r=all().find(x=>x.id===input.id&&same(x,input));if(!r)s.fail('Pekerjaan tidak ditemukan pada domain ini.',404);return r;}
function upsert(row){s.write(WORK,[...all().filter(x=>x.id!==row.id),row]);return row;}
function update(r,values){return upsert({...r,...values,revision:(r.revision||0)+1,updatedAt:stamp()});}
function assertTarget(r,c,d){if(r.clientId!==c.clientId||r.domainId!==d.id||r.domainName!==d.name)s.fail('Identitas akun atau domain berubah. Buat pekerjaan baru.',409);}
function duplicateKey(r){return JSON.stringify([r.clientId,r.domainId,s.contentKey(r.title||r.topic)]);}
const active=new Set();
async function create(input,fetcher=fetch,now=Date.now()){
 const provider=input.provider??'manual',mode=input.mode??'local';
 if(![...aiProviders,'manual'].includes(provider)||!modes.includes(mode))s.fail('Provider atau mode tidak valid.');
 if((provider!=='manual'&&provider!=='muse'||mode!=='local')&&input.confirm!==true)s.fail('Konfirmasi biaya AI atau pengiriman diperlukan.');
 model(provider);
 const {c,domain}=await target(input,fetcher),categoryId=optionalId(input.categoryId,'Kategori'),authorId=optionalId(input.authorId,'Author'),featuredImage=featured(input.featuredImageUrl);
 if(featuredImage&&input.rightToUseImage!==true)s.fail('Konfirmasi hak penggunaan gambar utama diperlukan.');
 if(categoryId||authorId){const opt=await options(input,fetcher);if(categoryId&&!opt.categories.some(x=>x.id===categoryId)||authorId&&!opt.authors.some(x=>x.id===authorId))s.fail('Kategori atau author tidak tersedia pada domain.',409);}
 const starts=time(input.scheduledAt,now),topics=provider==='manual'?[null]:input.topics??[input.topic];
 if(!Array.isArray(topics)||!topics.length||topics.length>100)s.fail('Masukkan 1–100 topik.');
 if(input.intervalMinutes!==undefined&&(!Number.isInteger(input.intervalMinutes)||input.intervalMinutes<1||input.intervalMinutes>43200))s.fail('Interval tidak valid.');
 if(topics.length>1&&(!starts||!Number.isInteger(input.intervalMinutes)||input.intervalMinutes<1||input.intervalMinutes>43200))s.fail('Batch perlu jadwal awal dan interval 1–43200 menit.');
 const jobs=topics.map((topic,i)=>{
  const b=provider==='manual'?null:brief({...input,topic}),a=provider==='manual'?content(input):null;if(b)s.text(b.title,250,'Judul',true);
  const scheduledAt=starts?stamp(Date.parse(starts)+i*(input.intervalMinutes??0)*60000):null;
  if(scheduledAt&&Date.parse(scheduledAt)>now+366*DAY)s.fail('Jadwal batch melebihi satu tahun.');
  return {id:uid(),connectionId:c.id,clientId:c.clientId,domainId:domain.id,domainName:domain.name,provider,mode,categoryId,authorId,featuredImage,scheduledAt,status:provider==='manual'?'ready':provider==='muse'?'pending-muse':'queued',topic:b?.topic??a.title,title:b?.title??a.title,prompt:b?.prompt??null,...(a||{}),createdAt:stamp(now),updatedAt:stamp(now),revision:0};
 });
 const existing=all();if(existing.length+jobs.length>5000)s.fail('Batas 5000 pekerjaan Yield Studio tercapai.',409);
 const keys=new Set(existing.filter(x=>!['cancelled','failed'].includes(x.status)).map(duplicateKey));for(const r of jobs){const k=duplicateKey(r);if(keys.has(k))s.fail('Topik atau judul sudah ada pada domain tujuan.',409);keys.add(k);}
 s.write(WORK,[...existing,...jobs]);return {jobs:jobs.map(publicWork)};
}
async function createFromBlogger(input,fetcher=fetch,now=Date.now()){
 s.target(input.accountId,input.blogId);const a=s.getArticle(input.articleId);if(a.accountId!==input.accountId||a.blogId!==input.blogId)s.fail('Artikel Blogger tidak cocok dengan blog sumber.',404);
 return create({...input,provider:'manual',title:a.title,body:a.body,description:a.description,labels:a.labels},fetcher,now);
}
function reconcile(now=Date.now()){
 const rows=all();let changed=false;for(const r of rows)if(r.status==='claimed'&&Date.parse(r.leaseUntil)<=now){r.status='pending-muse';r.revision=(r.revision||0)+1;delete r.leaseToken;delete r.leaseUntil;changed=true;}if(changed)s.write(WORK,rows);
}
function list(input={}){if(input.connectionId!==undefined)conn(input.connectionId);if(input.domainId!==undefined)numeric(input.domainId,'Domain ID');reconcile();const rows=all().filter(x=>(!input.connectionId||x.connectionId===input.connectionId)&&(input.domainId===undefined||x.domainId===input.domainId)&&(!input.status||input.status===x.status));return {jobs:rows.slice().reverse().slice(0,200).map(publicWork),total:rows.length,worker:health()};}
function detail(input){const r=find(input),{leaseToken,...safe}=r;return safe;}
function claim(input,now=Date.now()){
 reconcile(now);const r=find(input);if(r.status!=='pending-muse')s.fail('Tugas tidak tersedia.',409);
 return {...update(r,{status:'claimed',leaseToken:crypto.randomBytes(24).toString('hex'),leaseUntil:stamp(now+LEASE)}),body:undefined};
}
function complete(input,now=Date.now()){
 reconcile(now);const r=find(input);if(!r.leaseToken||r.leaseToken!==input.leaseToken)s.fail('Token klaim tidak valid.',409);
 if(r.status==='ready'||['sending','sent','uncertain','missed','failed'].includes(r.status)&&r.body)return publicWork(r);
 if(r.status!=='claimed')s.fail('Tugas belum diklaim atau kedaluwarsa.',409);
 const a=content(input);
 if(all().some(x=>x.id!==r.id&&x.clientId===r.clientId&&x.domainId===r.domainId&&!['cancelled','failed'].includes(x.status)&&s.contentKey(x.title)===s.contentKey(a.title)))s.fail('Judul sudah ada pada domain.',409);
 const image=input.featuredImageUrl?featured(input.featuredImageUrl):r.featuredImage;if(input.featuredImageUrl&&input.rightToUseImage!==true)s.fail('Hak gambar perlu dikonfirmasi.');
 return publicWork(update(r,{...a,featuredImage:image,status:'ready',leaseUntil:null}));
}
function edit(input){
 const r=find(input);if(r.status!=='ready'||r.mode!=='local'||r.remoteId)s.fail('Hanya draft lokal yang belum dijadwalkan dapat diedit.',409);
 if(input.expectedRevision!==r.revision)s.fail('Draft berubah. Muat ulang terlebih dahulu.',409);
 const a=content({...r,...Object.fromEntries(['title','body','description','labels'].filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]))});
 if(all().some(x=>x.id!==r.id&&x.clientId===r.clientId&&x.domainId===r.domainId&&!['cancelled','failed'].includes(x.status)&&s.contentKey(x.title)===s.contentKey(a.title)))s.fail('Judul sudah ada pada domain.',409);
 let image=r.featuredImage;if(Object.hasOwn(input,'featuredImageUrl')){image=featured(input.featuredImageUrl);if(image&&input.rightToUseImage!==true)s.fail('Konfirmasi hak gambar diperlukan.');}
 return publicWork(update(r,{...a,featuredImage:image}));
}
function schedule(input,now=Date.now()){
 const r=find(input);if(input.confirm!==true)s.fail('Konfirmasi pengiriman diperlukan.');
 if(!['ready','missed','failed'].includes(r.status)||!r.body||r.remoteId)s.fail('Pekerjaan tidak dapat dijadwalkan ulang.',409);
 if(!['draft','published'].includes(input.mode))s.fail('Mode pengiriman tidak valid.');
 return publicWork(update(r,{status:'ready',mode:input.mode,scheduledAt:time(input.scheduledAt,now),reason:null}));
}
function cancel(input){const r=find(input);if(input.confirm!==true)s.fail('Konfirmasi diperlukan.');if(!['queued','pending-muse','claimed','ready','failed','missed','generation-interrupted'].includes(r.status))s.fail('Pengiriman sudah berjalan atau perlu diperiksa.',409);return publicWork(update(r,{status:'cancelled',leaseToken:null,leaseUntil:null}));}
function payload(r){
 const a=content(r),md=seo.inspectMarkdown(a.body);
 return {domain_id:r.domainId,title:a.title,body:s.renderMarkdown(a.body),status:r.mode,meta_title:a.title,meta_description:a.description||md.plain.slice(0,155),...(r.categoryId?{category_id:r.categoryId}:{}),...(r.authorId?{author_id:r.authorId}:{}),...(a.labels.length?{tags:a.labels.join(',')}:{}),...(r.featuredImage?{featured_image_url:r.featuredImage}:{}),custom_fields:{bp_work_id:r.id}};
}
function observed(r,a){
 if(!a||!Number.isSafeInteger(a.id)||a.id<1||a.domain_id!==r.domainId||r.remoteId&&a.id!==r.remoteId)s.fail('Respons artikel Yield Studio tidak cocok.',502);
 const remoteStatus=['draft','published'].includes(a.status)?a.status:null,moderationStatus=['pending','approved','rejected'].includes(a.moderation_status)?a.moderation_status:null;
 let url=null;try{const u=new URL(a.url);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&u.hostname.toLowerCase()===r.domainName.toLowerCase())url=u.href;}catch{}
 return {remoteId:a.id,remoteStatus,moderationStatus,url,outcome:remoteStatus==='published'&&moderationStatus==='approved'?'approved-publication':moderationStatus==='rejected'?'moderation-rejected':remoteStatus==='published'?'awaiting-moderation':remoteStatus==='draft'?'remote-draft':'remote-status-unknown'};
}
async function sync(input,fetcher=fetch){
 const r=find(input);if(!['sent','uncertain'].includes(r.status))s.fail('Tidak tersedia untuk sinkronisasi.',409);
 const remoteId=r.remoteId??numeric(input.remoteId,'Remote article ID');if(input.remoteId!==undefined&&input.remoteId!==remoteId)s.fail('Remote ID berbeda.',409);
 const {c,domain}=await target(r,fetcher);assertTarget(r,c,domain);
 const d=await request(c,'/articles/'+remoteId,'GET',undefined,fetcher),a=d.article;
 if(!a||a.id!==remoteId||a.custom_fields?.bp_work_id!==r.id)s.fail('Artikel remote tidak memiliki penanda pekerjaan yang cocok. Periksa di Yield Studio.',409);
 const obs=observed(r,a),latest=find(input);if(!['sent','uncertain'].includes(latest.status)||latest.remoteId&&latest.remoteId!==remoteId)s.fail('Pekerjaan berubah.',409);
 return publicWork(update(latest,{...obs,status:'sent',reason:null}));
}
async function promote(input,fetcher=fetch){
 const r=find(input);if(input.confirm!==true||r.status!=='sent'||r.remoteStatus!=='draft'||!r.remoteId)s.fail('Pilih draft remote dan konfirmasi publikasi.',409);
 if(active.has(r.id))s.fail('Pekerjaan sedang dijalankan.',409);active.add(r.id);
 try{
  const {c,domain}=await target(r,fetcher);assertTarget(r,c,domain);
  const data=await request(c,'/articles/'+r.remoteId,'GET',undefined,fetcher),a=data.article;
  if(!a||a.id!==r.remoteId||a.domain_id!==r.domainId||a.custom_fields?.bp_work_id!==r.id||a.status!=='draft')s.fail('Draft remote berubah. Sinkronkan status terlebih dahulu.',409);
  if(find(r).revision!==r.revision)s.fail('Pekerjaan berubah.',409);
  const job=update(r,{status:'sending',mode:'published'});
  try{const d=await request(c,'/articles/'+r.remoteId,'PUT',{status:'published'},fetcher);return publicWork(update(job,{...observed(job,d.article),status:'sent',reason:null}));}
  catch(e){return publicWork(update(job,{status:'uncertain',reason:'Perubahan draft remote belum terkonfirmasi. Sinkronkan sebelum mengulang.'}));}
 }finally{active.delete(r.id);}
}
let running=false,timer=null,lastTick=null;
async function tick({now=Date.now(),fetcher=fetch,generate=p.requestText}={}){
 if(running)return;running=true;lastTick=stamp(now);
 try{
  reconcile(now);
  const r=all().filter(x=>['queued','ready'].includes(x.status)&&(x.status==='queued'||x.mode!=='local')&&(!x.scheduledAt||Date.parse(x.scheduledAt)<=now)).sort((a,b)=>String(a.scheduledAt||a.createdAt).localeCompare(String(b.scheduledAt||b.createdAt)))[0];
  if(!r)return;
  if(r.scheduledAt&&now-Date.parse(r.scheduledAt)>GRACE){update(r,{status:'missed',reason:'Jadwal terlewat lebih dari 15 menit.'});return;}
  active.add(r.id);let job=r;
  try{
   let targetInfo=await target(job,fetcher);assertTarget(job,targetInfo.c,targetInfo.domain);
   // Revalidate after async discovery; user may have cancelled or changed scheduling.
   if(find(job).revision!==job.revision)return;
   if(job.status==='queued'){
    job=update(job,{status:'generating'});
    try{
     const text=await generate(job.provider,job.prompt);const a=content({title:job.title,body:text});
     job=update(job,{...a,status:'ready'});
    }catch{update(job,{status:'generation-interrupted',reason:'Generasi tidak terkonfirmasi. Tidak diulang otomatis.'});return;}
   }
   if(job.mode==='local')return;
   const ready=job;
   targetInfo=await target(job,fetcher);assertTarget(job,targetInfo.c,targetInfo.domain);
   if(find(job).revision!==ready.revision)return;
   if(job.categoryId||job.authorId){const opt=await options(job,fetcher);if(job.categoryId&&!opt.categories.some(x=>x.id===job.categoryId)||job.authorId&&!opt.authors.some(x=>x.id===job.authorId))s.fail('Kategori atau author tidak tersedia.',409);}
   if(find(job).revision!==ready.revision)return;
   const body=payload(job);job=update(job,{status:'sending'});
   try{
    const data=await request(targetInfo.c,'/articles','POST',body,fetcher),obs=observed(job,data.article);
    update(job,{...obs,status:'sent',reason:null});
   }catch(e){
    update(job,{status:[400,401,403,422].includes(e.remoteStatus)?'failed':'uncertain',reason:'Pengiriman tidak berhasil dikonfirmasi. Periksa akun Yield Studio sebelum mencoba lagi.'});
   }
  }catch(e){const latest=all().find(x=>x.id===r.id);if(latest&&latest.revision===job.revision&&!['sent','uncertain','cancelled'].includes(latest.status))update(latest,{status:'failed',reason:e.studioError?e.message:'Validasi Yield Studio gagal.'});}
  finally{active.delete(r.id);}
 }finally{running=false;}
}
function recover(){const rows=all();let changed=false;for(const r of rows){if(r.status==='sending'){r.status='uncertain';r.reason='Server berhenti selama pengiriman. Periksa Yield Studio.';changed=true;}else if(r.status==='generating'){r.status='generation-interrupted';r.reason='Server berhenti saat generasi.';changed=true;}}if(changed)s.write(WORK,rows);}
function start(){if(timer)return;recover();const run=()=>tick().catch(()=>console.error('[Yield Studio] Worker gagal.'));timer=setInterval(run,15000);timer.unref();run();}
function stop(){if(timer)clearInterval(timer);timer=null;}
function health(){return{enabled:!!timer,busy:running,lastTick};}
module.exports={BASE,aiProviders,modes,connectionList,saveConnection,disconnect,domains,options,brief,create,createFromBlogger,list,detail,claim,complete,edit,schedule,cancel,sync,promote,tick,recover,start,stop,health};
