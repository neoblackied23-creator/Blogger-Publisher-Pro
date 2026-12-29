'use strict';
const crypto=require('node:crypto'),s=require('./studio');
const STORE='remote-link-index',MAX=5000;
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const active=new Set();
function get(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).find(x=>same(x,input))||null;}
function status(input){const r=get(input);return {syncedAt:r?.syncedAt??null,count:r?.posts.length??0,complete:!!r,readOnlyRemote:true};}
function safeUrl(v){try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!u.port&&u.pathname!=='/'&&u.pathname!==''?u.href:null;}catch{return null;}}
async function sync(input,clientFactory=s.blogger){
 const previous=get(input);const {accountId,blogId}=input,k=JSON.stringify([accountId,blogId]);if(active.has(k))s.fail('Sinkronisasi blog sedang berjalan.',409);active.add(k);
 try{
  const startedAt=new Date().toISOString(),client=clientFactory(accountId,blogId),posts=new Map(),seen=new Set();let pageToken;
  for(let pages=0;;pages++){
   if(pages>=100)s.fail('Batas halaman sinkronisasi tercapai. Snapshot lama dipertahankan.',409);
   const r=await client.posts.list({blogId,view:'ADMIN',status:['live'],fetchBodies:false,maxResults:100,pageToken},{timeout:15000,retry:false});
   if(!r?.data||r.data.items!==undefined&&!Array.isArray(r.data.items))s.fail('Respons Blogger tidak valid.',502);
   for(const p of r.data.items||[]){
    if(String(p.status||'').toLowerCase()!=='live'||p.blog?.id&&String(p.blog.id)!==blogId)continue;
    const url=safeUrl(p.url),id=String(p.id||''),title=String(p.title||'').trim().slice(0,250);if(!url||!id||!title)s.fail('Metadata LIVE tidak lengkap. Snapshot lama dipertahankan.',502);
    posts.set(id,{id:'remote:'+crypto.createHash('sha256').update(JSON.stringify([accountId,blogId,id])).digest('hex'),remoteId:id,title,remoteUrl:url,labels:Array.isArray(p.labels)?p.labels.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,100)):[],remoteStatus:'published',source:'remote-index'});
    if(posts.size>MAX)s.fail('Batas 5000 post tercapai. Snapshot lama dipertahankan.',409);
   }
   pageToken=r.data.nextPageToken||undefined;if(!pageToken)break;
   if(seen.has(pageToken))s.fail('Cursor Blogger berulang. Snapshot lama dipertahankan.',502);seen.add(pageToken);
  }
  if(previous?.posts.length&&posts.size<previous.posts.length*0.75&&input.confirmShrink!==true)s.fail('Indeks menyusut lebih dari 25%. Periksa Blogger dan konfirmasi penggantian snapshot.',409);
  const row={accountId,blogId,startedAt,syncedAt:new Date().toISOString(),posts:[...posts.values()]};
  s.write(STORE,[...s.read(STORE,[]).filter(x=>!same(x,input)),row]);return status(input);
 }finally{active.delete(k);}
}
module.exports={get,status,sync};
