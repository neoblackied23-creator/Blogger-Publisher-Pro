'use strict';
const crypto=require('node:crypto'),s=require('./studio'),media=require('./media');
const STORE='super-pages',layouts=['affiliate','links','landing'],themes=['clean','warm','dark'],types=['text','image','cta','product','link','faq'];
const palettes={clean:{bg:'#f4f7f7',surface:'#ffffff',ink:'#142c32',muted:'#45606a',accent:'#087e77',button:'#ffffff'},warm:{bg:'#fff6ea',surface:'#ffffff',ink:'#342617',muted:'#705b45',accent:'#943e13',button:'#ffffff'},dark:{bg:'#101d2b',surface:'#1c2d40',ink:'#f4f7fa',muted:'#c0d0dc',accent:'#9ee6d3',button:'#10282c'}};
const active=new Set(),scope=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rows(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).filter(r=>scope(r,input));}
function get(input){const p=rows(input).find(r=>r.id===input.id);if(!p)s.fail('Halaman tidak ditemukan pada blog ini.',404);return p;}
function write(page){s.write(STORE,[page,...s.read(STORE,[]).filter(p=>p.id!==page.id)]);return page;}
function url(value){let u;try{u=new URL(s.text(value,2048,'URL tujuan',true));if(u.protocol!=='https:'||u.username||u.password)throw Error();}catch{s.fail('URL tujuan harus HTTPS tanpa kredensial.');}return u.href;}
function image(input,id,old){
 if(!id)return null;
 if(old?.assetId===id)return old;
 const a=media.get({...input,id});return{assetId:a.id,url:a.url,alt:a.alt||a.title};
}
function blocks(input,old){
 if(!Array.isArray(input.blocks)||input.blocks.length>50)s.fail('Maksimal 50 blok halaman.');
 const seen=new Set();
 return input.blocks.map(b=>{
  if(!b||typeof b!=='object'||Array.isArray(b)||!types.includes(b.type))s.fail('Jenis blok tidak valid.');
  const prev=b.id?old?.blocks.find(x=>x.id===b.id):null;
  if(b.id&&!prev)s.fail('ID blok tidak terdaftar pada halaman ini.');
  if(prev&&seen.has(prev.id))s.fail('ID blok duplikat.');if(prev)seen.add(prev.id);
  const item={id:prev?.id||crypto.randomUUID(),type:b.type};
  if(b.type==='text')return{...item,heading:s.text(b.heading??'',150,'Judul bagian'),text:s.text(b.text,4000,'Isi bagian',true)};
  if(b.type==='faq')return{...item,heading:s.text(b.heading,150,'Pertanyaan',true),text:s.text(b.text,2000,'Jawaban',true)};
  if(b.type==='image'){const pic=image(input,b.assetId,prev?.image);if(!pic)s.fail('Pilih gambar dari Media Hub.');return{...item,image:pic,heading:s.text(b.heading??'',150,'Judul gambar'),text:s.text(b.text??'',500,'Caption gambar')};}
  const affiliate=b.affiliate??b.type==='product';if(typeof affiliate!=='boolean')s.fail('Status afiliasi tidak valid.');
  const link={...item,label:s.text(b.label,100,'Label tombol',true),url:url(b.url),affiliate};
  if(b.type==='product')return{...link,heading:s.text(b.heading,150,'Nama produk',true),text:s.text(b.text??'',1000,'Deskripsi produk'),price:s.text(b.price??'',80,'Harga'),image:image(input,b.assetId,prev?.image)};
  return{...link,text:s.text(b.text??'',600,'Keterangan tautan')};
 });
}
function save(input){
 const all=rows(input),old=input.id?get(input):null;
 if(old&&active.has(old.id))s.fail('Halaman sedang diproses.',409);
 if(old?.status==='uncertain')s.fail('Periksa hasil pengiriman sebelum mengedit halaman.',409);
 const title=s.text(input.title,250,'Judul halaman',true),headline=s.text(input.headline??title,250,'Headline',true),intro=s.text(input.intro??'',2000,'Deskripsi'),brand=s.text(input.brand??'',100,'Brand'),footer=s.text(input.footer??'',500,'Catatan penutup'),layout=input.layout??'landing',theme=input.theme??'clean';
 if(!layouts.includes(layout)||!themes.includes(theme))s.fail('Template atau tema tidak valid.');
 if(all.some(p=>p.id!==old?.id&&s.contentKey(p.title)===s.contentKey(title)))s.fail('Judul halaman sudah digunakan pada blog ini.',409);
 if(!old&&all.length>=100)s.fail('Maksimal 100 halaman per blog.',409);
 const page={...old,id:old?.id||crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,title,headline,intro,brand,footer,layout,theme,hero:image(input,input.heroAssetId,old?.hero),blocks:blocks(input,old),status:old?.remoteId?'edited':'draft',createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
 return write(page);
}
function list(input){return rows(input).map(({id,title,layout,theme,status,remoteStatus,remoteUrl,remoteId,updatedAt,blocks})=>({id,title,layout,theme,status,remoteStatus,remoteUrl,remoteId,updatedAt,blockCount:blocks.length}));}
function remove(input){const p=get(input);if(active.has(p.id)||p.status==='uncertain')s.fail('Periksa pengiriman sebelum menghapus draft.',409);s.write(STORE,s.read(STORE,[]).filter(r=>r.id!==p.id));return{deleted:true,remotePreserved:!!p.remoteId};}
function render(p,{preview=false,showImages=false}={}){
 const c=palettes[p.theme],section='background:'+c.surface+';border-radius:14px;padding:20px;margin:0 0 16px;overflow-wrap:anywhere;',body='font-size:16px;line-height:1.6;color:'+c.muted+';white-space:pre-wrap;margin:8px 0;',heading='color:'+c.ink+';font-size:22px;line-height:1.3;margin:0 0 8px;',button='display:block;text-align:center;text-decoration:none;background:'+c.accent+';color:'+c.button+';font-weight:700;border-radius:10px;padding:14px 18px;margin:12px 0;overflow-wrap:anywhere;';
 const img=(a)=>!a?'':preview&&!showImages?'<div style="background:'+c.bg+';padding:24px;text-align:center;border-radius:12px;color:'+c.muted+';">Gambar: '+esc(a.alt)+'</div>':'<img src="'+esc(a.url)+'" alt="'+esc(a.alt)+'" loading="lazy" referrerpolicy="no-referrer" style="display:block;width:100%;max-width:100%;height:auto;border-radius:12px;object-fit:contain;margin:0 auto 12px">';
 const link=(b)=>preview?'<span style="'+button+'">'+esc(b.label)+'</span>':'<a href="'+esc(b.url)+'" target="_blank" rel="'+(b.affiliate?'sponsored nofollow ':'')+'noopener noreferrer" style="'+button+'">'+esc(b.label)+'</a>';
 const ptext=t=>t?'<p style="'+body+'">'+esc(t)+'</p>':'';
 const h=t=>t?'<h2 style="'+heading+'">'+esc(t)+'</h2>':'';
 const affiliate=p.blocks.some(b=>b.affiliate);
 const disclosure=affiliate?'<p style="color:'+c.muted+';font-size:13px;line-height:1.5;margin:12px 0 20px">Pengungkapan afiliasi: sebagian tautan dapat memberikan komisi kepada pemilik halaman. Harga dan ketersediaan mengikuti informasi penjual.</p>':'';
 const block=b=>{
  if(b.type==='text'||b.type==='faq')return'<section style="'+section+'">'+h(b.heading)+ptext(b.text)+'</section>';
  if(b.type==='image')return'<section style="'+section+'">'+h(b.heading)+img(b.image)+ptext(b.text)+'</section>';
  if(b.type==='product')return'<article style="'+section+'">'+img(b.image)+h(b.heading)+ptext(b.text)+(b.price?'<p style="color:'+c.ink+';font-weight:700">'+esc(b.price)+'</p>':'')+link(b)+(b.affiliate?'<small style="color:'+c.muted+'">Tautan afiliasi</small>':'')+'</article>';
  return'<section style="'+section+'">'+ptext(b.text)+link(b)+(b.affiliate?'<small style="color:'+c.muted+'">Tautan afiliasi</small>':'')+'</section>';
 };
 // Fluid layout without scripts or external stylesheets. Inline styles are fixed, not supplied by users.
 const content=[];let products=[];
 const flush=()=>{if(products.length){content.push('<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:16px">'+products.map(block).join('')+'</div>');products=[];}};
 for(const b of p.blocks){if(p.layout==='affiliate'&&b.type==='product'){products.push(b);continue;}flush();content.push(block(b));}flush();
 return '<div style="box-sizing:border-box;background:'+c.bg+';color:'+c.ink+';font-family:system-ui,-apple-system,Segoe UI,sans-serif;padding:clamp(12px,3vw,28px);max-width:100%;overflow-wrap:anywhere"><div style="max-width:'+(p.layout==='links'?'560':'940')+'px;margin:0 auto"><header style="'+section+'text-align:center">'+(p.brand?'<p style="font-size:14px;font-weight:700;color:'+c.muted+'">'+esc(p.brand)+'</p>':'')+img(p.hero)+'<h1 style="color:'+c.ink+';font-size:clamp(24px,5vw,40px);line-height:1.15;margin:8px 0">'+esc(p.headline)+'</h1>'+ptext(p.intro)+'</header>'+disclosure+content.join('')+(p.footer?'<footer style="font-size:13px;text-align:center;color:'+c.muted+'">'+esc(p.footer)+'</footer>':'')+'</div></div>';
}
function preview(input){const p=get(input);return{pageId:p.id,html:render(p),affiliate:p.blocks.some(b=>b.affiliate)};}
function previewDocument(input){const p=get(input);return'<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(p.title)+'</title></head><body style="margin:0">'+render(p,{preview:true,showImages:input.showImages==='1'})+'</body></html>';}
function safeRemoteUrl(value){try{const u=new URL(value);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return u.href;}catch{}return null;}
function response(p,data,statusUnverified='submitted'){
 if(!data?.id||String(data.id)!==(p.remoteId||String(data.id))||data.blog?.id&&String(data.blog.id)!==p.blogId)s.fail('Respons Blogger belum dapat dipastikan.',409);
 const remoteStatus=String(data.status||'').toUpperCase(),remoteUrl=safeRemoteUrl(data.url);
 return{...p,remoteId:String(data.id),remoteStatus:['LIVE','DRAFT'].includes(remoteStatus)?remoteStatus:'unknown',remoteUrl:remoteUrl||p.remoteUrl||null,status:remoteStatus==='LIVE'?'published':remoteStatus==='DRAFT'?'remote-draft':statusUnverified,updatedAt:new Date().toISOString()};
}
async function publish(input,client=s.blogger){
 const p=get(input);if(input.confirm!==true)s.fail('Konfirmasi publikasi halaman diperlukan.');
 if(p.status==='uncertain'||active.has(p.id))s.fail('Periksa hasil pengiriman sebelumnya terlebih dahulu.',409);
 if(p.remoteId&&p.remoteStatus==='DRAFT')s.fail('Halaman remote masih draft. Publikasikan melalui Blogger lalu sinkronkan status.',409);
 const c=client(p.accountId,p.blogId);
 active.add(p.id);
 try{
  const requestBody={title:p.title,content:render(p)};
  write({...p,status:'uncertain',updatedAt:new Date().toISOString()});
  const r=p.remoteId?await c.pages.patch({blogId:p.blogId,pageId:p.remoteId,requestBody},{retry:false}):await c.pages.insert({blogId:p.blogId,isDraft:false,requestBody},{retry:false});
  // A page ID is persisted even if the API omits live/draft status. Never reinsert.
  return write(response(p,r.data));
 }catch(e){s.fail('Hasil pengiriman halaman belum pasti. Sinkronkan ID halaman melalui Blogger sebelum mengulang.',409);}
 finally{active.delete(p.id);}
}
async function sync(input,client=s.blogger){
 const p=get(input);if(active.has(p.id))s.fail('Halaman sedang diproses.',409);
 if(p.remoteId&&input.pageId&&String(input.pageId)!==p.remoteId)s.fail('ID halaman remote tidak boleh diganti.');
 if(!p.remoteId&&(p.status!=='uncertain'||input.confirm!==true))s.fail('Hanya pengiriman tidak pasti dapat dipulihkan dengan ID Blogger dan konfirmasi.');
 const id=p.remoteId||s.text(input.pageId,200,'ID halaman Blogger',true);
 active.add(p.id);
 try{
  const r=await client(p.accountId,p.blogId).pages.get({blogId:p.blogId,pageId:id,view:'ADMIN'},{retry:false}),d=r.data;
  if(String(d?.id)!==id||String(d?.blog?.id)!==p.blogId)s.fail('ID halaman atau blog tidak cocok.',409);
  if(!p.remoteId&&d.title!==p.title)s.fail('Judul halaman tidak cocok.',409);
  if(rows(p).some(x=>x.id!==p.id&&x.remoteId===id))s.fail('Halaman Blogger sudah terhubung ke draft lain.',409);
  const updated=response({...p,remoteId:id},d);
  if(d.title!==p.title||d.content!==render(p))updated.status='edited';
  return write(updated);
 }finally{active.delete(p.id);}
}
module.exports={list,get,save,remove,preview,previewDocument,publish,sync,layouts,themes,types,render};
