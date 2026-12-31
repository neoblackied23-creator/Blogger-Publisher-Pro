'use strict';
// Adapted from the supplied contributor press-release guide, for independent news writing.
// This is an internal editorial aid, not certification or a legal/stylebook compliance check.
const guide=[
 'International news editorial guide: Write a concise, factual active-voice headline, ideally 8–12 words when natural; avoid clickbait, promotional superlatives and repeating the headline as body text.',
 'Lead with the most important verified development, ideally at least three of who, what, when, where, why and how in the opening paragraph. Cover remaining known elements naturally; never guess missing information. Use an inverted pyramid for straight news; explanatory or feature stories may use an appropriate alternative.',
 'Use clear journalistic English for English audiences or standard Indonesian for Indonesian audiences. Explain local acronyms, institutions, currencies, dates and geographic context for international readers. Preserve sourced numbers and qualifiers.',
 'Separate established facts, attributed claims, opinion, estimates and speculation. Attribute disputed allegations and seek meaningful relevant responses where available; avoid false balance, invented quotations, fabricated interviews, unsupported praise, or promotional framing. Use short accurate quotations only when supported and appropriate; otherwise paraphrase with attribution. Link to original reporting or primary evidence where available and distinguish syndicated copies from independent corroboration.',
 'End naturally with a substantive verified fact, impact or relevant context. Do not fabricate a conclusion, author, editor, dateline, eyewitness account or contributor identity; the site template may already show a real byline. Clearly label developing stories and correct verified errors. Use authentic authorized news photos, accurate captions and credits when available; never imply an AI illustration is documentary evidence. No mandatory image count, quote, invented location, or generic related-news footer.'
].join('\n');
const words=v=>String(v||'').match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)||[];
function lead(body){
 const {parseDocument}=require('htmlparser2'),root=parseDocument(require('./studio').renderMarkdown(String(body||''))),stack=[root];
 while(stack.length){
  const n=stack.pop();if(['pre','code','blockquote','figure','figcaption','ul','ol','table'].includes(n.name))continue;
  if(n.name==='p'){
   const children=[...(n.children||[])],parts=[];let image=false;
   while(children.length){const x=children.shift();if(x.name==='img')image=true;if(x.type==='text')parts.push(x.data);if(x.children)children.unshift(...x.children);}
   const plain=parts.join('').trim().replace(/\s+/g,' ');
   if(!image&&plain&&!/^(?:developing story|berita berkembang|photo(?: credit| caption)?|image(?: credit| caption)?|foto|caption|sumber gambar)\s*[:—–,]/i.test(plain))return plain;
   continue;
  }
  if(n.children)stack.push(...n.children.slice().reverse());
 }
 return '';
}
function inspect(a){
 const headlineWords=words(a.title).length,opening=lead(a.body),leadWords=words(opening).length;
 const promotional=String(a.title||'').match(/\b(?:best ever|number one|you won['’]t believe|most amazing|paling hebat|paling keren|nomor satu|terbaik sepanjang masa|wajib banget)\b/giu)||[];
 return {standard:'international-news-editorial-v1',headline:{words:headlineWords,idealRange:[8,12],withinSuggestedRange:headlineWords>=8&&headlineWords<=12,promotionalPhrases:[...new Set(promotional)]},lead:{found:!!opening,words:leadWords,preview:opening.slice(0,600),fiveWOneH:'manual-review'},recommendations:[...(headlineWords<8||headlineWords>12?['Pertimbangkan judul sekitar 8–12 kata jika tetap natural dan akurat.']:[]),...(promotional.length?['Periksa klaim promosi atau clickbait pada judul.']:[]),...(!opening?['Lead berita belum terdeteksi; periksa paragraf pembuka.']:[]),...(leadWords>65?['Lead relatif panjang; pertimbangkan pembuka yang lebih ringkas.']:[])],manualChecks:['5W+1H berdasarkan fakta yang diketahui','Piramida terbalik atau struktur feature yang sesuai','Objektivitas dan konteks internasional','Atribusi klaim, kutipan dan sumber primer','Identitas penulis, foto, izin dan caption yang benar'],note:'Saran format bersifat advisory. Pemeriksaan tidak membuktikan 5W+1H, kebenaran fakta, netralitas, izin gambar, atau kelayakan monetisasi.'};
}
module.exports={guide,inspect};
