'use strict';
const crypto=require('node:crypto'),s=require('./studio');
const STORE='remote-link-index',MAX=5000;
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const active=new Map();
function get(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).find(x=>same(x,input))||null;}
function status(input){const r=get(input);return {syncedAt:r?.syncedAt??null,count:r?.posts.length??0,complete:!!r&&r.complete!==false,lastIncrementalAt:r?.lastIncrementalAt??null,readOnlyRemote:true};}
function safeUrl(v){try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!u.port&&u.pathname!=='/'&&u.pathname!==''?u.href:null;}catch{return null;}}
function aliasesFor(url,old,previousUrl){return [...new Set([...(old?.aliases||[]),old?.remoteUrl,previousUrl].map(safeUrl).filter(x=>x&&x!==url))].slice(-10);}
function rowFor(accountId,blogId,id,title,url,labels){return {id:'remote:'+crypto.createHash('sha256').update(JSON.stringify([accountId,blogId,id])).digest('hex'),remoteId:id,title,remoteUrl:url,labels:Array.isArray(labels)?labels.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,100)):[],remoteStatus:'published',source:'remote-index'};}
function observePublished(a,previousUrl){
 const url=safeUrl(a.remoteUrl),id=String(a.remoteId||''),title=String(a.remoteTitle||a.title||'').trim().slice(0,250);
 if(a.remoteStatus!=='published'||a.status==='uncertain'||!url||!id||!title)return false;
 const {accountId,blogId}=a,now=new Date().toISOString();
 s.mutate(STORE,[],all=>{
  const old=all.find(x=>same(x,a)),posts=old?.posts||[],prior=posts.find(x=>x.remoteId===id);
  if(!prior&&posts.length>=MAX)return all;
  const post={...rowFor(accountId,blogId,id,title,url,a.labels),aliases:aliasesFor(url,prior,previousUrl),observedAt:now};
  if(prior&&!active.has(JSON.stringify([accountId,blogId]))&&prior.title===post.title&&prior.remoteUrl===post.remoteUrl&&JSON.stringify(prior.labels)===JSON.stringify(post.labels)&&JSON.stringify(prior.aliases||[])===JSON.stringify(post.aliases))return undefined;
  return [...all.filter(x=>!same(x,a)),{accountId,blogId,syncedAt:null,startedAt:null,complete:false,...old,lastIncrementalAt:now,posts:[...posts.filter(x=>x.remoteId!==id),post]}];
 });return true;
}
async function sync(input,clientFactory=s.blogger,options={}){
 const previous=get(input);const {accountId,blogId}=input,k=JSON.stringify([accountId,blogId]);if(active.has(k)||active.size>=3||[...active.values()].includes(accountId))s.fail('Slot sinkronisasi indeks penuh atau sinkronisasi akun/blog sedang berjalan.',409);active.set(k,accountId);
 try{
  const startedAt=new Date().toISOString(),client=clientFactory(accountId,blogId),posts=new Map(),seen=new Set();let pageToken;
  const check=()=>{if(require('./migration').locked()||options.keepGoing&&!options.keepGoing())s.fail('Sinkronisasi dihentikan. Snapshot lama dipertahankan.',409);};
  for(let pages=0;;pages++){
   check();
   if(pages>=100)s.fail('Batas halaman sinkronisasi tercapai. Snapshot lama dipertahankan.',409);
   const r=await client.posts.list({blogId,view:'ADMIN',status:['live'],fetchBodies:false,maxResults:100,pageToken},{timeout:15000,retry:false});
   if(!r?.data||r.data.items!==undefined&&!Array.isArray(r.data.items))s.fail('Respons Blogger tidak valid.',502);
   for(const p of r.data.items||[]){
    if(String(p.status||'').toLowerCase()!=='live'||p.blog?.id&&String(p.blog.id)!==blogId)continue;
    const url=safeUrl(p.url),id=String(p.id||''),title=String(p.title||'').trim().slice(0,250);if(!url||!id||!title)s.fail('Metadata LIVE tidak lengkap. Snapshot lama dipertahankan.',502);
    posts.set(id,rowFor(accountId,blogId,id,title,url,p.labels));
    if(posts.size>MAX)s.fail('Batas 5000 post tercapai. Snapshot lama dipertahankan.',409);
   }
   pageToken=r.data.nextPageToken||undefined;if(!pageToken)break;
   if(seen.has(pageToken))s.fail('Cursor Blogger berulang. Snapshot lama dipertahankan.',502);seen.add(pageToken);
  }
  check();
  if(previous?.complete!==false&&previous?.posts.length&&posts.size<previous.posts.length*0.75&&input.confirmShrink!==true)s.fail('Indeks menyusut lebih dari 25%. Periksa Blogger dan konfirmasi penggantian snapshot.',409);
  s.mutate(STORE,[],all=>{
   const latest=all.find(x=>same(x,input)),prior=new Map((latest?.posts||[]).map(p=>[p.remoteId,p]));
   for(const [id,p] of posts){const old=prior.get(id);posts.set(id,{...p,aliases:aliasesFor(p.remoteUrl,old)});}
   for(const [id,p] of prior)if(p.observedAt&&Date.parse(p.observedAt)>Date.parse(startedAt))posts.set(id,p);
   if(posts.size>MAX)s.fail('Batas indeks tercapai. Snapshot lama dipertahankan.',409);
   const row={accountId,blogId,startedAt,syncedAt:new Date().toISOString(),complete:true,lastIncrementalAt:latest?.lastIncrementalAt??null,posts:[...posts.values()]};
   return [...all.filter(x=>!same(x,input)),row];
  });return status(input);
 }finally{active.delete(k);}
}
module.exports={get,status,sync,observePublished};
