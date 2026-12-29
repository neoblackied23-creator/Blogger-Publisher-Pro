'use strict';
const crypto=require('node:crypto'),s=require('./studio');
const file='facebook-personal-tasks', read=()=>s.read(file,[]);
function safeArticle(id){
 const a=s.getArticle(id);s.target(a.accountId,a.blogId);
 if(a.remoteStatus!=='published'||a.status==='uncertain'||!a.remoteUrl)s.fail('Artikel harus sudah tayang dan URL Blogger tersedia.',409);
 require('./blog-domain').assertArticle(a);
 let u;try{u=new URL(a.remoteUrl);}catch{s.fail('URL artikel tidak valid.');}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)s.fail('URL artikel tidak valid.');
 return a;
}
function format(row,now=Date.now()){return{...row,state:row.status==='pending'?(!require('./blog-domain').current(row,row.url)?'domain-review':Date.parse(row.scheduledAt)<=now?'ready':'scheduled'):row.status,manualOnly:true};}
function create(input,now=Date.now()){
 const a=safeArticle(input.articleId);
 const label=s.text(input.profileLabel||'Profil pribadi',100,'Label profil',true);
 const caption=s.text(input.caption||a.description||a.title,4000,'Caption',true);
 if(typeof input.scheduledAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(input.scheduledAt))s.fail('Waktu ISO 8601 dengan zona waktu diperlukan.');
 const time=Date.parse(input.scheduledAt);
 if(!Number.isFinite(time)||time<now-5*60000||time>now+366*86400000)s.fail('Waktu tidak valid atau di luar rentang jadwal.');
 const scheduledAt=new Date(time).toISOString(),all=read();
 const old=all.find(t=>t.articleId===a.id&&t.profileLabel.toLowerCase()===label.toLowerCase()&&t.scheduledAt===scheduledAt&&t.status!=='cancelled');
 if(old)return format(old,now);
 if(all.length>=5000)s.fail('Batas antrean tercapai.',409);
 const row={id:crypto.randomUUID(),articleId:a.id,title:a.title,accountId:a.accountId,blogId:a.blogId,url:a.remoteUrl,profileLabel:label,caption,scheduledAt,status:'pending',createdAt:new Date(now).toISOString()};
 s.write(file,[row,...all]);return format(row,now);
}
function list(filter={},now=Date.now()){
 if(filter.accountId||filter.blogId)s.target(filter.accountId,filter.blogId);
 const rows=read().filter(t=>(!filter.accountId||t.accountId===filter.accountId&&t.blogId===filter.blogId)&&(!filter.dueOnly||t.status==='pending'&&Date.parse(t.scheduledAt)<=now));
 return rows.map(t=>format(t,now)).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
}
function change(id,input,now=Date.now()){
 const all=read(),i=all.findIndex(t=>t.id===id);if(i<0)s.fail('Tugas tidak ditemukan.',404);
 const t=all[i];if(t.status!=='pending')s.fail('Tugas sudah ditutup.',409);
 if(input.confirm!==true)s.fail('Konfirmasi pengguna diperlukan.');
 if(input.action==='shared'){
  if(Date.parse(t.scheduledAt)>now)s.fail('Belum waktunya berbagi.',409);
  all[i]={...t,status:'reported-shared',closedAt:new Date(now).toISOString()};
 }else if(input.action==='cancel')all[i]={...t,status:'cancelled',closedAt:new Date(now).toISOString()};
 else s.fail('Aksi tidak valid.');
 s.write(file,all);return format(all[i],now);
}
function shareLink(id,now=Date.now()){
 const t=read().find(t=>t.id===id);if(!t)s.fail('Tugas tidak ditemukan.',404);
 if(t.status!=='pending'||Date.parse(t.scheduledAt)>now)s.fail('Tugas belum siap atau sudah ditutup.',409);
 if(!require('./blog-domain').current(t,t.url)||safeArticle(t.articleId).remoteUrl!==t.url)s.fail('URL artikel berubah. Batalkan dan buat tugas berbagi baru.',409);
 // Official Facebook feed dialog with configured app ID; otherwise manual browser handoff.
 const appId=String(process.env.META_CLIENT_ID||''),origin=String(process.env.SOCIAL_OAUTH_ORIGIN||'');
 try{
  const u=new URL(origin);
  if(/^\d+$/.test(appId)&&u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash){
   const share=new URL('https://www.facebook.com/dialog/feed');
   share.searchParams.set('app_id',appId);share.searchParams.set('display','page');share.searchParams.set('link',t.url);share.searchParams.set('redirect_uri',u.origin+'/?facebook-share=returned');
   return{url:share.href,kind:'dialog',manualOnly:true};
  }
 }catch{}
 return{url:'https://www.facebook.com/',kind:'manual',manualOnly:true};
}
module.exports={create,list,change,shareLink};
