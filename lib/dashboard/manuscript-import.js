'use strict';
const crypto=require('node:crypto'),path=require('node:path').posix,{parseDocument}=require('htmlparser2'),s=require('./studio'),zip=require('./manuscript-zip');
const formats=['txt','md','docx','epub'],maxText=1000000,maxChapter=100000,maxChapters=200;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function normalized(t){return t.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();}
function decodeInput(a){
 const filename=s.text(a.filename,180,'Nama file',true);if(/[\\/\x00-\x1f]/.test(filename))s.fail('Nama file tidak valid.');
 const format=filename.split('.').at(-1).toLowerCase();if(!formats.includes(format))s.fail('Format file tidak didukung.');
 if((a.text===undefined)===(a.base64===undefined))s.fail('Kirim tepat satu teks UTF-8 atau file Base64.');
 let b;if(a.text!==undefined){if(!['txt','md'].includes(format)||typeof a.text!=='string'||a.text.length>maxText)s.fail('Teks tidak valid.');b=Buffer.from(a.text);}
 else{if(typeof a.base64!=='string'||a.base64.length>Math.ceil(zip.maxBytes/3)*4||(a.base64.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.base64)))s.fail('Base64 tidak valid atau terlalu besar.');b=Buffer.from(a.base64,'base64');if(b.toString('base64')!==a.base64)s.fail('Base64 tidak valid.');}
 if(!b.length||b.length>zip.maxBytes)s.fail('Ukuran file maksimal 4 MB.');return {filename,format,b};
}
function doc(raw,html=false){
 if(raw.length>8*1024*1024)s.fail('Bagian dokumen terlalu besar.');
 if(html)raw=raw.replace(/<!DOCTYPE\s+html\s*>/gi,'');
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))s.fail('DTD atau entitas eksternal tidak didukung.');
 return parseDocument(raw,{xmlMode:!html,decodeEntities:true});
}
const local=n=>(n.name||'').split(':').at(-1);
function nodes(root,match,skip=()=>false){
 const result=[],stack=[root];let count=0;
 while(stack.length){const n=stack.pop();if(++count>300000)s.fail('Struktur dokumen terlalu kompleks.');if(skip(n))continue;if(match(n))result.push(n);for(let i=(n.children||[]).length-1;i>=0;i--)stack.push(n.children[i]);}
 return result;
}
const tags=(root,name)=>nodes(root,n=>local(n)===name);
const textOf=n=>nodes(n,x=>x.type==='text').map(x=>x.data).join('');
const attr=(n,k)=>n?.attribs?.[k]??Object.entries(n?.attribs||{}).find(([x])=>x.split(':').at(-1)===k)?.[1];
function splitText(text,{split='auto',fallback='Naskah',markdown=false}={}){
 text=normalized(text);if(!text)return [];
 if(split==='single')return [{title:fallback,body:text}];
 const lines=text.split('\n'),out=[];let title='Pembuka',buf=[],fence=null;
 const push=()=>{if(buf.join('\n').trim()||out.length||title!=='Pembuka')out.push({title,body:normalized(buf.join('\n'))});buf=[];};
 // If H1 is document title and H2 exists, H1 stays in opening text; explicit chapter labels always split.
 const h1=lines.filter(l=>/^#\s+\S/.test(l)).length,h2=lines.some(l=>/^##\s+\S/.test(l));const headingLevel=h1===1&&h2?2:h1?1:2;
 for(const line of lines){
  const f=markdown&&line.match(/^\s{0,3}(`{3,}|~{3,})/);if(f){if(!fence)fence=f[1][0];else if(fence===f[1][0])fence=null;buf.push(line);continue;}
  const heading=markdown&&line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/),candidate=(heading?heading[2]:line).trim();
  const named=/^(?:(?:bab|chapter|part|bagian)\s+(?:\d+|[ivxlcdm]+)(?:\b|\s*[:.\-–—])|(?:prolog(?:ue)?|epilog(?:ue)?|pendahuluan|introduction|penutup)(?:\s*[:.\-–—]|$))/i.test(candidate)&&candidate.length<=250;
  if(!fence&&line.length<=300&&(named||heading&&heading[1].length===headingLevel)){push();title=candidate;continue;}buf.push(line);
 }
 if(buf.length||title!=='Pembuka')push();if(out.length===1&&out[0].title==='Pembuka')out[0].title=fallback;
 return out;
}
function docx(z,split,fallback){
 const d=doc(z.text('word/document.xml')),body=tags(d,'body')[0];if(!body)s.fail('DOCX tidak memiliki isi dokumen.');
 let title='',author='';
 if(z.has('docProps/core.xml')){const meta=doc(z.text('docProps/core.xml'));title=textOf(tags(meta,'title')[0]||{}).trim();author=textOf(tags(meta,'creator')[0]||{}).trim();}
 const paragraphs=nodes(body,n=>local(n)==='p',n=>['del','moveFrom','txbxContent'].includes(local(n)));
 const lines=paragraphs.map(n=>{
  const pr=n.children?.find(x=>local(x)==='pPr'),style=attr(pr?.children?.find(x=>local(x)==='pStyle'),'val')||'',level=attr(pr?.children?.find(x=>local(x)==='outlineLvl'),'val');
  const chunks=nodes(n,x=>['t','tab','br','cr'].includes(local(x)),x=>['del','moveFrom','txbxContent','pPr','instrText','drawing','object','pict'].includes(local(x)));
  const text=chunks.map(x=>local(x)==='t'?textOf(x):local(x)==='tab'?'\t':'\n').join('');
  return (/^heading\s*1$/i.test(style)||level==='0'?'# ':/^heading\s*2$/i.test(style)||level==='1'?'## ':'')+text;
 });
 return {title,author,chapters:splitText(lines.join('\n\n'),{split,fallback,markdown:true}),warnings:['DOCX diimpor sebagai teks dengan heading dasar. Gambar, catatan kaki, header/footer, komentar, target hyperlink, bidang dinamis, perubahan terhapus dan format tabel tidak dipertahankan.']};
}
function resolve(base,href){
 if(typeof href!=='string'||!href||/[\\:?]/.test(href)||href.startsWith('/'))s.fail('Referensi EPUB tidak didukung.');
 let name;try{name=decodeURIComponent(href.split('#')[0]);}catch{s.fail('Referensi EPUB tidak valid.');}
 if(!name||/[\\:?\x00-\x1f]/.test(name)||name.startsWith('/'))s.fail('Referensi EPUB tidak valid.');
 const result=path.normalize(path.join(path.dirname(base),name));if(!zip.safeName(result))s.fail('Referensi EPUB keluar dari arsip.');return result;
}
function htmlText(raw){
 const d=doc(raw,true),body=tags(d,'body')[0]||d,out=[],stack=[{n:body,exit:false}];let count=0;
 const blocks=new Set(['p','div','section','article','blockquote','li','tr','td','th','pre','ul','ol','table','h1','h2','h3','h4','h5','h6']);
 while(stack.length){const {n,exit}=stack.pop(),name=local(n);if(++count>400000)s.fail('Struktur EPUB terlalu kompleks.');if(['script','style','head','nav','svg','math','iframe','object','audio','video','noscript'].includes(name))continue;
  if(exit){if(blocks.has(name))out.push('\n\n');continue;}
  if(n.type==='text'){out.push(n.data.replace(/\s+/g,' '));continue;}if(name==='br'){out.push('\n');continue;}
  if(/^h[1-6]$/.test(name))out.push('\n\n'+'#'.repeat(Number(name[1]))+' ');else if(blocks.has(name))out.push('\n\n');
  stack.push({n,exit:true});for(let i=(n.children||[]).length-1;i>=0;i--)stack.push({n:n.children[i],exit:false});
 }
 return normalized(out.join('').replace(/[ \t]+\n/g,'\n').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n'));
}
function epub(z,split,fallback){
 if(z.text('mimetype').trim()!=='application/epub+zip')s.fail('File bukan EPUB.');
 const container=doc(z.text('META-INF/container.xml')),opf=attr(tags(container,'rootfile')[0],'full-path');if(!opf||!zip.safeName(opf))s.fail('Paket EPUB tidak valid.');
 const d=doc(z.text(opf)),metadata=tags(d,'metadata')[0]||{},title=textOf(tags(metadata,'title')[0]||{}).trim(),author=textOf(tags(metadata,'creator')[0]||{}).trim(),language=textOf(tags(metadata,'language')[0]||{}).trim();
 const manifest=new Map(),spine=tags(d,'spine')[0];if(!spine)s.fail('EPUB tidak memiliki urutan bacaan.');
 for(const n of tags(tags(d,'manifest')[0]||{},'item')){const id=attr(n,'id');if(!id||manifest.has(id))s.fail('Manifest EPUB tidak valid.');manifest.set(id,n);}
 let chapters=[],all=[],index=0,total=0;const used=new Set();
 for(const ref of tags(spine,'itemref')){
  const n=manifest.get(attr(ref,'idref'));if(!n)s.fail('Referensi spine tidak ditemukan.');
  if((attr(n,'properties')||'').split(/\s+/).includes('nav'))continue;
  if(!['application/xhtml+xml','text/html'].includes(attr(n,'media-type')))s.fail('Spine EPUB memiliki bagian selain XHTML/HTML.');
  const name=resolve(opf,attr(n,'href'));if(used.has(name))s.fail('Spine EPUB mengulang bagian yang sama.');used.add(name);
  const text=htmlText(z.text(name));if(!text)continue;if((total+=text.length)>maxText)s.fail('Isi naskah melebihi batas.');
  index++;if(split==='single')all.push(text);else chapters.push(...splitText(text,{split:'auto',fallback:'Bagian '+index,markdown:true}));
 }
 if(split==='single')chapters=splitText(all.join('\n\n'),{split,fallback,markdown:true});
 return {title,author,language,chapters,warnings:['EPUB mengikuti urutan spine; navigasi, media, CSS, gambar, tautan dan format kompleks tidak dipertahankan. EPUB DRM/enkripsi tidak didukung.']};
}
function preview(a){
 const {filename,format,b}=decodeInput(a),split=a.split||'auto';if(!['auto','single'].includes(split))s.fail('Mode pemisahan tidak valid.');
 const fallback=filename.replace(/\.[^.]+$/,'');let plan;
 if(format==='docx'||format==='epub'){const z=zip.open(b);if(z.has('META-INF/encryption.xml')||z.has('EncryptedPackage'))s.fail('Dokumen terenkripsi tidak didukung.');plan=format==='docx'?docx(z,split,fallback):epub(z,split,fallback);}
 else{const text=zip.decode(b);if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))s.fail('File teks mengandung data biner/kontrol tidak didukung.');plan={chapters:splitText(text,{split,fallback,markdown:format==='md'}),warnings:['Judul bab dikenali secara heuristik; periksa hasil sebelum mengimpor.']};}
 let total=0;if(!plan.chapters.length||plan.chapters.length>maxChapters)s.fail('Naskah harus berisi 1–200 bab.');
 if(!plan.chapters.some(c=>c.body.trim()))s.fail('Naskah tidak memiliki isi.');
 const chapters=plan.chapters.map((c,index)=>{if(c.body.length>maxChapter||(total+=c.body.length)>maxText)s.fail('Isi melebihi batas 100.000 karakter/bab atau 1.000.000 karakter total. Pecah file.');return{index:index+1,title:s.text(c.title,250,'Judul bab',true),body:c.body,wordCount:(c.body.match(/[\p{L}\p{N}]+/gu)||[]).length};});
 const sourceHash=hash(b),digest=hash(JSON.stringify({sourceHash,split,chapters}));return {filename,format,split,sourceHash,digest,metadata:{title:(plan.title||fallback).slice(0,250),author:(plan.author||'').slice(0,180),language:(plan.language||'').slice(0,35)},chapters,totalCharacters:total,warnings:[...plan.warnings,'Impor teks tidak mengubah file asli. Tinjau susunan bab, teks, format, dan asal naskah sebelum menyimpan.']};
}
module.exports={preview,formats,maxText};
