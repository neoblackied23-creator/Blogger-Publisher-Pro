'use strict';
const crypto=require('node:crypto'),s=require('./studio'),{parseDocument}=require('htmlparser2');
const STORE='news-reviews',LIMIT=500,WORD_LIMIT=8000;
const policies=['facts','originalValue','rights','sources','sensitiveContent'];
const normalized=v=>String(v||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
// Older Muse news drafts retain their original task identity even before RC78.
function classification(a,tasks){
 if(a.newsEditorial)return {kind:a.newsEditorial.classification||'recorded',editorial:a.newsEditorial};
 const t=a.sourceTaskId&&(tasks||s.read('muse-tasks',[])).find(x=>x.id===a.sourceTaskId&&x.accountId===a.accountId&&x.blogId===a.blogId);
 if(t&&(t.newsEditorialRequired||t.newsTask||t.newsVideoId))return {kind:'news-task',editorial:{eventKey:t.newsEventKey||'',storyId:t.newsStoryId||null,angle:t.topic||'',openQuestions:t.newsResearchSnapshot?.openQuestions||'',sourceHints:(t.newsResearchSnapshot?.sources||[]).slice(0,15).map(x=>({url:x.originalUrl||x.url,notes:x.notes,publishedAt:x.publishedAt}))}};
 const explicit=a.newsArticle===true,tag=(a.labels||[]).some(v=>/^(?:news|breaking news|world news|berita|berita terkini|berita dunia)$/i.test(String(v).trim()));
 const kind=explicit?'explicit-news':tag?'news-label':require('./news-editorial-policy').allArticles(a)?'news-blog':null;
 return {kind:kind||'unclassified',editorial:kind?{eventKey:'',storyId:null,angle:'',openQuestions:'',sourceHints:[],classification:kind}:null};
}
function metadata(a,tasks){return classification(a,tasks).editorial;}
function digest(a){return crypto.createHash('sha256').update(JSON.stringify([a.accountId,a.blogId,a.title,a.body,a.description,a.labels,a.featuredImageUrl,a.featuredImageAlt,a.affiliateLinks,a.affiliateDisclosure,a.faqSchemaEnabled,a.sourceTaskId,metadata(a),...(a.featuredImageCaption?[a.featuredImageCaption]:[]),...(a.newsMedia?[a.newsMedia]:[])])).digest('hex');}
function shingles(words){const out=new Set();for(let i=0;i+4<words.length;i++)out.add(words.slice(i,i+5).join(' '));return out;}
function content(a){
 const doc=parseDocument(s.renderMarkdown(a.body)),stack=[doc],parts=[],links=[];
 while(stack.length){const n=stack.pop();if(n.type==='text')parts.push(n.data);if(n.name==='a'&&n.attribs?.href)try{const u=new URL(n.attribs.href);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)links.push(u.href);}catch{}if(n.children)stack.push(...n.children.slice().reverse());}
 const words=normalized(parts.join(' '));return{words,plain:parts.join(' '),links:[...new Set(links)]};
}
// Cache only phrase fingerprints, not editorial decisions or approvals. Exact body comparison
// and authorization always use current storage. Bounded LRU, key includes scope and exact body.
const phraseCache=new Map(),CACHE_LIMIT=500,CACHE_CHARS=12000000,CACHE_KEYS=250000;
let cacheChars=0,cacheKeys=0;
function fingerprint(a,words){
 const key=JSON.stringify([a.accountId,a.blogId,a.id]),body=a.body;
 const old=phraseCache.get(key);
 if(old){phraseCache.delete(key);cacheChars-=old.chars;cacheKeys-=old.base.size;
  if(old.body===body){phraseCache.set(key,old);cacheChars+=old.chars;cacheKeys+=old.base.size;return old;}
 }
 const w=words||content(a).words,base=shingles(w.slice(0,WORD_LIMIT)),truncated=w.length>WORD_LIMIT;
 let chars=key.length+body.length;for(const k of base)chars+=k.length;
 const entry={body,base,truncated,chars};
 if(chars<=CACHE_CHARS&&base.size<=CACHE_KEYS){
  while(phraseCache.size&&(phraseCache.size>=CACHE_LIMIT||cacheChars+chars>CACHE_CHARS||cacheKeys+base.size>CACHE_KEYS)){
   const [k,v]=phraseCache.entries().next().value;phraseCache.delete(k);cacheChars-=v.chars;cacheKeys-=v.base.size;
  }
  phraseCache.set(key,entry);cacheChars+=chars;cacheKeys+=base.size;
 }
 return entry;
}
function cacheInfo(){return{entries:phraseCache.size,characters:cacheChars,keys:cacheKeys,entryLimit:CACHE_LIMIT,characterLimit:CACHE_CHARS,keyLimit:CACHE_KEYS};}
function scoped(input){const a=s.getArticle(input.id);s.target(a.accountId,a.blogId);if(input.accountId!==a.accountId||input.blogId!==a.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);return a;}
function auditArticle(a){
 if(typeof a.body!=='string'||!a.body.trim())s.fail('Naskah artikel tidak lengkap. Pulihkan isi sebelum audit editorial.',409);
 const editorial=metadata(a),c=content(a),cfg=require('../multiconfig'),ownHosts=new Set();for(const accountId of cfg.listAccounts())for(const blog of cfg.getAccountBlogs(accountId))try{ownHosts.add(new URL(blog.url).hostname.replace(/^www\./,''));}catch{}
 const externalLinks=c.links.filter(link=>!ownHosts.has(new URL(link).hostname.replace(/^www\./,''))),base=fingerprint(a,c.words).base,matches=[],issues=[];
 const all=s.listArticles().filter(x=>x.id!==a.id);let compared=0,truncated=c.words.length>WORD_LIMIT;const incomplete=all.filter(x=>typeof x.body!=='string'||!x.body.trim()).length;
 // Compare all exact titles/bodies; near-duplicate checks are limited to recent local articles.
 const title=normalized(a.title).join(' '),body=normalized(a.body).join(' '),exact=new Set();
 for(const x of all){const sameTitle=!!title&&title===normalized(x.title).join(' '),sameBody=!!body&&typeof x.body==='string'&&body===normalized(x.body).join(' ');if(sameTitle||sameBody){exact.add(x.id);matches.push({articleId:x.id,accountId:x.accountId,blogId:x.blogId,kind:sameBody?'exact-body':'exact-title',score:1});}}
 for(const x of all.slice(-LIMIT)){if(exact.has(x.id)||typeof x.body!=='string'||!x.body.trim())continue;const fp=fingerprint(x);truncated||=fp.truncated;const b=fp.base;compared++;if(base.size<15||b.size<15)continue;let common=0;for(const k of base)if(b.has(k))common++;const score=common/Math.min(base.size,b.size);if(score>=0.35)matches.push({articleId:x.id,accountId:x.accountId,blogId:x.blogId,kind:'shared-phrases',score:Math.round(score*1000)/1000});}
 const high=matches.some(x=>x.kind!=='shared-phrases'||x.score>=0.70);
 if(high)issues.push('Judul/isi sama atau bagian teks sangat mirip dengan artikel lokal lain.');
 if(!externalLinks.length)issues.push('Belum ada tautan sumber HTTP(S) eksternal pada isi artikel.');
 const warnings=[];if(editorial&&!a.featuredImageUrl)warnings.push('Featured image belum tersedia. Tambahkan gambar asli/berizin atau catat alasan editorial mengapa tidak memakai gambar.');else if(editorial&&!a.featuredImageAlt?.trim())warnings.push('Alt text featured image belum tersedia.');if(editorial&&a.featuredImageCaption&&s.renderArticle(a,{hero:true}).changes.featuredCaption==='inline-review')warnings.push('Featured image caption tidak dapat disisipkan pada posisi inline; periksa caption yang terlihat pada artikel.');if(c.words.length<200)warnings.push('Artikel pendek: periksa kecukupan informasi, bukan target jumlah kata.');
 if(matches.some(x=>x.kind==='shared-phrases'&&x.score<0.70))warnings.push('Ada kemiripan frasa; tinjau apakah konteks dan kontribusi editorial berbeda.');
 if(incomplete)warnings.push(incomplete+' arsip lokal tanpa naskah lengkap; kemiripan isi tidak dapat diperiksa untuk arsip tersebut.');
 if(all.length>LIMIT||truncated)warnings.push('Perbandingan frasa dibatasi 500 artikel terbaru dan 8000 kata per artikel; cek arsip/sumber eksternal secara manual.');
 if(editorial?.openQuestions)warnings.push('Kandidat mencatat pertanyaan atau konflik fakta: '+editorial.openQuestions.slice(0,2000));
 const nums=v=>[...new Set(String(v||'').replace(/https?:\/\/[^\s<>]+/gi,' ').match(/\b\d+(?:[.,]\d+)*%?/g)||[])].slice(0,150);
 const notes=(editorial?.sourceHints||[]).map(x=>x.notes).join('\n'),suppliedNumbers=nums(notes),articleNumbers=nums(c.plain),notInNotes=articleNumbers.filter(n=>!suppliedNumbers.includes(n));
 const numericExpressions=require('./numeric-facts').hints(notes,a.title+'\n'+require('./numeric-facts').visible(a.body));
 const mediaAudit=editorial?require('./news-media').audit(a):null;
 if(mediaAudit?.warnings.some(w=>w.startsWith('Invalid stored ')))warnings.push('Metadata media tersimpan tidak valid; perbaiki sebelum publikasi otomatis.');
 return {mediaAudit,editorialStandard:editorial?require('./news-writing-standard').inspect(a):null,factHints:{suppliedNumbers,articleNumbers,notInNotes,numericExpressions,note:'Number tokens only; additional reporting may legitimately contain new numbers. Check facts against original sources.'},articleId:a.id,revision:digest(a),requiresReview:!!editorial,wordCount:c.words.length,sourceLinks:externalLinks.slice(0,100),matches:matches.sort((x,y)=>y.score-x.score).slice(0,30),exactCompared:all.length,phraseCompared:compared,incompleteArchiveCount:incomplete,issues,warnings,risk:issues.length?'high':warnings.length?'needs-review':'no-automatic-flags',policyVerified:false,note:'Analisis kemiripan teks lokal, bukan plagiarisme web, verifikasi fakta, atau persetujuan AdSense. Ambang kemiripan adalah aturan editorial internal.'};
}
function decision(a,report=auditArticle(a)){
 const r=s.read(STORE,[]).find(x=>x.articleId===a.id),mode=require('./news-editorial-policy').effective(a);
 const approved=!!r&&r.revision===report.revision&&policies.every(k=>r.checks?.[k]===true)&&!report.issues.length;
 // Automated checks cannot verify rights, factual accuracy, or monetization eligibility.
 const autoBlockers=report.warnings.filter(w=>/Featured image|Alt text|pertanyaan atau konflik fakta|kemiripan frasa|dibatasi 500|arsip lokal tanpa naskah|Metadata media tersimpan tidak valid/.test(w));
 const classificationResult=classification(a),news=!!classificationResult.editorial;
 const requiresReview=news&&(mode!=='auto'||autoBlockers.length>0||report.issues.length>0);
 return {...report,mode,classification:classificationResult.kind,editorialApplies:news,requiresReview,review:r||null,approved,autoBlockers,publishAllowed:!news||!report.issues.length&&(approved||mode==='auto'&&!autoBlockers.length)};
}
function status(input){return decision(scoped(input));}
function approve(input){
 const a=scoped(input);if(!metadata(a))s.fail('Artikel ini bukan draft berita dengan peninjauan RC78.',409);
 if(input.confirm!==true||policies.some(k=>input.checks?.[k]!==true))s.fail('Peninjauan manusia dan semua konfirmasi editorial diperlukan.');
 const report=auditArticle(a);if(input.revision!==report.revision)s.fail('Artikel berubah. Periksa versi terbaru.',409);if(report.issues.length)s.fail('Selesaikan temuan risiko tinggi sebelum menyetujui draft.',409);
 const review={articleId:a.id,revision:report.revision,checks:Object.fromEntries(policies.map(k=>[k,true])),reviewedAt:new Date().toISOString(),reviewer:'dashboard-admin',note:s.text(input.note??'',2000,'Catatan review')};
 s.mutate(STORE,[],rows=>[...rows.filter(x=>x.articleId!==a.id),review]);return status(input);
}
function assertPublish(a){
 if(!metadata(a))return;
 const r=decision(a);
 if(!r.publishAllowed){if(r.issues.length)s.fail('Draft berita memerlukan persetujuan editorial; selesaikan temuan risiko tinggi sebelum publikasi.',409);s.fail('Draft berita memerlukan persetujuan editorial atas versi terbaru melalui dashboard.',409);}
}
function list(t){s.target(t.accountId,t.blogId);const tasks=s.read('muse-tasks',[]);return s.listArticles().filter(a=>a.accountId===t.accountId&&a.blogId===t.blogId&&metadata(a,tasks)).slice().reverse().map(a=>({id:a.id,title:a.title,status:a.status}));}
module.exports={cacheInfo,classification,metadata,status,approve,assertPublish,list,digest,auditArticle,decision};
