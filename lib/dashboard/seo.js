'use strict';
const {marked}=require('marked'),s=require('./studio'),research=require('./research');
const {getAccountBlogs}=require('../multiconfig');
const STOP=new Set(['yang','dan','untuk','dengan','dari','dalam','pada','ini','itu','cara','the','and','with','for','how','your','apa','lebih','atau','adalah','tentang']);
const words=v=>(String(v).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);
function tokens(v){return [...new Set(words(v).filter(x=>x.length>=3&&!STOP.has(x)))];}
function safeUrl(value){try{const u=new URL(value);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return u.href.replace(/[()<> ]/g,m=>'%'+m.charCodeAt(0).toString(16).toUpperCase());}catch{}return null;}
function normalizedUrl(value){try{const u=new URL(value);u.hash='';return u.href;}catch{return null;}}
function origin(value){try{return new URL(value).origin;}catch{return null;}}
function countPhrase(all,query){const q=words(query);if(!q.length)return 0;let count=0;for(let i=0;i<=all.length-q.length;i++){if(q.every((v,j)=>v===all[i+j]))count++;}return count;}
function slugify(title){return title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'');}
function inspectMarkdown(body){
 const headings=[],links=[],images=[],plain=[];let rawHtml=false;
 marked.walkTokens(marked.lexer(body),t=>{
  if(t.type==='heading')headings.push({depth:t.depth,text:t.text});
  if(t.type==='link')links.push({url:t.href,text:t.text});
  if(t.type==='image')images.push({url:t.href,alt:t.text||''});
  if(t.type==='html')rawHtml=true;
  if(['text','escape'].includes(t.type)&&(!t.tokens||!t.tokens.length))plain.push(t.text||'');
 });
 return {headings,links,images,plain:plain.join(' ').replace(/\s+/g,' ').trim(),rawHtml};
}
function audit(input,articles=s.listArticles()){
 const title=s.text(input.title,250,'Judul',true),body=s.text(input.body,100000,'Isi',true),keyword=s.text(input.keyword||'',300,'Keyword'),desc=s.text(input.description||'',160,'Deskripsi');
 const related=input.secondaryKeywords??[];if(!Array.isArray(related)||related.length>30)s.fail('Maksimal 30 keyword tambahan.');
 const secondary=[...new Set(related.map(x=>s.text(x,150,'Keyword tambahan',true)))];
 const targetDensity=input.targetDensity;if(targetDensity!==undefined&&(typeof targetDensity!=='number'||!Number.isFinite(targetDensity)||targetDensity<0||targetDensity>100))s.fail('Target density harus 0–100%.');
 const md=inspectMarkdown(body),all=words(md.plain),wordCount=all.length,headings=md.headings.filter(h=>h.depth===2||h.depth===3).length;
 const description=desc||Array.from(md.plain).slice(0,155).join('').trim().replace(/\s+\S*$/,'').trim()||title.slice(0,150);
 const query=new Set(tokens(title+' '+keyword+' '+secondary.join(' ')+' '+md.plain.slice(0,2000)));
 const current=articles.find(a=>a.id===input.id&&a.accountId===input.accountId&&a.blogId===input.blogId);
 const scoped=articles.filter(a=>a.accountId===input.accountId&&a.blogId===input.blogId&&a.remoteStatus==='published'&&safeUrl(a.remoteUrl));
 const already=new Set(md.links.map(l=>normalizedUrl(l.url)).filter(Boolean));
 const links=scoped.filter(a=>a.id!==input.id&&normalizedUrl(a.remoteUrl)!==normalizedUrl(current?.remoteUrl)&&!already.has(normalizedUrl(a.remoteUrl))&&!body.includes(a.remoteUrl)).map(a=>({title:a.title,url:safeUrl(a.remoteUrl),score:tokens(a.title).filter(x=>query.has(x)).length})).filter(a=>a.score>0).sort((a,b)=>b.score-a.score).filter((a,i,rows)=>rows.findIndex(b=>b.url===a.url)===i).slice(0,3);
 let blogUrl;try{blogUrl=getAccountBlogs(input.accountId).find(b=>String(b.blogId)===input.blogId)?.url;}catch{}
 const blogOrigins=new Set([origin(blogUrl),...scoped.map(a=>origin(a.remoteUrl))].filter(Boolean));
 const dossier=input.researchId?research.get({accountId:input.accountId,blogId:input.blogId,id:input.researchId}):null;
 const sources=new Map((dossier?.sources||[]).map(src=>[normalizedUrl(src.url),src]));
 const seen=new Set();
 const linkAudit=md.links.map(l=>{const url=safeUrl(l.url),key=normalizedUrl(url),duplicate=key?seen.has(key):false;if(key)seen.add(key);const src=sources.get(key);return {...l,kind:!url?'relative-or-unsupported':blogOrigins.has(origin(url))?'internal':blogOrigins.size?'external':'unclassified',duplicate,sourceMatch:!!src,reviewedBySubmitter:src?.reviewedBySubmitter===true};});
 const count=countPhrase(all,keyword),density=wordCount&&keyword?Math.round(count*words(keyword).length/wordCount*10000)/100:0;
 const titleMatch=!!countPhrase(words(title),keyword);
 const structure={h1:md.headings.filter(h=>h.depth===1).length,h2:md.headings.filter(h=>h.depth===2).length,h3:md.headings.filter(h=>h.depth===3).length,skips:md.headings.filter((h,i)=>i>0&&h.depth>md.headings[i-1].depth+1).length};
 const format=s.renderArticle({title,body}).changes;
 const checks=[{label:'Judul tidak diulang dalam isi dan tanpa H1 body',pass:!format.removedTitle&&!format.demotedH1},{label:'Judul 30–65 karakter',pass:title.length>=30&&title.length<=65},{label:'Deskripsi 70–160 karakter',pass:description.length>=70&&description.length<=160},{label:'Subjudul terstruktur',pass:headings>=2},{label:'Keyword muncul dalam judul',pass:!keyword||titleMatch},{label:'Minimal 300 kata',pass:wordCount>=300},{label:'Tidak ada lompatan level heading',pass:structure.skips===0&&!format.adjustedLevels},{label:'Gambar memiliki alt text',pass:md.images.every(i=>i.alt.trim())},{label:'Tidak ada URL relatif/tidak didukung',pass:linkAudit.every(l=>l.kind!=='relative-or-unsupported')}];
 const markdown=links.length?'\n\n## Baca juga\n\n'+links.map(x=>'- ['+x.title.replace(/[\[\]\\\r\n]/g,' ')+']('+x.url+')').join('\n'):'';
 return {words:wordCount,headings,description,checks,links,markdown,score:Math.round(checks.filter(c=>c.pass).length/checks.length*100),metadata:{title,description,slugSuggestion:slugify(title)},keyword:{phrase:keyword,occurrences:count,density, ...(targetDensity!==undefined?{targetDensity}:{}),inTitle:titleMatch,inDescription:!!countPhrase(words(description),keyword),inHeading:md.headings.some(h=>countPhrase(words(h.text),keyword)>0),secondary:secondary.map(phrase=>({phrase,occurrences:countPhrase(all,phrase)}))},structure,formatChanges:format,images:{total:md.images.length,missingAlt:md.images.filter(i=>!i.alt.trim()).length},readability:{averageWordsPerSentence:wordCount?Math.round(wordCount/Math.max(1,(md.plain.match(/[.!?]+(?=\s|$)/g)||[]).length)*10)/10:0},linkAudit,sourceSummary:{dossierId:dossier?.id||null,listed:sources.size,matched:linkAudit.filter(l=>l.sourceMatch).length,reviewedBySubmitter:linkAudit.filter(l=>l.reviewedBySubmitter).length},limitations:{rawHtml:md.rawHtml,networkChecked:false,score:'Local heuristic, not a search ranking or fact check. Markdown links only; URLs are not fetched.'}};
}
module.exports={audit,safeUrl,inspectMarkdown,slugify};
