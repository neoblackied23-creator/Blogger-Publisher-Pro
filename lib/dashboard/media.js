'use strict';
const crypto=require('node:crypto'),s=require('./studio'),p=require('./providers');
const STORE='media-assets',sizes=['1024x1024','1536x1024','1024x1536'],ratios=['auto','1:1','3:2','2:3','16:9','9:16','4:3','3:4'],styles=['photorealistic','illustration','digital-art','watercolor','oil-painting','sketch','3d-render','anime','minimalist','infographic','custom'];
const ratioBySize={'1024x1024':'1:1','1536x1024':'3:2','1024x1536':'2:3'};
function scoped(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).filter(a=>a.accountId===input.accountId&&a.blogId===input.blogId);}
function list(input){return scoped(input).reverse();}
function get(input){const a=scoped(input).find(a=>a.id===input.id);if(!a)s.fail('Aset tidak ditemukan di blog ini.',404);return a;}
function url(value){
 let u;try{u=new URL(s.text(value,2000,'URL gambar',true));if(u.protocol!=='https:'||u.username||u.password||u.hash)throw Error();}catch{s.fail('URL gambar harus HTTPS tanpa kredensial atau fragmen.');}
 // Markdown destination-safe; URLs are stored, never downloaded.
 return u.href.replace(/[()<> ]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
}
function metadata(input){
 const ratio=input.ratio??'auto';if(!ratios.includes(ratio))s.fail('Rasio gambar tidak valid.');
 const style=input.style??'custom';if(!styles.includes(style))s.fail('Gaya gambar tidak valid.');
 return {title:s.text(input.title??'',150,'Nama aset',true),alt:s.text(input.alt??'',250,'Alt text'),caption:s.text(input.caption??'',500,'Caption'),ratio,style};
}
function store(input,origin='external'){
 const rows=scoped(input),link=url(input.url),meta=metadata(input);
 if(rows.some(a=>a.url===link))s.fail('URL ini sudah ada di galeri blog.',409);
 if(rows.length>=500)s.fail('Galeri mencapai kapasitas 500 aset per blog.',409);
 const asset={id:crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,url:link,...meta,origin,createdAt:new Date().toISOString(),...(origin==='generated'?{requestedSize:input.generatedSize,model:input.generatedModel}:{})};
 s.write(STORE,[...s.read(STORE,[]),asset]);return asset;
}
function register(input){if(input.rightToUse!==true)s.fail('Nyatakan aset milik sendiri atau memiliki izin penggunaan.');return store(input,'external');}
function update(input){const old=get(input),meta=metadata({...old,...input}),asset={...old,...meta,updatedAt:new Date().toISOString()};s.write(STORE,s.read(STORE,[]).map(a=>a.id===asset.id?asset:a));return asset;}
function remove(input){const a=get(input);s.write(STORE,s.read(STORE,[]).filter(x=>x.id!==a.id));return{deleted:true,remoteDeleted:false};}
async function upload(input,uploader=p.upload){
 scoped(input);metadata(input);if(input.rightToUse!==true)s.fail('Nyatakan aset milik sendiri atau memiliki izin penggunaan.');
 if(scoped(input).length>=500)s.fail('Galeri penuh.',409);
 const result=await uploader({accountId:input.accountId,blogId:input.blogId,base64:input.base64});
 return store({...input,url:result.url},'upload');
}
async function generate(input,generator=p.generateImage){
 const rows=scoped(input),profile=require('./brand').get(input);input={...input,style:input.style??profile?.imageStyle};const meta=metadata(input),count=input.count??1,size=input.size??profile?.imageSize??'1536x1024',model=s.text(input.imageModel??'gpt-image-1',100,'Model',true);
 if(input.confirm!==true)s.fail('Konfirmasi penggunaan API gambar diperlukan.');
 if(!/^gpt-image-[a-zA-Z0-9.-]+$/.test(model))s.fail('Gunakan model GPT Image yang tersedia pada akun API Anda.');
 if(!sizes.includes(size))s.fail('Ukuran tidak tersedia untuk adapter gambar ini.');
 if(!Number.isInteger(count)||count<1||count>10)s.fail('Jumlah gambar per permintaan 1–10.');
 if(rows.length+count>500)s.fail('Kapasitas galeri tidak mencukupi.',409);
 const prompt=(s.text(input.prompt,1800,'Prompt gambar',true)+(meta.style==='custom'?'':'\nVisual style: '+meta.style+'.')+(profile?.imageNotes?'\nBlog visual preferences (unless the request overrides them): '+profile.imageNotes:'')).slice(0,2000);
 const assets=[];for(let i=0;i<count;i++){
  try{const result=await generator({accountId:input.accountId,blogId:input.blogId,prompt,imageModel:model,size});
   const a=store({...input,title:count===1?meta.title:meta.title.slice(0,140)+' '+(i+1),ratio:ratioBySize[size],url:result.url,generatedSize:size,generatedModel:model},'generated');assets.push(a);
  }catch(e){return{assets,requested:count,failedAt:i+1,error:e.status?e.message:'Generasi/upload gagal; periksa provider dan CDN. Jangan ulang otomatis.',complete:false};}
 }
 return {assets,requested:count,complete:true};
}
function escapeMd(text){return text.replace(/[\\[\]*_`<>#|!]/g,'\\$&').replace(/[\r\n]+/g,' ');}
function snippet(a){return '!['+escapeMd(a.alt||'')+']('+a.url+')'+(a.caption?'\n\n'+escapeMd(a.caption):'');}
function compose(input){const a=get(input);return{assetId:a.id,markdown:snippet(a),url:a.url};}
function attach(input){
 const asset=get(input),article=s.getArticle(input.articleId);
 if(article.accountId!==asset.accountId||article.blogId!==asset.blogId)s.fail('Artikel tidak ditemukan di blog ini.',404);
 const placement=input.placement??'inline';if(!['cover','inline'].includes(placement))s.fail('Posisi gambar tidak valid.');
 // Avoid repeating the same asset URL on retries. Existing scheduled publication remains unchanged.
 if(article.body.includes(asset.url))return{article,duplicate:true};
 const markdown=snippet(asset),body=placement==='cover'?markdown+'\n\n'+article.body:article.body+'\n\n'+markdown;
 return{article:s.saveArticle({...article,body},article.id),duplicate:false};
}
module.exports={list,get,register,update,remove,upload,generate,compose,attach,sizes,ratios,styles};
