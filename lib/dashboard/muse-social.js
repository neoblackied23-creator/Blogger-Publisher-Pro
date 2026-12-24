'use strict';
const crypto=require('node:crypto'),s=require('./studio'),native=require('./native-publish'),social=require('./social'),calendar=require('./social-calendar'),personal=require('./facebook-personal'),repurpose=require('./repurpose');
const file='muse-social-proposals',active=new Set(),read=()=>s.read(file,[]);
const update=row=>{s.write(file,[row,...read().filter(x=>x.id!==row.id)]);return row;};
function scope(input){
 s.target(input.accountId,input.blogId);
 const a=s.getArticle(input.articleId);
 if(a.accountId!==input.accountId||a.blogId!==input.blogId)s.fail('Artikel bukan milik akun/blog yang dipilih.',403);
 if(a.remoteStatus!=='published'||a.status==='uncertain'||!a.remoteUrl)s.fail('Artikel harus sudah tayang.',409);
 // Reuse URL validation with the existing repurposing source check.
 repurpose.load(a.id);
 return a;
}
function preview(input){const a=scope(input);return{...repurpose.generate(input),saved:repurpose.load(a.id).draft};}
async function destinations(input,fetcher=fetch){
 s.target(input.accountId,input.blogId);
 const rows=native.status().accounts.map(({id,platform,name,expired,access})=>({route:'native',destinationId:id,platform,name,available:!expired&&access==='publish-enabled'}));
 let postizError=null;
 if(social.status().configured)try{for(const c of await social.channels(fetcher))rows.push({route:'postiz',destinationId:c.id,platform:c.platform,name:c.name,available:c.available,limit:c.limit});}catch{postizError='Postiz tidak dapat dihubungi.';}
 rows.push({route:'manual',platform:'facebook-personal',name:'Facebook profil pribadi (manual)',available:true});
 return {destinations:rows,postizError};
}
function scheduled(value,now){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))s.fail('Waktu ISO 8601 dengan zona waktu diperlukan.');
 const t=Date.parse(value);
 if(!Number.isFinite(t)||t<now+60000||t>now+366*86400000)s.fail('Pilih waktu minimal 1 menit ke depan dan maksimal satu tahun.');
 return new Date(t).toISOString();
}
async function prepare(input,fetcher=fetch,now=Date.now()){
 const a=scope(input),scheduledAt=scheduled(input.scheduledAt,now);
 const caption=s.text(input.caption,10000,'Caption',true);
 if(!caption.includes(a.remoteUrl))s.fail('Caption harus memuat URL artikel asli.');
 let platform,name,destinationId='',profileLabel='',imageUrl='',targetKey='';
 if(input.route==='native'){
  const v=native.validate({articleId:a.id,accountId:input.destinationId,caption,imageUrl:input.imageUrl,confirm:true});
  platform=v.platform;name=v.accountName;destinationId=v.accountId;imageUrl=v.imageUrl;targetKey=v.key;
 }else if(input.route==='postiz'){
  const c=(await social.channels(fetcher)).find(x=>x.id===input.destinationId&&x.available);
  if(!c)s.fail('Channel Postiz tidak tersedia.',409);
  if(Array.from(caption).length>c.limit)s.fail('Caption melebihi batas channel.');
  if(input.imageUrl)s.fail('Jalur Postiz saat ini hanya mendukung teks/link.');
  platform=c.platform;name=c.name;destinationId=c.id;
  targetKey=JSON.stringify([c.platform,c.id]);
 }else if(input.route==='manual'){
  profileLabel=s.text(input.profileLabel,100,'Label profil',true);
  if(input.imageUrl)s.fail('Tugas Facebook pribadi saat ini hanya mendukung caption/link.');
  if(caption.split(a.remoteUrl).join('').trim().length>4000)s.fail('Caption terlalu panjang.');
  platform='facebook-personal';name=profileLabel;targetKey=profileLabel.toLowerCase();
 }else s.fail('Jalur distribusi tidak valid.');
 const key=crypto.createHash('sha256').update(JSON.stringify([a.id,input.route,targetKey,input.route==='native'?'once':scheduledAt])).digest('hex');
 return {accountId:a.accountId,blogId:a.blogId,articleId:a.id,title:a.title,url:a.remoteUrl,route:input.route,platform,name,destinationId,profileLabel,caption,imageUrl,scheduledAt,key,targetKey,madeWithAI:input.madeWithAI!==false,paidPartnership:input.paidPartnership===true};
}
function reconcile(){
 const rows=read();let changed=false;
 for(const row of rows)if(row.status==='approving'&&!active.has(row.id)){
  row.status='review-required';row.reason='Proses terhenti saat menyetujui. Periksa kalender atau Postiz sebelum membuat jadwal lain.';changed=true;
 }
 if(changed)s.write(file,rows);return rows;
}
async function create(input,fetcher=fetch,now=Date.now(),meta={}){
 const v=await prepare(input,fetcher,now),rows=reconcile();
 if(meta.expectedPlatform&&v.platform!==meta.expectedPlatform)s.fail('Platform tujuan tidak sesuai pilihan campaign.',409);
 const old=rows.find(x=>x.key===v.key&&x.status!=='rejected');
 if(old)s.fail('Usulan serupa sudah ada. Periksa daftar usulan atau kalender.',409);
 if(rows.length>=5000||rows.filter(x=>x.status==='pending').length>=100)s.fail('Batas usulan tercapai.',409);
 return update({...v,...(meta.campaignId?{campaignId:meta.campaignId}:{}),id:crypto.randomUUID(),status:'pending',createdAt:new Date(now).toISOString()});
}
function linked(row){
 if(!row.resultId)return null;
 let x;
 if(row.route==='native')x=s.read('social-calendar',[]).find(x=>x.id===row.resultId);
 else if(row.route==='postiz')x=s.read('social-dispatch',[]).find(x=>x.id===row.resultId);
 else x=personal.list().find(x=>x.id===row.resultId);
 return x?{id:x.id,status:row.route==='manual'?x.state:x.status,scheduledAt:x.scheduledAt||x.date,remoteId:x.remoteId||null,remote:x.remote||undefined}:null;
}
function list(input){
 if(input)s.target(input.accountId,input.blogId);
 return reconcile().filter(x=>!input||x.accountId===input.accountId&&x.blogId===input.blogId&&(!input.campaignId||x.campaignId===input.campaignId)).sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')).map(x=>({...x,delivery:linked(x)})).slice(0,100);
}
async function change(id,input,fetcher=fetch,now=Date.now(),actor='dashboard'){
 if(input.confirm!==true)s.fail('Konfirmasi admin diperlukan.');
 const row=reconcile().find(x=>x.id===id);
 if(!row)s.fail('Usulan tidak ditemukan.',404);
 if(row.status!=='pending')s.fail('Usulan tidak dapat diubah.',409);
 if(input.action==='reject')return update({...row,status:'rejected',closedAt:new Date(now).toISOString()});
 if(input.action!=='approve')s.fail('Aksi tidak valid.');
 // Lock while asynchronous read-only revalidation happens. After that, persist an
 // approval intent before any local enqueue or remote write.
 if(active.has(id))s.fail('Usulan sedang diproses.',409);
 active.add(id);
 try{
  const v=await prepare(row,fetcher,now);
  if(v.key!==row.key||v.targetKey!==row.targetKey||v.url!==row.url||v.platform!==row.platform||v.name!==row.name)s.fail('Artikel atau tujuan berubah. Tolak dan buat usulan baru.',409);
  if(read().find(x=>x.id===id)?.status!=='pending')s.fail('Status usulan berubah.',409);
  update({...row,status:'approving',actor,approvedAt:new Date(now).toISOString()});
  try{
   let result;
   if(row.route==='native')result=calendar.create({articleId:row.articleId,accountId:row.destinationId,caption:row.caption,imageUrl:row.imageUrl,scheduledAt:row.scheduledAt,confirm:true},now);
   else if(row.route==='postiz')result=await social.dispatch({articleId:row.articleId,posts:[{channelId:row.destinationId,content:row.caption}],mode:'schedule',date:row.scheduledAt,confirm:true,madeWithAI:row.madeWithAI,paidPartnership:row.paidPartnership},fetcher,now);
   else result=personal.create({articleId:row.articleId,profileLabel:row.profileLabel,caption:row.caption.split(row.url).join('').trim()||row.title,scheduledAt:row.scheduledAt},now);
   return update({...row,status:'approved',actor,approvedAt:new Date(now).toISOString(),resultId:result.id});
  }catch{update({...row,status:'review-required',actor,reason:'Jadwal tidak dapat dikonfirmasi. Periksa kalender atau Postiz sebelum mengulang.'});s.fail('Hasil persetujuan belum pasti. Periksa kalender atau Postiz.',409);}
 }finally{active.delete(id);}
}
// The API key is the existing workspace authorization, so the MCP caller
// may schedule directly when asked. Optional proposals remain useful for review.
async function scheduleDirect(input,fetcher=fetch,now=Date.now(),meta={}){
 const proposal=await create(input,fetcher,now,meta);
 return change(proposal.id,{action:'approve',confirm:true},fetcher,now,'mcp-direct');
}
async function publishNow(input,fetcher=fetch){
 const a=scope(input);
 return native.publish({articleId:a.id,accountId:input.destinationId,caption:input.caption,imageUrl:input.imageUrl,confirm:true},fetcher);
}
function changeSchedule(input,now=Date.now()){
 s.target(input.accountId,input.blogId);
 const job=s.read('social-calendar',[]).find(x=>x.id===input.id);
 if(!job)s.fail('Jadwal tidak ditemukan.',404);
 scope({...input,articleId:job.articleId});
 return calendar.change(job.id,{action:input.action,scheduledAt:input.scheduledAt,confirm:true},now);
}
function publicationStatus(input){
 s.target(input.accountId,input.blogId);
 const ids=new Set(s.listArticles().filter(x=>x.accountId===input.accountId&&x.blogId===input.blogId).map(x=>x.id));
 const cal=calendar.calendar(input.month);
 return {month:cal.month,timezone:cal.timezone,entries:cal.entries.filter(x=>ids.has(x.articleId)).slice(0,100),nativeHistory:s.read('native-publications',[]).filter(x=>ids.has(x.articleId)).slice(0,100),proposals:list(input)};
}
module.exports={preview,destinations,create,list,change,publicationStatus,scheduleDirect,publishNow,changeSchedule};
