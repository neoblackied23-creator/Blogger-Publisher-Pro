'use strict';
const crypto=require('node:crypto'),s=require('./studio'),p=require('./providers');
const images=require('./image-processing'),{marked}=require('marked'),{parseDocument}=require('htmlparser2'),uploading=new Set();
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
function store(input,origin='external',imageInfo=null,processing=null){
 const rows=scoped(input),link=url(input.url),meta=metadata(input);
 if(rows.some(a=>a.url===link))s.fail('URL ini sudah ada di galeri blog.',409);
 if(rows.length>=500)s.fail('Galeri mencapai kapasitas 500 aset per blog.',409);
 const asset={id:crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,url:link,...meta,origin,...(imageInfo?{imageInfo}:{}),...(processing?{processing}:{}),createdAt:new Date().toISOString(),...(origin==='generated'?{requestedSize:input.generatedSize,model:input.generatedModel}:{})};
 s.write(STORE,[...s.read(STORE,[]),asset]);return asset;
}
function register(input){if(input.rightToUse!==true)s.fail('Nyatakan aset milik sendiri atau memiliki izin penggunaan.');return store(input,'external');}
function update(input){const old=get(input),meta=metadata({...old,...input}),asset={...old,...meta,updatedAt:new Date().toISOString()};s.write(STORE,s.read(STORE,[]).map(a=>a.id===asset.id?asset:a));return asset;}
function remove(input){const a=get(input);s.write(STORE,s.read(STORE,[]).filter(x=>x.id!==a.id));return{deleted:true,remoteDeleted:false};}
async function upload(input,uploader=p.upload,optimizer=images.optimize){
 scoped(input);metadata(input);if(input.rightToUse!==true)s.fail('Nyatakan aset milik sendiri atau memiliki izin penggunaan.');
 if(scoped(input).length>=500)s.fail('Galeri penuh.',409);
 let base64=input.base64,info=images.inspectBuffer(images.decode(base64)),processing=null;
 if(input.optimize!==undefined&&input.optimize!==null){
  if(typeof input.optimize!=='object'||Array.isArray(input.optimize))s.fail('Opsi optimasi tidak valid.');
  const r=await optimizer({accountId:input.accountId,blogId:input.blogId,base64,...images.options(input.optimize)});base64=r.base64;info=images.inspectBuffer(images.decode(base64));processing={engine:r.engine,preset:input.optimize.preset??'fit',original:r.original,savedBytes:r.original.bytes-info.bytes};
 }
 const key=JSON.stringify([input.accountId,input.blogId,info.sha256]);if(uploading.has(key)||scoped(input).some(a=>a.imageInfo?.sha256===info.sha256))s.fail('Gambar dengan byte identik sudah ada atau sedang diunggah ke galeri blog.',409);
 uploading.add(key);try{
  const result=await uploader({accountId:input.accountId,blogId:input.blogId,base64});
  return store({...input,url:result.url},'upload',info,processing);
 }finally{uploading.delete(key);}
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
   const a=store({...input,title:count===1?meta.title:meta.title.slice(0,140)+' '+(i+1),ratio:ratioBySize[size],url:result.url,generatedSize:size,generatedModel:model},'generated',result.imageInfo||null);assets.push(a);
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
function articleFor(input){s.target(input.accountId,input.blogId);const a=s.getArticle(input.articleId);if(a.accountId!==input.accountId||a.blogId!==input.blogId)s.fail('Artikel tidak ditemukan di blog ini.',404);return a;}
function imageRows(article,assets,html){
 const doc=parseDocument(html??s.renderMarkdown(article.body)),rows=[],stack=[doc],seen=new Set(),byUrl=new Map(assets.map(a=>[a.url,a]));
 while(stack.length){const n=stack.pop();if(n.name==='img'){
  const src=n.attribs?.src||'',alt=n.attribs?.alt||'',asset=byUrl.get(src),duplicate=seen.has(src)&&!!src;seen.add(src);
  rows.push({src,alt,duplicate,missingAlt:!alt.trim(),assetId:asset?.id||null,imageInfo:asset?.imageInfo||null,https:/^https:\/\//i.test(src)});
 }if(n.children)stack.push(...n.children.slice().reverse());}return rows;
}
function auditImages(input){
 const a=articleFor(input),assets=scoped(input),rows=imageRows(a,assets);
 const output=s.renderArticle(a,{hero:true}),render=imageRows(a,assets,output.html);
 const featured=a.featuredImageUrl?render.find(r=>r.src===a.featuredImageUrl):null;
 return{articleId:a.id,images:rows,featured:{url:a.featuredImageUrl||null,alt:featured?.alt??a.featuredImageAlt??'',caption:a.featuredImageCaption||'',inBody:!!rows.find(x=>x.src===a.featuredImageUrl),imageInfo:featured?.imageInfo||null},publicationImages:render,formatChanges:output.changes,summary:{total:rows.length,missingAlt:rows.filter(r=>r.missingAlt).length,duplicates:rows.filter(r=>r.duplicate).length,unknownSize:rows.filter(r=>!r.imageInfo).length,knownUploadBytes:rows.reduce((n,r)=>n+(r.imageInfo?.bytes||0),0),largeImages:render.filter(r=>r.imageInfo?.bytes>350*1024).length,publicationMissingAlt:render.filter(r=>r.missingAlt).length},suggestions:render.filter(r=>r.missingAlt).map(r=>({src:r.src,knownAlt:assets.find(x=>x.url===r.src)?.alt||null})),note:'Audit markup render lokal dan metadata byte saat upload; tidak mengunduh URL atau memverifikasi transformasi CDN. 350 KiB hanya saran editorial.'};
}
function previewFeatured(input){
 const a=articleFor(input),asset=input.assetId?get({...input,id:input.assetId}):null;
 if(!asset&&input.clear!==true)s.fail('Pilih aset galeri atau clear=true.');if(asset&&input.clear===true)s.fail('Pilih satu aksi featured image.');
 const url=asset?.url||'',alt=asset?s.text(input.alt??asset.alt??'',250,'Alt featured image'):'',caption=asset?.caption||'';
 const preview=s.renderArticle({...a,featuredImageUrl:url,featuredImageAlt:alt,featuredImageCaption:caption},{hero:true}),rows=imageRows(a,scoped(input),preview.html);
 return {articleId:a.id,previous:{url:a.featuredImageUrl||'',alt:a.featuredImageAlt||'',caption:a.featuredImageCaption||''},next:{url,alt,caption},imageInfo:asset?.imageInfo||null,formatChanges:preview.changes,firstImage:rows[0]?.src||null,warnings:[...(url&&!alt?['Alt text belum diisi.']:[]),...(url&&rows[0]?.src!==url?['Gambar tidak berada di awal karena penempatan inline.']:[]),...(preview.changes.featuredCaption==='inline-review'?['Caption tidak disisipkan pada gambar inline; periksa atau pindahkan gambar secara manual.']:[]),...(asset?.imageInfo?.width<1200?['Lebar gambar di bawah 1200 px (saran thumbnail, bukan syarat).']:[])],previewToken:crypto.createHash('sha256').update(JSON.stringify([a.id,a.updatedAt,a.status,a.title,a.body,a.featuredImageUrl,a.featuredImageAlt,asset?.id,asset?.url,asset?.alt,asset?.caption,a.featuredImageCaption,url,alt,caption])).digest('hex')};
}
function applyFeatured(input){
 const a=articleFor(input);if(input.confirm!==true)s.fail('Konfirmasi perubahan featured image diperlukan.');if(['queued','uncertain'].includes(a.status))s.fail('Artikel diantrekan atau status belum pasti.',409);
 const p=previewFeatured(input);if(p.previewToken!==input.previewToken)s.fail('Artikel atau aset berubah. Buat preview baru.',409);
 if((a.featuredImageUrl||'')===p.next.url&&(a.featuredImageAlt||'')===p.next.alt&&(a.featuredImageCaption||'')===p.next.caption)return a;
 return s.saveArticle({...a,featuredImageUrl:p.next.url,featuredImageAlt:p.next.alt,featuredImageCaption:p.next.caption},a.id);
}
function headingLocations(body){const list=[];let offset=0;for(const t of marked.lexer(body)){if(typeof t.raw!=='string'||!body.startsWith(t.raw,offset))break;offset+=t.raw.length;if(t.type==='heading'&&[2,3].includes(t.depth))list.push({index:list.length,depth:t.depth,text:t.text,end:offset});}return list;}
function placementOptions(input){const a=articleFor(input);return {articleId:a.id,headings:headingLocations(a.body).map(({end,...h})=>h)};}
function previewPlacement(input){
 const a=articleFor(input),asset=get(input),placement=input.placement??'inline',headings=headingLocations(a.body);
 if(!['cover','inline','after-heading'].includes(placement))s.fail('Posisi gambar tidak valid.');
 const existing=imageRows(a,scoped(input)).some(r=>r.src===asset.url)||a.body.includes(asset.url);let body=a.body;
 if(!existing){
  const md=snippet(asset);
  if(placement==='cover')body=md+'\n\n'+body;
  else if(placement==='inline')body+='\n\n'+md;
  else{if(!Number.isInteger(input.headingIndex)||!headings[input.headingIndex])s.fail('Pilih heading H2/H3 yang valid.');const end=headings[input.headingIndex].end;body=body.slice(0,end)+'\n\n'+md+'\n\n'+body.slice(end);}
  if(body.length>100000)s.fail('Hasil melebihi batas panjang artikel.');
  if(!imageRows({...a,body},scoped(input)).some(r=>r.src===asset.url))s.fail('Markup sumber menghalangi penyisipan gambar.',409);
 }
 const previewToken=crypto.createHash('sha256').update(JSON.stringify([a.id,a.updatedAt,a.status,a.body,asset.id,asset.url,asset.alt,asset.caption,placement,input.headingIndex??null,body])).digest('hex');
 return{articleId:a.id,assetId:asset.id,body,duplicate:existing,previewToken};
}
function applyPlacement(input){const a=articleFor(input);if(['queued','uncertain'].includes(a.status))s.fail('Artikel diantrekan atau status belum pasti. Batalkan antrean/periksa Blogger terlebih dahulu.',409);const r=previewPlacement(input);if(input.previewToken!==r.previewToken)s.fail('Artikel atau aset berubah. Buat preview baru.',409);if(r.duplicate)return{articleId:a.id,duplicate:true,status:a.status};const saved=s.saveArticle({...a,body:r.body},a.id);return{articleId:a.id,duplicate:false,status:saved.status};}
module.exports={previewFeatured,applyFeatured,auditImages,placementOptions,previewPlacement,applyPlacement,list,get,register,update,remove,upload,generate,compose,attach,sizes,ratios,styles};
