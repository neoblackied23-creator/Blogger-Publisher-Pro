'use strict';
const crypto=require('node:crypto'),s=require('./studio'),native=require('./native-social'),social=require('./social'),repurpose=require('./repurpose');
const limits={facebook:5000,threads:500,instagram:2200};
const file='native-publications';
function article(id){
 const a=s.getArticle(id);s.target(a.accountId,a.blogId);
 if(a.remoteStatus!=='published'||a.status==='uncertain'||!a.remoteUrl)s.fail('Pilih artikel Blogger yang sudah tayang.',409);
 require('./blog-domain').assertArticle(a);url(a.remoteUrl);return a;
}
function url(value,https=false){
 let u;try{u=new URL(value);}catch{s.fail('URL tidak valid.');}
 if(u.username||u.password||!(u.protocol==='https:'||!https&&u.protocol==='http:'))s.fail('Gunakan URL publik HTTP(S); gambar wajib HTTPS.');
 return u.href;
}
function status(){return{accounts:native.publicAccounts().filter(a=>limits[a.platform]),history:s.read(file,[]).slice(0,100)};}
function preview(id){
 const a=article(id);return{articleId:id,accounts:status().accounts.map(x=>({...x,caption:repurpose.variant(a,x.platform)?.caption||social.caption(a,limits[x.platform]),imageUrl:repurpose.variant(a,x.platform)?.imageUrl||'',requiresImage:x.platform==='instagram'}))};
}
function record(row){s.write(file,[row,...s.read(file,[]).filter(x=>x.id!==row.id)]);}
async function request(base,path,token,data,fetcher){
 let r;try{r=await fetcher(base+'/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data),redirect:'error',signal:AbortSignal.timeout(25000)});}catch{s.fail('Hasil pengiriman belum diketahui. Periksa akun sosial sebelum mengulang.',502);}
 if(!r.ok)s.fail('Provider menolak atau gagal (HTTP '+r.status+'). Periksa riwayat dan akun sosial.',502);
 let j;try{j=await r.json();}catch{s.fail('Respons provider tidak dapat diverifikasi.',502);}
 if(j.error||typeof j.id!=='string'||!j.id)s.fail('Provider tidak mengembalikan ID valid. Periksa akun sosial.',502);
 return j.id;
}
async function waitImage(base,container,token,fetcher){
 // Meta processes the media asynchronously. Only publish a ready container.
 if(!/^[0-9A-Za-z_-]+$/.test(container))s.fail('ID container tidak valid.',502);
 for(let i=0;i<5;i++){
  let response,value;
  try{
   response=await fetcher(base+'/'+container+'?fields=status_code',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)});
   if(response.ok)value=await response.json();
  }catch{}
  if(value?.status_code==='FINISHED')return;
  if(value?.status_code!=='IN_PROGRESS')s.fail('Container Instagram tidak siap. Periksa akun sosial.',502);
  if(i<4)await new Promise(resolve=>setTimeout(resolve,2000));
 }
 s.fail('Container Instagram masih diproses. Periksa akun sebelum mencoba lagi.',502);
}
function prepare(input){
 if(input.confirm!==true)s.fail('Konfirmasi publikasi diperlukan.');
 const a=article(input.articleId),account=s.read('native-social-accounts',[]).find(x=>x.id===input.accountId);
 if(!account||!limits[account.platform]||account.publishEnabled!==true||!account.accessToken)s.fail('Hubungkan ulang akun dengan izin publikasi.',409);
 if(account.expiresAt&&account.expiresAt<=Date.now())s.fail('Token kedaluwarsa. Hubungkan ulang akun.',409);
 const platform=account.platform,id=account.externalId;
 if(!/^[0-9A-Za-z_-]+$/.test(id))s.fail('ID akun tidak valid.');
 const c=native.config(account.provider);
 if(platform==='threads'&&account.provider!=='threads'||platform!=='threads'&&account.provider!=='meta')s.fail('Provider akun tidak cocok.');
 const caption=s.text(input.caption,limits[platform]*2,'Caption',true);
 if(Array.from(caption).length>limits[platform]||!caption.includes(a.remoteUrl))s.fail('Caption harus memuat URL artikel asli dan sesuai batas panjang.');
 const image=platform==='instagram'?url(s.text(input.imageUrl,2048,'URL gambar',true),true):null;
 const key=crypto.createHash('sha256').update(JSON.stringify([a.id,platform,id])).digest('hex');
 if(s.read(file,[]).some(r=>r.key===key))s.fail('Artikel ini sudah pernah dikirim ke akun tersebut. Periksa riwayat, jangan buat duplikat.',409);
 return {a,account,platform,id,c,caption,image,key};
}
function validate(input){
 const {a,account,platform,caption,image,key}=prepare(input);
 return {articleId:a.id,accountId:account.id,accountName:account.name,platform,title:a.title,url:a.remoteUrl,caption,imageUrl:image||'',key};
}
async function publish(input,fetcher=fetch){
 const {a,account,platform,id,c,caption,image,key}=prepare(input);
 const row={id:crypto.randomUUID(),key,articleId:a.id,title:a.title,platform,accountId:account.id,accountName:account.name,status:'uncertain',createdAt:new Date().toISOString()};
 // Persist BEFORE outbound calls; if interrupted, do not automatically repeat writes.
 record(row);
 const base=platform==='threads'?'https://graph.threads.net/v1.0':'https://graph.facebook.com/'+c.version;
 const send=(edge,data)=>request(base,id+'/'+edge,account.accessToken,data,fetcher);
 let remoteId;
 if(platform==='facebook')remoteId=await send('feed',{message:caption,link:a.remoteUrl});
 else {
  const container=platform==='threads'?await send('threads',{media_type:'TEXT',text:caption}):await send('media',{image_url:image,caption});
  row.containerId=container;record(row);
  if(platform==='instagram')await waitImage(base,container,account.accessToken,fetcher);
  remoteId=await send(platform==='threads'?'threads_publish':'media_publish',{creation_id:container});
 }
 const done={...row,status:'published',remoteId,finishedAt:new Date().toISOString()};record(done);return done;
}
module.exports={status,preview,publish,validate};
