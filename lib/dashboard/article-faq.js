'use strict';
const crypto=require('node:crypto'),{parseDocument,DomUtils:d}=require('htmlparser2');
const s=require('./studio');
const clean=t=>String(t).replace(/\s+/g,' ').trim();
const section=/^(?:faq(?:s)?|frequently asked questions(?: \(faq\))?|pertanyaan umum|pertanyaan yang sering diajukan(?: \(faq\))?|tanya jawab)\s*:?$/i;
const heading=n=>/^h[1-6]$/.test(n.name||'')?Number(n.name[1]):0;
function extract(html){
 const nodes=parseDocument(html).children,questions=[],issues=[],seen=new Set();
 let level=0,current=null,found=false;
 function finish(){
  if(!current)return;
  const {name,texts}=current;const answer=clean(texts.join(' ')),key=name.normalize('NFKC').toLowerCase();
  if(!name||name.length>300||!answer||answer.length>5000)issues.push('Pertanyaan atau jawaban kosong/terlalu panjang.');
  else if(seen.has(key))issues.push('Pertanyaan berulang: '+name);
  else{seen.add(key);questions.push({'@type':'Question',name,acceptedAnswer:{'@type':'Answer',text:answer}});}
  current=null;
 }
 for(const n of nodes){
  const h=heading(n),t=clean(d.textContent(n));
  if(h&&section.test(t)){finish();found=true;level=h;continue;}
  if(!level)continue;
  if(h){finish();if(h<=level){level=0;continue;}current={name:t,texts:[]};}
  else if(current&&t&&['p','ul','ol','blockquote','div','table'].includes(n.name))current.texts.push(t);
 }
 finish();
 if(!found)issues.push('Tambahkan bagian FAQ / Frequently Asked Questions / Pertanyaan Umum sebagai heading.');
 if(!questions.length)issues.push('Tidak ada pasangan pertanyaan dan jawaban yang valid. Gunakan subheading dan paragraf jawaban.');
 if(questions.length>20)issues.push('Maksimal 20 pertanyaan untuk schema ini.');
 const valid=issues.length===0,schema=valid?{'@context':'https://schema.org','@type':'FAQPage',mainEntity:questions}:null;
 return {valid,questionCount:questions.length,issues,schema};
}
function script(schema){return '<script type="application/ld+json">'+JSON.stringify(schema).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'</script>';}
function article(input){s.target(input.accountId,input.blogId);const a=s.getArticle(input.id);if(a.accountId!==input.accountId||a.blogId!==input.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);return a;}
function preview(input){
 const a=article(input),html=require('./article-render').normalize(s.renderMarkdown(a.body),a).html,r=extract(html);
 return {...r,enabled:a.faqSchemaEnabled===true,previewToken:crypto.createHash('sha256').update(JSON.stringify([a.id,a.title,a.body,a.updatedAt,a.faqSchemaEnabled===true])).digest('hex'),note:'Schema berasal dari FAQ yang terlihat. CMS dapat menghapus JSON-LD; hasil rich result tidak dijamin.'};
}
function set(input){
 const a=article(input),p=preview(input);
 if(input.confirm!==true||typeof input.enabled!=='boolean')s.fail('Konfirmasi pilihan schema diperlukan.');
 if(input.previewToken!==p.previewToken)s.fail('Preview kedaluwarsa. Buat preview baru.',409);
 if(['queued','uncertain'].includes(a.status))s.fail('Artikel sedang diantrekan atau status tidak pasti.',409);
 if(input.enabled&&!p.valid)s.fail('FAQ belum valid. Perbaiki artikel terlebih dahulu.');
 return s.saveArticle({...a,faqSchemaEnabled:input.enabled},a.id);
}
module.exports={extract,script,preview,set};
