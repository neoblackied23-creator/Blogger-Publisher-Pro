'use strict';
const https=require('node:https'),dns=require('node:dns').promises,crypto=require('node:crypto'),{parseDocument}=require('htmlparser2');
const s=require('./studio'),m=require('./news-media'),images=require('./image-processing'),gallery=require('./media'),{publicIP}=require('./news-video-transfer');
const MAX_HTML=2*1024*1024,MAX_PROBES=8;let active=0;
const iso=()=>new Date().toISOString(),scope=a=>({accountId:a.accountId,blogId:a.blogId,articleId:a.id});
function article(a){s.target(a.accountId,a.blogId);const x=s.getArticle(a.articleId);if(x.accountId!==a.accountId||x.blogId!==a.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);return x;}
function publicUrl(v){const u=new URL(m.url(v));if(u.hostname.endsWith('.'))s.fail('Hostname media tidak valid.');return u;}
// No cookies, auth, redirects, decompression or streaming video download. DNS is pinned per TLS request.
async function requestPublic(value,{method='HEAD',maxBytes=0,accept='*/*',lookup=dns.lookup,request=https.request}={}){
 const u=publicUrl(value);let timer,addresses;
 try{addresses=await Promise.race([lookup(u.hostname,{family:4,all:true}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('dns-timeout')),4000);})]);}finally{clearTimeout(timer);}
 if(!addresses.length||addresses.some(x=>!publicIP(x.address)))s.fail('Alamat media bukan IP publik.',403);
 const address=addresses[0].address;
 return new Promise((resolve,reject)=>{
  const req=request(u,{method,headers:{Accept:accept,'Accept-Encoding':'identity','User-Agent':'BloggerPublisherPro-MediaCheck/1.0'},agent:false,family:4,autoSelectFamily:false,lookup:(_h,opt,cb)=>opt.all?cb(null,[{address,family:4}]):cb(null,address,4)},res=>{
   const type=String(res.headers['content-type']||'').split(';')[0].trim().toLowerCase(),length=Number(res.headers['content-length']),status=res.statusCode;
   const meta={status,type,bytes:Number.isSafeInteger(length)&&length>=0?length:null};
   if(method==='HEAD'||status!==200){res.destroy();resolve(meta);return;}
   if(meta.bytes!==null&&meta.bytes>maxBytes||res.headers['content-encoding']&&!/^identity$/i.test(res.headers['content-encoding'])){res.destroy();reject(Error('response-limit'));return;}
   if(accept==='text/html'&&!['text/html','application/xhtml+xml'].includes(type)||accept==='image/*'&&!/^image\/(jpeg|png|gif|webp)$/.test(type)){res.destroy();reject(Error('unexpected-content-type'));return;}
   let bytes=0;const chunks=[];res.on('data',b=>{bytes+=b.length;if(bytes>maxBytes){req.destroy(Error('response-limit'));return;}chunks.push(b);});res.on('aborted',()=>reject(Error('incomplete')));res.on('error',reject);res.on('end',()=>{if(!res.complete||meta.bytes!==null&&meta.bytes!==bytes)return reject(Error('incomplete'));resolve({...meta,body:Buffer.concat(chunks)});});
  });const timer=setTimeout(()=>req.destroy(Error('timeout')),10000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
 });
}
async function limited(fn){if(active>=3)s.fail('Pemeriksaan media sedang sibuk.',429);active++;try{return await fn();}finally{active--;}}
function key(v){try{const u=publicUrl(v),id=m.youtube(u.href)||(['www.youtube-nocookie.com','youtube-nocookie.com'].includes(u.hostname)&&/^\/embed\/[\w-]{11}$/.test(u.pathname)?u.pathname.split('/').at(-1):null);return id?'youtube:'+id:u.href;}catch{return null;}}
function refs(html,base){
 if(typeof html!=='string'||html.length>MAX_HTML)return [];
 const doc=parseDocument(html),stack=[doc],out=[],seen=new Set();let count=0;
 while(stack.length&&count++<120000){const n=stack.pop(),at=n.attribs||{};
  function add(v,type){if(!v||out.length>=100)return;let u;try{u=base?m.url(v,base):m.url(v);}catch{return;}const k=key(u);if(!k||seen.has(type+'|'+k))return;seen.add(type+'|'+k);out.push({url:u,type,key:k});}
  if(n.name==='img'){add(at.src,'image');add(at['data-src'],'image');add(at['data-original'],'image');}
  if(n.name==='video'){add(at.src,'video');add(at.poster,'image');}
  if(n.name==='source'&&n.parent?.name==='video')add(at.src,'video');
  if(n.name==='iframe')add(at.src,'video');
  if(n.children)for(let i=n.children.length-1;i>=0;i--)stack.push(n.children[i]);
 }
 return out;
}
function selected(a){const v=a.newsMedia?.video,rows=[];
 if(a.featuredImageUrl)rows.push({url:a.featuredImageUrl,type:'image',role:'featured'});
 if(v?.mode==='mp4'||v?.mode==='youtube')rows.push({url:v.url,type:'video',role:'video',mode:v.mode});
 if(v?.thumbnailUrl&&v.mode!=='link')rows.push({url:v.thumbnailUrl,type:'image',role:'thumbnail'});
 for(const r of refs(s.renderMarkdown(a.body||''))){if(!rows.some(x=>x.type===r.type&&key(x.url)===r.key))rows.push({url:r.url,type:r.type,role:'inline'});}
 return rows;
}
function classify(r,type){
 if([404,410].includes(r.status))return 'unavailable';
 if(r.status>=300&&r.status<400)return 'redirect-unverified';
 if(r.status===401||r.status===403||r.status===405||r.status===429||r.status>=500)return 'inconclusive';
 if(r.status!==200&&r.status!==206)return 'inconclusive';
 if(!r.type)return 'inconclusive';
 if(type==='image'&&!/^image\/(jpeg|png|gif|webp|avif|bmp|tiff|svg\+xml)$/.test(r.type)||type==='video'&&r.type!=='video/mp4')return 'unexpected-type';
 if(r.bytes===0)return 'unavailable';
 return 'reachable';
}
async function probe(row,a,{fetcher=requestPublic,youtubeDetails=require('./news-discovery').videoDetails}={}){
 try{
  const u=publicUrl(row.url),id=m.youtube(u.href)||key(u.href)?.startsWith('youtube:')&&key(u.href).slice(8);
  if(row.type==='video'&&id){const result=await youtubeDetails({...scope(a),videoId:id});const e=result.video?.embeddable;return {...row,state:e===false?'embed-disabled':e===true?'embed-enabled':'inconclusive',source:'youtube-api',playbackVerified:false};}
  // An arbitrary iframe is not a direct video. Never treat a player HTML response as MP4.
  if(row.type==='video'&&m.kind(u.href)!=='mp4')return {...row,state:'unsupported',playbackVerified:false};
  const r=await fetcher(u.href,{method:'HEAD'});return {...row,state:classify(r,row.type),httpStatus:r.status,contentType:r.type,bytes:r.bytes,playbackVerified:false,...(row.type==='image'&&r.bytes>350*1024?{optimizationSuggested:true}:{})};
 }catch(e){return {...row,state:e.status===403?'blocked-address':'inconclusive',playbackVerified:false};}
}
const monitor=require('./news-media-monitor'),revision=a=>crypto.createHash('sha256').update(JSON.stringify(a)).digest('hex');
function guard(shouldContinue){if(shouldContinue&&!shouldContinue())s.fail('Pemeriksaan dibatalkan.',409);}
async function check(a,deps={}){
 const x=article(a);return limited(async()=>{const rows=selected(x),results=[];for(let i=0;i<Math.min(rows.length,MAX_PROBES);i+=2){guard(deps.shouldContinue);results.push(...await Promise.all(rows.slice(i,Math.min(i+2,MAX_PROBES)).map(r=>probe(r,x,deps))));}guard(deps.shouldContinue);
  const report={articleId:x.id,revision:revision(x),checkedAt:iso(),results,omitted:Math.max(0,rows.length-MAX_PROBES),stale:revision(article(a))!==revision(x),playbackVerified:false,note:'HEAD and YouTube embedding setting only; redirects, blocked servers and missing status are inconclusive. No automatic media removal, no license or browser playback verification. Two requests per check; up to three concurrent check/verify/optimization jobs.'};report.historySaved=monitor.save(x,'health',report);return report;});
}
function scan(a,all=s.listArticles(),assets=s.read('media-assets',[])){
 const x=article(a),wanted=selected(x),byUrl=new Map(assets.filter(v=>v.imageInfo?.sha256).map(v=>[JSON.stringify([v.accountId,v.blogId,key(v.url)]),v.imageInfo.sha256]));
 const hash=(row,owner)=>row.type==='image'&&byUrl.get(JSON.stringify([owner.accountId,owner.blogId,key(row.url)]));
 const keys=new Set(wanted.filter(r=>key(r.url)).map(r=>r.type+'|'+key(r.url))),hashes=new Set(wanted.map(r=>hash(r,x)).filter(Boolean)),matches=[];
 const others=all.filter(y=>y.id!==x.id).reverse(),limit=1000;
 for(const y of others.slice(0,limit)){const matchesFor=[];for(const r of selected(y)){const k=key(r.url),h=hash(r,y),same=!!k&&keys.has(r.type+'|'+k);if(same||h&&hashes.has(h))matchesFor.push({type:r.type,role:r.role,match:same?'same-url-or-youtube-id':'same-stored-sha256'});}
  if(matchesFor.length)matches.push({articleId:y.id,accountId:y.accountId,blogId:y.blogId,sameBlog:y.accountId===x.accountId&&y.blogId===x.blogId,matches:matchesFor});
 }
 return {articleId:x.id,compared:Math.min(others.length,limit),truncated:others.length>limit,matches:matches.slice(0,100),totalMatches:matches.length,note:'Full workspace only; exact URLs, canonical YouTube IDs and stored gallery image hashes. No perceptual or web-wide duplicate detection. Reuse may be editorially legitimate.'};
}
const words=v=>new Set(String(v||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]);
function rank(a){
 const x=article(a);if(!Array.isArray(a.candidates)||a.candidates.length<1||a.candidates.length>60)s.fail('Masukkan 1–60 kandidat media.');
 const wanted=words(x.title+' '+(x.description||'')),seen=new Set(),rows=[];
 for(const c of a.candidates){const u=m.url(c.url),k=key(u);if(seen.has(k))continue;seen.add(k);
  if(!['image','video'].includes(c.type))s.fail('Tipe kandidat tidak valid.');
  const title=s.text(c.title||'',300,'Judul kandidat'),alt=s.text(c.alt||'',250,'Alt kandidat'),caption=s.text(c.caption||'',500,'Caption kandidat'),tokens=words(title+' '+alt+' '+caption),overlap=[...tokens].filter(w=>wanted.has(w));
  const evidence=c.type==='video'&&m.kind(u)==='youtube'&&c.embedAllowed===true?'reported-embeddable':c.rightToUse===true&&!!s.text(c.permissionBasis||'',500,'Dasar izin')?'reported-permission':'unconfirmed';
  const score=overlap.length*10+(evidence!=='unconfirmed'?5:0);
  rows.push({url:u,type:c.type,title,score,matchedTerms:overlap.slice(0,20),evidence,requiresVerification:true});
 }
 return {articleId:x.id,candidates:rows.sort((a,b)=>b.score-a.score),note:'Lexical relevance and caller-declared permission, not visual recognition, fact verification or license confirmation. Muse chooses actual media.'};
}
async function fallback(a,deps={}){
 const x=article(a),v=x.newsMedia?.video,report=await check(a,deps);
 if(report.stale)s.fail('Artikel berubah saat pemeriksaan. Ulangi.',409);
 const flagged=r=>['unavailable','unexpected-type','embed-disabled'].includes(r.state);
 const broken=report.results.some(r=>r.role==='video'&&flagged(r)),thumb=report.results.some(r=>r.role==='thumbnail'&&flagged(r)),image=report.results.some(r=>r.role==='featured'&&flagged(r));
 if(!v||v.mode==='link'||!broken&&!thumb)return {report,proposal:null,replaceFeaturedRecommended:image,note:'Tidak ada kegagalan video definitif; tidak mengubah draft.'};
 const next={...v,rightToUse:v.mode==='mp4'};if(broken){next.mode='link';next.url=v.sourceUrl;delete next.thumbnailUrl;delete next.thumbnailRightToUse;}else if(thumb){delete next.thumbnailUrl;delete next.thumbnailRightToUse;}
 const request={...scope(x),video:next},preview=m.preview(request);return {report,proposal:{request,previewToken:preview.previewToken,reason:broken?'video-source-link-fallback':'remove-broken-thumbnail'},replaceFeaturedRecommended:image,note:'Apply through apply_news_media with confirmation; no automatic write or publication.'};
}
async function verify(a,{clientFactory=s.blogger,fetcher=requestPublic,shouldContinue}={}){
 const x=article(a);if(!x.remoteId||x.status==='uncertain'||x.remoteStatus!=='published')s.fail('Artikel belum terverifikasi LIVE.',409);
 return limited(async()=>{guard(shouldContinue);const p=(await clientFactory(x.accountId,x.blogId).posts.get({blogId:x.blogId,postId:x.remoteId,view:'ADMIN',fetchBody:true},{timeout:15000,retry:false})).data;
  if(String(p?.id)!==x.remoteId||String(p?.blog?.id)!==x.blogId)s.fail('Respons Blogger tidak cocok.',409);
  if(String(p.status).toLowerCase()!=='live')s.fail('Blogger tidak mengonfirmasi status LIVE.',409);
  const remoteBodyState=typeof p.content==='string'&&p.content.length<=MAX_HTML?'read':'inconclusive',desired=selected(x),remote=remoteBodyState==='read'?refs(p.content,p.url):[],found=(r,rows)=>rows.some(y=>y.type===r.type&&y.key===key(r.url)),expected=desired.map(r=>({...r,storedInBlogger:remoteBodyState==='read'?found(r,remote):null}));
  guard(shouldContinue);let page={state:'not-requested',media:[]};if(a.checkPublicPage===true){try{const r=await fetcher(publicUrl(p.url).href,{method:'GET',maxBytes:MAX_HTML,accept:'text/html'});page={state:r.status===200&&Buffer.isBuffer(r.body)?'html-read':classify(r,'page'),httpStatus:r.status,media:r.status===200&&Buffer.isBuffer(r.body)?refs(r.body.toString('utf8'),p.url):[]};}catch{page={state:'inconclusive',media:[]};}}
  guard(shouldContinue);const report={articleId:x.id,remoteId:x.remoteId,remoteUrl:p.url,checkedAt:iso(),stale:revision(article(a))!==revision(x),remoteBodyState,publicPageState:page.state,results:expected.map(r=>({...r,presentInPublicHtml:page.state==='html-read'?found(r,page.media):null})),playbackVerified:false,note:'Read-only comparison with Blogger API body and optionally raw public page HTML. Presence is not proof of visual rendering or playback; page templates may rewrite media URLs. At most 100 detected media references per markup.'};report.historySaved=monitor.save(x,'live',report);return report;
 });
}
async function optimize(a,{fetcher=requestPublic,upload=gallery.upload}={}){
 const x=article(a),im=x.newsMedia?.image;if(!im||im.url!==x.featuredImageUrl||!im.permissionBasis)s.fail('Daftarkan provenance featured image yang sesuai terlebih dahulu.');
 if(a.confirm!==true||a.rightToModify!==true)s.fail('Konfirmasi hak modifikasi, reupload dan biaya CDN diperlukan.');
 return limited(async()=>{const r=await fetcher(publicUrl(im.url).href,{method:'GET',maxBytes:images.MAX_BYTES,accept:'image/*'});if(r.status!==200||!Buffer.isBuffer(r.body))s.fail('Gambar tidak dapat diambil secara langsung (redirect tidak didukung).',502);
  const info=images.inspectBuffer(r.body);if(info.animated)s.fail('Gambar animasi tidak dioptimasi.');
  if(revision(article(a))!==revision(x))s.fail('Artikel berubah sebelum upload; ulangi pemeriksaan.',409);
  const asset=await upload({...scope(x),title:x.title.slice(0,150),alt:im.alt,caption:x.featuredImageCaption||'',rightToUse:true,base64:r.body.toString('base64'),optimize:{format:'webp',preset:'fit',maxEdge:a.maxEdge??1600,quality:a.quality??82}});
  if(revision(article(a))!==revision(x))return {asset,proposal:null,stale:true,note:'Upload selesai, artikel berubah; pilih aset secara manual.'};
  const request={...scope(x),image:{...im,url:asset.url,rightToUse:true}};const preview=m.preview(request);
  return {asset,original:info,proposal:{request,previewToken:preview.previewToken},note:'New gallery asset only; original credit preserved. No article write or publication until apply_news_media.'};});
}
module.exports={requestPublic,key,refs,selected,classify,check,scan,rank,fallback,verify,optimize,probe};
