'use strict';
const crypto=require('node:crypto'),s=require('./studio'),{parseDocument}=require('htmlparser2');
const STORE='news-reviews',LIMIT=500,WORD_LIMIT=8000;
const policies=['facts','originalValue','rights','sources','sensitiveContent'];
const normalized=v=>String(v||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
// Older Muse news drafts retain their original task identity even before RC78.
function metadata(a,tasks){
 if(a.newsEditorial)return a.newsEditorial;
 if(!a.sourceTaskId)return null;
 const t=(tasks||s.read('muse-tasks',[])).find(x=>x.id===a.sourceTaskId&&x.accountId===a.accountId&&x.blogId===a.blogId);
 if(!t||!(t.newsEditorialRequired||t.newsTask||t.newsVideoId))return null;
 return {eventKey:t.newsEventKey||'',storyId:t.newsStoryId||null,angle:t.topic||'',openQuestions:t.newsResearchSnapshot?.openQuestions||'',sourceHints:(t.newsResearchSnapshot?.sources||[]).slice(0,15).map(x=>({url:x.originalUrl||x.url,notes:x.notes,publishedAt:x.publishedAt}))};
}
function digest(a){return crypto.createHash('sha256').update(JSON.stringify([a.accountId,a.blogId,a.title,a.body,a.description,a.labels,a.featuredImageUrl,a.featuredImageAlt,a.affiliateLinks,a.affiliateDisclosure,a.faqSchemaEnabled,a.sourceTaskId,metadata(a)])).digest('hex');}
function shingles(words){const out=new Set();for(let i=0;i+4<words.length;i++)out.add(words.slice(i,i+5).join(' '));return out;}
function content(a){
 const doc=parseDocument(s.renderMarkdown(a.body)),stack=[doc],parts=[],links=[];
 while(stack.length){const n=stack.pop();if(n.type==='text')parts.push(n.data);if(n.name==='a'&&n.attribs?.href)try{const u=new URL(n.attribs.href);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)links.push(u.href);}catch{}if(n.children)stack.push(...n.children.slice().reverse());}
 const words=normalized(parts.join(' '));return{words,links:[...new Set(links)]};
}
function scoped(input){const a=s.getArticle(input.id);s.target(a.accountId,a.blogId);if(input.accountId!==a.accountId||input.blogId!==a.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);return a;}
function auditArticle(a){
 const editorial=metadata(a),c=content(a),cfg=require('../multiconfig'),ownHosts=new Set();for(const accountId of cfg.listAccounts())for(const blog of cfg.getAccountBlogs(accountId))try{ownHosts.add(new URL(blog.url).hostname.replace(/^www\./,''));}catch{}
 const externalLinks=c.links.filter(link=>!ownHosts.has(new URL(link).hostname.replace(/^www\./,''))),base=shingles(c.words.slice(0,WORD_LIMIT)),matches=[],issues=[];
 const all=s.listArticles().filter(x=>x.id!==a.id);let compared=0,truncated=c.words.length>WORD_LIMIT;
 // Compare all exact titles/bodies; near-duplicate checks are limited to recent local articles.
 const title=normalized(a.title).join(' '),body=normalized(a.body).join(' '),exact=new Set();
 for(const x of all){const sameTitle=title===normalized(x.title).join(' '),sameBody=body===normalized(x.body).join(' ');if(sameTitle||sameBody){exact.add(x.id);matches.push({articleId:x.id,accountId:x.accountId,blogId:x.blogId,kind:sameBody?'exact-body':'exact-title',score:1});}}
 for(const x of all.slice(-LIMIT)){if(exact.has(x.id))continue;const w=content(x).words;truncated||=w.length>WORD_LIMIT;const b=shingles(w.slice(0,WORD_LIMIT));compared++;if(base.size<15||b.size<15)continue;let common=0;for(const k of base)if(b.has(k))common++;const score=common/Math.min(base.size,b.size);if(score>=0.35)matches.push({articleId:x.id,accountId:x.accountId,blogId:x.blogId,kind:'shared-phrases',score:Math.round(score*1000)/1000});}
 const high=matches.some(x=>x.kind!=='shared-phrases'||x.score>=0.70);
 if(high)issues.push('Judul/isi sama atau bagian teks sangat mirip dengan artikel lokal lain.');
 if(!externalLinks.length)issues.push('Belum ada tautan sumber HTTP(S) eksternal pada isi artikel.');
 const warnings=[];if(c.words.length<200)warnings.push('Artikel pendek: periksa kecukupan informasi, bukan target jumlah kata.');
 if(matches.some(x=>x.kind==='shared-phrases'&&x.score<0.70))warnings.push('Ada kemiripan frasa; tinjau apakah konteks dan kontribusi editorial berbeda.');
 if(all.length>LIMIT||truncated)warnings.push('Perbandingan frasa dibatasi 500 artikel terbaru dan 8000 kata per artikel; cek arsip/sumber eksternal secara manual.');
 if(editorial?.openQuestions)warnings.push('Kandidat mencatat pertanyaan atau konflik fakta: '+editorial.openQuestions.slice(0,2000));
 const nums=v=>[...new Set(String(v||'').match(/\b\d+(?:[.,]\d+)*%?/g)||[])].slice(0,150);
 const suppliedNumbers=nums((editorial?.sourceHints||[]).map(x=>x.notes).join(' ')),articleNumbers=nums(a.body),notInNotes=articleNumbers.filter(n=>!suppliedNumbers.includes(n));
 return {factHints:{suppliedNumbers,articleNumbers,notInNotes,note:'Number tokens only; additional reporting may legitimately contain new numbers. Check facts against original sources.'},articleId:a.id,revision:digest(a),requiresReview:!!editorial,wordCount:c.words.length,sourceLinks:externalLinks.slice(0,100),matches:matches.sort((x,y)=>y.score-x.score).slice(0,30),exactCompared:all.length,phraseCompared:compared,issues,warnings,risk:issues.length?'high':warnings.length?'needs-review':'no-automatic-flags',policyVerified:false,note:'Analisis kemiripan teks lokal, bukan plagiarisme web, verifikasi fakta, atau persetujuan AdSense. Ambang kemiripan adalah aturan editorial internal.'};
}
function status(input){const a=scoped(input),report=auditArticle(a),r=s.read(STORE,[]).find(x=>x.articleId===a.id);return {...report,review:r||null,approved:!!r&&r.revision===report.revision&&policies.every(k=>r.checks?.[k]===true)&&!report.issues.length};}
function approve(input){
 const a=scoped(input);if(!metadata(a))s.fail('Artikel ini bukan draft berita dengan peninjauan RC78.',409);
 if(input.confirm!==true||policies.some(k=>input.checks?.[k]!==true))s.fail('Peninjauan manusia dan semua konfirmasi editorial diperlukan.');
 const report=auditArticle(a);if(input.revision!==report.revision)s.fail('Artikel berubah. Periksa versi terbaru.',409);if(report.issues.length)s.fail('Selesaikan temuan risiko tinggi sebelum menyetujui draft.',409);
 const review={articleId:a.id,revision:report.revision,checks:Object.fromEntries(policies.map(k=>[k,true])),reviewedAt:new Date().toISOString(),reviewer:'dashboard-admin',note:s.text(input.note??'',2000,'Catatan review')};
 s.mutate(STORE,[],rows=>[...rows.filter(x=>x.articleId!==a.id),review]);return status(input);
}
function assertPublish(a){
 if(!metadata(a))return;
 const r=s.read(STORE,[]).find(x=>x.articleId===a.id);
 if(!r||r.revision!==digest(a)||policies.some(k=>r.checks?.[k]!==true))s.fail('Draft berita memerlukan persetujuan editorial atas versi terbaru melalui dashboard.',409);
 if(auditArticle(a).issues.length)s.fail('Draft berita memiliki temuan risiko tinggi baru; tinjau sebelum publikasi.',409);
}
function list(t){s.target(t.accountId,t.blogId);const tasks=s.read('muse-tasks',[]);return s.listArticles().filter(a=>a.accountId===t.accountId&&a.blogId===t.blogId&&metadata(a,tasks)).slice().reverse().map(a=>({id:a.id,title:a.title,status:a.status}));}
module.exports={metadata,status,approve,assertPublish,list,digest,auditArticle};
