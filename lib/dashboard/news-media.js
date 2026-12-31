'use strict';
const crypto=require('node:crypto'),net=require('node:net'),{parseDocument,DomUtils:d}=require('htmlparser2');
const s=()=>require('./studio');
const guidance='News media workflow: use discover_news_media with source HTML you are permitted to inspect, then pass structured newsMedia (image/video) to complete_writing_task for a new news draft, or preview_news_media and apply_news_media on an existing article. Use get_youtube_video_details to check status.embeddable when available; if false or playback is blocked use the source link. Prefer official embeddable video or an authorized MP4, otherwise link to the original. Record publisher, source URL, credit and permission basis; do not infer permission from a visible URL. AI illustrations must be identified. No DRM bypass, no YouTube downloads, no paid CDN transfer without user authorization. Audit with validate_article_media and check_news_media_health before publishing. Rank candidate metadata with rank_news_media_candidates; full keys may check cross-blog reuse with find_news_media_duplicates. preview_news_media_fallback proposes a source link if a video is confirmed broken, but does not modify articles. verify_published_news_media checks Blogger and optional public markup after publishing. optimize_news_featured_image requires explicit permission to modify and CDN cost authorization.';
const fail=(m,status=400)=>s().fail(m,status);
const text=(v,n,k,required=false)=>s().text(v??'',n,k,required);
function url(v,base){
 let u;try{u=new URL(v,base);}catch{fail('URL media tidak valid.');}
 if(typeof v!=='string'||!v.trim()||v.length>2048||u.protocol!=='https:'||u.username||u.password||u.port||net.isIP(u.hostname)||!u.hostname.includes('.')||/\.(localhost|local|internal|test|invalid|onion)$/i.test(u.hostname)||! /^[a-z0-9.-]+$/i.test(u.hostname))fail('Gunakan URL HTTPS publik tanpa kredensial.');
 u.hash='';return u.href;
}
function youtube(v){const u=new URL(v);let id;if(['www.youtube.com','youtube.com','m.youtube.com'].includes(u.hostname)){if(u.pathname==='/watch')id=u.searchParams.get('v');else if(/^\/(embed|shorts)\/[\w-]{11}$/.test(u.pathname))id=u.pathname.split('/').at(-1);}if(u.hostname==='youtu.be')id=u.pathname.slice(1);return /^[\w-]{11}$/.test(id||'')?id:null;}
const kind=v=>youtube(v)?'youtube':/\.mp4$/i.test(new URL(v).pathname)?'mp4':/\.m3u8$/i.test(new URL(v).pathname)?'hls':'unknown';
function discover(a){
 s().target(a.accountId,a.blogId);const sourceUrl=url(a.sourceUrl),html=text(a.html,250000,'HTML sumber',true),doc=parseDocument(html),rows=[],seen=new Set();
 function add(v,type,via,extra={}){if(!v||rows.length>=60)return;try{const u=url(v,sourceUrl);if(seen.has(u))return;seen.add(u);rows.push({url:u,type,format:type==='video'?kind(u):'image',via,...extra,permissionVerified:false});}catch{}}
 for(const n of d.findAll(x=>!!x.name,doc.children)){
  const at=n.attribs||{},key=(at.property||at.name||'').toLowerCase();
  if(n.name==='meta'){if(['og:image','og:image:url','og:image:secure_url','twitter:image'].includes(key))add(at.content,'image',key);if(['og:video','og:video:url','og:video:secure_url','twitter:player:stream','twitter:player'].includes(key))add(at.content,'video',key);}
  if(n.name==='video'){add(at.src,'video','video');add(at.poster,'image','poster');}
  if(n.name==='source'&&n.parent?.name==='video')add(at.src,'video','source');
  if(n.name==='iframe')add(at.src,'video','iframe');
  if(n.name==='script'&&at.type==='application/ld+json'){try{const root=JSON.parse(d.textContent(n)),stack=[root];let count=0;while(stack.length&&count++<5000){const x=stack.pop();if(!x||typeof x!=='object')continue;if([x['@type']].flat().includes('VideoObject')){add(x.contentUrl,'video','VideoObject contentUrl');add(x.embedUrl,'video','VideoObject embedUrl');for(const v of [x.thumbnailUrl].flat())add(v,'image','VideoObject thumbnail');}for(const v of Object.values(x))if(v&&typeof v==='object')stack.push(v);}}catch{}}
 }
 return {sourceUrl,candidates:rows,note:'Inspects supplied markup only, no network request, no stream extraction. Candidates are not verified or licensed.'};
}
function rights(x){if(x.rightToUse!==true)fail('Konfirmasi hak penggunaan media diperlukan.');return text(x.permissionBasis,500,'Dasar izin',true);}
function attribution(x){return {sourceUrl:url(x.sourceUrl),publisher:text(x.publisher,150,'Publisher',true),credit:text(x.credit,250,'Credit',true)};}
function image(x){if(x===null)return null;if(!x||typeof x!=='object'||Array.isArray(x))fail('Metadata gambar tidak valid.');return {url:url(x.url),...attribution(x),permissionBasis:rights(x),alt:text(x.alt,250,'Alt gambar',true),caption:text(x.caption,200,'Caption'),illustration:x.illustration===true};}
function video(x){
 if(x===null)return null;
 if(!x||typeof x!=='object'||Array.isArray(x))fail('Metadata video tidak valid.');
 const u=url(x.url),mode=x.mode;
 if(!['link','youtube','mp4'].includes(mode))fail('Mode video harus link, youtube, atau mp4.');
 if(mode==='youtube'&&(!youtube(u)||x.embedAllowed!==true))fail('YouTube ID dan konfirmasi embed resmi diperlukan.');
 if(mode==='mp4'&&kind(u)!=='mp4')fail('Direct video harus URL MP4; gunakan link asli untuk HLS.');
 const v={url:mode==='youtube'?'https://www.youtube.com/watch?v='+youtube(u):u,mode,...attribution(x),title:text(x.title,200,'Judul video',true),description:text(x.description,500,'Deskripsi video'),permissionBasis:mode==='mp4'?rights(x):'',embedAllowed:mode==='youtube'};
 if(x.thumbnailUrl){v.thumbnailUrl=url(x.thumbnailUrl);if(x.thumbnailRightToUse!==true)fail('Konfirmasi izin thumbnail diperlukan.');v.thumbnailRightToUse=true;}
 if(x.uploadDate){if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})?)?$/.test(x.uploadDate)||!Number.isFinite(Date.parse(x.uploadDate)))fail('Tanggal video tidak valid.');v.uploadDate=x.uploadDate;}
 if(x.duration){if(!/^PT(?=\d)(?:\d+H)?(?:\d+M)?(?:\d+S)?$/.test(x.duration))fail('Durasi ISO 8601 tidak valid.');v.duration=x.duration;}
 return v;
}
function scoped(a){s().target(a.accountId,a.blogId);const x=s().getArticle(a.articleId);if(x.accountId!==a.accountId||x.blogId!==a.blogId)fail('Artikel tidak ditemukan pada blog ini.',404);return x;}
function prepare(a,prior={}){
 if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!['image','video'].includes(k)))fail('Metadata media berita tidak valid.');
 if(!Object.hasOwn(a,'image')&&!Object.hasOwn(a,'video'))fail('Pilih perubahan media.');

 const next={image:Object.hasOwn(a,'image')?image(a.image):prior.image||null,video:Object.hasOwn(a,'video')?video(a.video):prior.video||null};
 const credit=next.image?'Credit: '+next.image.credit+' / '+next.image.publisher:'';const intro=next.image?(next.image.illustration?'Editorial illustration':next.image.caption):'';const caption=next.image?[intro.slice(0,Math.max(0,500-credit.length-3)),credit].filter(Boolean).join(' — '):'';
 const featured=Object.hasOwn(a,'image')?{featuredImageUrl:next.image?.url||'',featuredImageAlt:next.image?.alt||'',featuredImageCaption:caption}:{};
 return {next,featured};
}
function preview(a){
 const old=scoped(a),input={};
 for(const k of ['image','video'])if(Object.hasOwn(a,k))input[k]=a[k];
 const {next,featured}=prepare(input,old.newsMedia||{});
 const prospective={...old,...featured,newsMedia:next};
 return {articleId:old.id,next,featured,audit:audit(prospective),previewToken:crypto.createHash('sha256').update(JSON.stringify([old,next,featured])).digest('hex'),note:'Local draft only, no remote publication. Rights declarations are supplied by the caller, not independently verified.'};
}
function apply(a){
 const old=scoped(a);if(a.confirm!==true)fail('Konfirmasi perubahan diperlukan.');
 if(['queued','uncertain'].includes(old.status)||s().isArticleActive(old.id))fail('Artikel sedang diantrekan atau status tidak pasti.',409);
 const p=preview(a);if(a.previewToken!==p.previewToken)fail('Preview kedaluwarsa. Buat preview baru.',409);
 return s().saveArticle({...old,...p.featured},old.id,{newsMedia:p.next});
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function schema(v){
 if(!v||v.mode==='link'||!v.thumbnailUrl||!v.thumbnailRightToUse||!v.uploadDate||!v.description)return null;
 return {'@context':'https://schema.org','@type':'VideoObject',name:v.title,description:v.description,thumbnailUrl:[v.thumbnailUrl],uploadDate:v.uploadDate,...(v.duration?{duration:v.duration}:{}),...(v.mode==='youtube'?{embedUrl:'https://www.youtube-nocookie.com/embed/'+youtube(v.url)}:{contentUrl:v.url})};
}
// Revalidate persisted media when rendering: older or recovered local data may be malformed.
function persisted(a){
 const raw=a.newsMedia||{},warnings=[];
 let im=null,v=null;
 if(raw.image)try{im=image({...raw.image,rightToUse:typeof raw.image.permissionBasis==='string'&&!!raw.image.permissionBasis.trim()});}catch{warnings.push('Invalid stored image provenance; source link omitted. Repair the saved media metadata.');}
 if(raw.video)try{v=video({...raw.video,rightToUse:typeof raw.video.permissionBasis==='string'&&!!raw.video.permissionBasis.trim()});}catch{warnings.push('Invalid stored video metadata; video and schema omitted. Repair the saved media metadata.');}
 return {image:im,video:v,warnings};
}
function render(a){
 if(!a.newsMedia)return {html:'',schema:null};
 const m=persisted(a);
 let html='';
 if(m.image&&m.image.url===a.featuredImageUrl)html+='<p><a href="'+esc(m.image.sourceUrl)+'" rel="noopener">Image source: '+esc(m.image.publisher)+'</a></p>';
 const v=m.video;
 if(v){
  html+='<div class="news-video"><p><strong>'+esc(v.title)+'</strong></p>';
  if(v.mode==='youtube')html+='<iframe src="https://www.youtube-nocookie.com/embed/'+youtube(v.url)+'" title="'+esc(v.title)+'" width="640" height="360" style="width:100%;max-width:640px;aspect-ratio:16/9;height:auto;border:0" loading="lazy" allowfullscreen></iframe>';
  if(v.mode==='mp4')html+='<video src="'+esc(v.url)+'" controls preload="metadata" style="width:100%;max-width:100%;height:auto"'+(v.thumbnailUrl?' poster="'+esc(v.thumbnailUrl)+'"':'')+'></video>';
  html+='<p><a href="'+esc(v.sourceUrl)+'" rel="noopener">Watch at source: '+esc(v.publisher)+'</a> — '+esc(v.credit)+'</p></div>';
 }
 return {html,schema:schema(v)};
}
function audit(a){
 const m=persisted(a),warnings=[...m.warnings],v=m.video;
 if(m.image&&m.image.url!==a.featuredImageUrl)warnings.push('Featured image changed; previous source attribution no longer matches.');
 if(a.featuredImageUrl&&!m.image)warnings.push('Featured image provenance has not been registered in RC93.');
 if(v&&v.mode!=='link'&&!schema(v))warnings.push('VideoObject omitted: add licensed thumbnail, upload date and description.');
 if(v&&typeof a.body==='string'&&a.body.includes(v.url))warnings.push('Video URL also appears in article body; check duplicate presentation.');
 return {image:m.image||null,video:v||null,videoSchema:!!schema(v),warnings,remoteVerified:false,note:'Local metadata and rendering only; playback, rights and Google eligibility are not independently verified.'};
}
module.exports={guidance,url,youtube,kind,discover,prepare,preview,apply,render,audit,validate:a=>audit(scoped(a)),rights,attribution};
