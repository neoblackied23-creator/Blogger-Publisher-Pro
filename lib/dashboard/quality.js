'use strict';
const crypto=require('node:crypto'),{marked}=require('marked'),s=require('./studio'),seo=require('./seo');
const STORE='content-quality-policies',same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const NOTE='Audit heuristik Markdown lokal, bukan pengecekan fakta, plagiarisme, AI detector, atau jaminan SEO. HTML mentah tidak dianalisis penuh.';
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const normalize=v=>v.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const words=v=>v.match(/[\p{L}\p{N}]+/gu)||[];
function policy(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).find(x=>same(x,input))||{accountId:input.accountId,blogId:input.blogId,minWords:0,maxWords:0,watchTerms:[]};}
function savePolicy(input){
 policy(input);
 const minWords=input.minWords??0,maxWords=input.maxWords??0;
 if(![minWords,maxWords].every(n=>Number.isInteger(n)&&n>=0&&n<=50000)||(maxWords&&minWords>maxWords))s.fail('Batas kata 0–50000, gunakan 0 untuk nonaktif.');
 if(!Array.isArray(input.watchTerms)||input.watchTerms.length>50)s.fail('Maksimal 50 istilah pantauan.');
 const watchTerms=[...new Map(input.watchTerms.map(t=>{const v=s.text(t,100,'Istilah pantauan',true);return [normalize(v),v];})).values()];
 const p={accountId:input.accountId,blogId:input.blogId,minWords,maxWords,watchTerms};s.write(STORE,[...s.read(STORE,[]).filter(x=>!same(x,input)),p]);return p;
}
function source(input){s.target(input.accountId,input.blogId);const a=s.getArticle(input.id);if(!a||!same(a,input))s.fail('Artikel tidak ditemukan pada blog ini.',404);return a;}
function revision(a){return hash([a.id,a.updatedAt,a.status,a.title,a.description,a.body]);}
function descriptionFor(plain){const v=plain.replace(/\s+/g,' ').trim();if(v.length<=155)return v;return v.slice(0,154).replace(/\s+\S*$/,'').trim()+'…';}
function duplicates(rows){const m=new Map();for(const x of rows){const k=normalize(x);if(!k)continue;const old=m.get(k);m.set(k,{text:x.slice(0,180),count:(old?.count||0)+1});}return [...m.values()].filter(x=>x.count>1).slice(0,50);}
function analyze(a,p){
 const md=seo.inspectMarkdown(a.body),paras=[];marked.walkTokens(marked.lexer(a.body),t=>{if(t.type==='paragraph')paras.push(t.text);});
 const count=words(md.plain).length,headingDuplicates=duplicates(md.headings.map(h=>h.text)),paragraphDuplicates=duplicates(paras);
 let previous=1;const skips=[];for(const h of md.headings){if(h.depth>previous+1)skips.push({from:previous,to:h.depth,text:h.text.slice(0,180)});previous=h.depth;}
 const longParagraphs=paras.filter(x=>words(x).length>150).length,missingAlt=md.images.filter(x=>!x.alt.trim()).length;
 const avg=Math.round(count/Math.max(1,md.plain.split(/[.!?]+(?:\s|$)/).filter(x=>x.trim()).length)*10)/10;
 const plain=normalize(a.title+' '+md.plain+' '+(a.description||''));
 const watch=p.watchTerms.map(term=>{const literal=normalize(term).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const n=[...plain.matchAll(new RegExp('(?<![\\p{L}\\p{N}])'+literal+'(?![\\p{L}\\p{N}])','gu'))].length;return {term,count:n};});
 const issues=[];const flag=(condition,code,message)=>{if(condition)issues.push({code,message});};
 flag(p.minWords&&count<p.minWords,'min-words','Jumlah kata di bawah preferensi blog.');
 flag(p.maxWords&&count>p.maxWords,'max-words','Jumlah kata di atas preferensi blog.');
 flag(a.title.length<30||a.title.length>65,'title-length','Pertimbangkan judul 30–65 karakter; bukan syarat publikasi.');
 flag(!a.description,'missing-description','Deskripsi belum diisi.');
 flag(a.description&&a.description.length<70,'short-description','Deskripsi relatif pendek.');
 flag(count>=300&&!md.headings.some(h=>h.depth===2),'missing-subheading','Pertimbangkan subjudul H2 untuk artikel panjang.');
 flag(md.headings.some(h=>h.depth===1),'body-h1','H1 di isi artikel dapat menduplikasi judul dari tema Blogger.');
 flag(skips.length,'heading-level','Ada lompatan level heading.');
 flag(headingDuplicates.length,'duplicate-heading','Subjudul berulang.');
 flag(paragraphDuplicates.length,'duplicate-paragraph','Paragraf identik berulang.');
 flag(longParagraphs,'long-paragraph','Ada paragraf lebih dari 150 kata.');
 flag(avg>25,'long-sentence','Rata-rata kalimat relatif panjang (perkiraan).');
 flag(missingAlt,'missing-alt','Ada gambar Markdown tanpa alt text.');
 flag(watch.some(x=>x.count),'watch-terms','Istilah pantauan ditemukan; tidak dihapus otomatis.');
 return {wordCount:count,paragraphCount:paras.length,headings:md.headings.map(h=>({depth:h.depth,text:h.text.slice(0,180)})),headingDuplicates,paragraphDuplicates,skips,longParagraphs,missingAlt,averageWordsPerSentence:avg,watch,issues,metadata:{title:a.title,description:a.description||'',suggestedDescription:descriptionFor(md.plain),slugSuggestion:seo.slugify(a.title)},rawHtml:md.rawHtml,note:NOTE};
}
function audit(input){
 const p=policy(input);
 const a=input.id!==undefined?source(input):{title:s.text(input.title,250,'Judul',true),body:s.text(input.body,100000,'Isi',true),description:s.text(input.description??'',160,'Deskripsi')};
 return {...analyze(a,p),policy:p,...(a.id?{articleId:a.id,revision:revision(a)}:{})};
}
const options=['normalizeBlankLines','demoteH1','fillDescription'];
function formatOptions(input){
 if(!input.options||typeof input.options!=='object'||Array.isArray(input.options)||Object.keys(input.options).some(k=>!options.includes(k)||typeof input.options[k]!=='boolean'))s.fail('Opsi format tidak valid.');
 return Object.fromEntries(options.map(k=>[k,input.options[k]===true]));
}
function preview(input){
 const a=source(input),opts=formatOptions(input),changes=[],skipped=[];let body=a.body,description=a.description||'';
 const md=seo.inspectMarkdown(body);
 if(md.rawHtml&&(opts.normalizeBlankLines||opts.demoteH1))skipped.push('Format isi dilewati karena HTML mentah.');
 else{
  const ts=marked.lexer(body);let offset=0,valid=true;const edits=[];
  for(const [i,t] of ts.entries()){
   if(typeof t.raw!=='string'||!body.startsWith(t.raw,offset)){valid=false;break;}
   if(opts.normalizeBlankLines&&t.type==='space'&&/^\n{3,}$/.test(t.raw)&&['paragraph','heading'].includes(ts[i-1]?.type)&&['paragraph','heading'].includes(ts[i+1]?.type))edits.push({start:offset,end:offset+t.raw.length,value:'\n\n',type:'blank'});
   if(opts.demoteH1&&t.type==='heading'&&t.depth===1&&/^# [^\n]/.test(t.raw))edits.push({start:offset,end:offset+1,value:'##',type:'h1'});
   offset+=t.raw.length;
  }
  if(!valid||offset!==body.length)skipped.push('Format dilewati: offset Markdown tidak dapat diverifikasi.');
  else{
   const applyEdits=es=>{let b=body;for(const e of [...es].sort((x,y)=>y.start-x.start))b=b.slice(0,e.start)+e.value+b.slice(e.end);return b;};
   const blanks=edits.filter(x=>x.type==='blank'),h1=edits.filter(x=>x.type==='h1');
   if(blanks.length&&marked.parse(applyEdits(blanks))!==marked.parse(body)){skipped.push('Spasi dilewati karena hasil render berbeda.');}
   else if(blanks.length)changes.push({type:'blank-lines',count:blanks.length});
   const accepted=changes.length?blanks:[];
   // Validate the only allowed HTML change: explicit top-level ATX H1 to H2.
   const before=marked.parse(applyEdits(accepted)),candidate=applyEdits([...accepted,...h1]);
   if(h1.length&&marked.parse(candidate)!==before.replace(/<h1>([\s\S]*?)<\/h1>/g,'<h2>$1</h2>'))skipped.push('H1 dilewati karena hasil render tidak sesuai perubahan yang diizinkan.');
   else if(h1.length){accepted.push(...h1);changes.push({type:'demote-h1',count:h1.length});}
   body=applyEdits(accepted);
  }
 }
 if(opts.fillDescription&&!description){const v=descriptionFor(md.plain);if(v){description=v;changes.push({type:'fill-description',count:1});}}
 if(body.length>100000)s.fail('Hasil format melebihi batas artikel.');
 const r={articleId:a.id,revision:revision(a),title:a.title,body,description,changes,skipped,changed:body!==a.body||description!==(a.description||'')};
 return {...r,previewToken:hash([r,opts]),note:NOTE};
}
function apply(input){
 const a=source(input);if(['queued','uncertain'].includes(a.status))s.fail('Artikel diantrekan atau belum pasti; periksa dahulu.',409);
 const r=preview(input);if(r.previewToken!==input.previewToken)s.fail('Artikel atau opsi berubah. Buat preview baru.',409);
 if(!r.changed)return {articleId:a.id,status:a.status,changed:false,changes:r.changes,skipped:r.skipped};
 const saved=s.saveArticle({...a,body:r.body,description:r.description},a.id);return {articleId:saved.id,status:saved.status,changed:true,changes:r.changes,skipped:r.skipped};
}
module.exports={policy,savePolicy,audit,preview,apply,options};
