'use strict';
require('dotenv').config({quiet:true});
const crypto=require('node:crypto'),s=require('./studio'),repurpose=require('./repurpose');
const limits={threads:500,x:280,facebook:5000,linkedin:3000,'linkedin-page':3000,bluesky:300,mastodon:500,telegram:4000};
const supported=Object.keys(limits);
function config(env=process.env){
 const key=String(env.POSTIZ_API_KEY||'').trim(),raw=String(env.POSTIZ_API_URL||'https://api.postiz.com/public/v1').trim();
 let u;try{u=new URL(raw);}catch{s.fail('POSTIZ_API_URL tidak valid.',503);}
 if(u.username||u.password||u.search||u.hash||!((u.protocol==='https:')||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))||!u.pathname.replace(/\/$/,'').endsWith('/public/v1'))s.fail('Gunakan URL API Postiz HTTPS (HTTP hanya localhost), diakhiri /public/v1.',503);
 return {key,url:u.href.replace(/\/$/,'')};
}
function status(){return{configured:!!process.env.POSTIZ_API_KEY?.trim(),supported,history:s.read('social-dispatch',[]).slice(0,100)};}
async function request(endpoint,body,fetcher=fetch){
 const {key,url}=config();if(!key)s.fail('Isi POSTIZ_API_KEY dan POSTIZ_API_URL di .env workspace, lalu restart.',503);
 let res;try{res=await fetcher(url+endpoint,{method:body?'POST':'GET',headers:{Authorization:key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});}catch{s.fail('Koneksi Postiz gagal atau hasil pengiriman belum diketahui.',502);}
 if(!res.ok)s.fail('Postiz menolak permintaan (HTTP '+res.status+'). Periksa akun atau jadwal di Postiz.',502);
 try{return await res.json();}catch{s.fail('Respons Postiz tidak dapat diverifikasi.',502);}
}
async function channels(fetcher=fetch){
 const rows=await request('/integrations',null,fetcher);
 if(!Array.isArray(rows))s.fail('Daftar channel Postiz tidak valid.',502);
 return rows.filter(x=>typeof x.id==='string'&&typeof x.identifier==='string').map(x=>({id:x.id,name:String(x.name||x.profile||x.id),platform:x.identifier,available:!x.disabled&&!x.reconnectSuggested&&supported.includes(x.identifier),limit:limits[x.identifier]||null}));
}
function article(id){
 const a=s.getArticle(id);s.target(a.accountId,a.blogId);
 if(a.remoteStatus!=='published'||!a.remoteUrl)s.fail('Artikel harus sudah terbit di Blogger dan memiliki URL.',409);
 require('./blog-domain').assertArticle(a);
 let u;try{u=new URL(a.remoteUrl);}catch{s.fail('URL artikel tidak valid.');}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)s.fail('URL artikel tidak valid.');
 return a;
}
function caption(a,limit){
 const summary=(a.description||a.title).replace(/\s+/g,' ').trim();
 const available=limit-Array.from(a.remoteUrl).length-2;
 if(available<1)return '';
 const chars=Array.from(summary);return (chars.length>available?chars.slice(0,Math.max(0,available-1)).join('')+'…':summary)+'\n\n'+a.remoteUrl;
}
async function preview(id,fetcher=fetch){
 const a=article(id),list=await channels(fetcher);
 return{articleId:a.id,url:a.remoteUrl,channels:list.map(c=>({...c,caption:c.available?(repurpose.variant(a,c.platform)?.caption||caption(a,c.limit)):''}))};
}
const active=new Set();
async function dispatch(input,fetcher=fetch,now=Date.now()){
 if(input.confirm!==true)s.fail('Konfirmasi pengiriman diperlukan.');
 const a=article(input.articleId);
 if(!['draft','schedule'].includes(input.mode))s.fail('Mode sosial tidak valid.');
 const timestamp=input.mode==='schedule'?Date.parse(input.date):now;
 if(!Number.isFinite(timestamp)||input.mode==='schedule'&&(timestamp<now+60000||timestamp>now+366*86400000))s.fail('Jadwal harus minimal satu menit dari sekarang dan maksimal satu tahun.');
 const date=new Date(timestamp).toISOString();
 if(!Array.isArray(input.posts)||input.posts.length<1||input.posts.length>20)s.fail('Pilih 1–20 channel.');
 const list=await channels(fetcher),seen=new Set(),posts=[];
 for(const p of input.posts){
  const c=list.find(c=>c.id===p.channelId&&c.available);
  if(!c||seen.has(c.id))s.fail('Channel tidak tersedia atau terpilih dua kali.');
  seen.add(c.id);
  const content=s.text(p.content,c.limit*2,'Caption',true);
  if(Array.from(content).length>c.limit||!content.includes(a.remoteUrl))s.fail('Caption harus sesuai batas channel dan mengandung URL artikel asli.');
  const settings={__type:c.platform,...(c.platform==='x'?{who_can_reply_post:'everyone'}:{})};
  if(['x','threads','facebook'].includes(c.platform))settings.made_with_ai=input.madeWithAI===true;
  if(c.platform==='x')settings.paid_partnership=input.paidPartnership===true;
  posts.push({integration:{id:c.id},value:[{content,image:[]}],settings});
 }
 // Per channel reservation blocks overlapping batches and unknown outcomes, including after restart.
 const keys=posts.map(p=>crypto.createHash('sha256').update(JSON.stringify([a.id,p.integration.id,input.mode,input.mode==='draft'?'draft':date])).digest('hex'));
 const history=s.read('social-dispatch',[]);
 if(history.some(x=>x.keys?.some(k=>keys.includes(k)))||keys.some(k=>active.has(k)))s.fail('Artikel, channel dan jadwal ini sudah pernah dikirim. Periksa riwayat/Postiz sebelum membuat jadwal lain.',409);
 keys.forEach(k=>active.add(k));
 const row={id:crypto.randomUUID(),articleId:a.id,title:a.title,mode:input.mode,date,channels:posts.map(p=>p.integration.id),keys,status:'uncertain',createdAt:new Date(now).toISOString()};
 function save(row){const all=s.read('social-dispatch',[]);s.write('social-dispatch',[row,...all.filter(x=>x.id!==row.id)]);}
 try{
  save(row);
  let result=await request('/posts',{type:input.mode,date,shortLink:false,tags:[],posts},fetcher);
  if(!Array.isArray(result)||result.length!==posts.length||posts.some(p=>!result.some(r=>r.integration===p.integration.id&&typeof r.postId==='string'&&r.postId)))s.fail('ID hasil Postiz tidak lengkap. Periksa Postiz sebelum mengirim lagi.',502);
  const done={...row,status:input.mode==='draft'?'draft-created':'scheduled',remote:result.map(r=>({postId:r.postId,integration:r.integration}))};save(done);return done;
 }finally{keys.forEach(k=>active.delete(k));}
}
module.exports={status,config,channels,preview,dispatch,caption};
