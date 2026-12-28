'use strict';
const {parseDocument}=require('htmlparser2'),s=require('./studio');
function owned(a){s.target(a.accountId,a.blogId);const rows=s.listArticles().filter(x=>x.accountId===a.accountId&&x.blogId===a.blogId),article=rows.find(x=>x.id===a.articleId);if(!article)s.fail('Artikel tidak ditemukan.',404);return {rows,article};}
function tokens(text){return new Set(s.contentKey(text).match(/[\p{L}\p{N}]{3,}/gu)||[]);}
function audit(a){
 const {rows,article}=owned(a),needle=tokens(a.keyword||article.title),overlap=[];
 for(const x of rows){if(x.id===article.id)continue;const other=tokens(x.title+' '+(x.labels||[]).join(' ')),common=[...needle].filter(t=>other.has(t)),score=needle.size?common.length/needle.size:0;if(score>=.5)overlap.push({articleId:x.id,title:x.title,overlap:Math.round(score*100),terms:common.slice(0,20)});}
 const html=s.renderMarkdown(article.body),doc=parseDocument(html),links=[],images=[];function visit(nodes){for(const n of nodes||[]){if(n.name==='a'&&n.attribs?.href)links.push(n.attribs.href);if(n.name==='img')images.push({altPresent:!!n.attribs?.alt?.trim()});visit(n.children);}}visit(doc.children);
 const known=new Set(rows.filter(x=>x.remoteUrl).map(x=>x.remoteUrl.split('#')[0])),linkSummary={total:links.length,knownLocal:0,unverified:0,invalid:0};
 for(const l of links){if(l.startsWith('#')){linkSummary.unverified++;continue;}try{const url=new URL(l);if(!['http:','https:','mailto:'].includes(url.protocol)||url.username||url.password)linkSummary.invalid++;else if(known.has(url.href.split('#')[0]))linkSummary.knownLocal++;else linkSummary.unverified++;}catch{linkSummary.unverified++;}}
 const jsonld=[];for(const m of article.body.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)){try{const j=JSON.parse(m[1]);jsonld.push({validJson:true,hasContext:!!j?.['@context'],hasType:!!j?.['@type']||Array.isArray(j?.['@graph'])});}catch{jsonld.push({validJson:false});}}
 const age=Math.floor((Date.now()-Date.parse(article.updatedAt||article.createdAt))/86400000);
 return{articleId:article.id,keywordOverlap:overlap.sort((a,b)=>b.overlap-a.overlap).slice(0,30),linkSummary,missingAlt:images.filter(x=>!x.altPresent).length,imageCount:images.length,jsonLd:jsonld.slice(0,20),ageDays:Number.isFinite(age)?age:null,reviewSuggested:age>=180,notes:['Overlap is lexical, not evidence of search ranking cannibalization. No external link requests; broken links are not verified. JSON-LD checks syntax and keys only; Blogger renderer removes scripts.']};
}
module.exports={audit};
