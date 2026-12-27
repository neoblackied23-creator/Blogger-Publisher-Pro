'use strict';
const crypto=require('node:crypto'),s=require('./studio'),planner=require('./planner'),bulk=require('./bulk');
const {getAccountBlogs}=require('../multiconfig'),{parseDocument}=require('htmlparser2');
const BANK='keyword-research',MAP='sitemap-inventory',intents=planner.intents;
const own=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId,now=()=>new Date().toISOString();
function scope(input){s.target(input.accountId,input.blogId);return {accountId:input.accountId,blogId:input.blogId};}
function list(input){scope(input);return s.read(BANK,[]).filter(x=>own(x,input)).map(({id,name,rows,trend,updatedAt})=>({id,name,count:rows.length,trend,updatedAt})).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));}
function raw(input){scope(input);const x=s.read(BANK,[]).find(x=>own(x,input)&&x.id===input.id);if(!x)s.fail('Bank keyword tidak ditemukan pada blog ini.',404);return x;}
function date(x){if(typeof x!=='string'||!/^20\d\d-\d\d-\d\d$/.test(x))s.fail('Tanggal tren harus YYYY-MM-DD.');const d=new Date(x+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==x)s.fail('Tanggal tren tidak valid.');return x;}
function url(value){try{const u=new URL(s.text(value,2000,'URL',true));if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port)throw Error();u.hash='';return u;}catch{s.fail('URL harus HTTP(S) tanpa kredensial atau port khusus.');}}
function trend(value){
 if(value===undefined||value===null)return null;
 if(typeof value!=='object'||Array.isArray(value))s.fail('Metadata tren tidak valid.');
 const start=date(value.start),end=date(value.end);if(start>end)s.fail('Periode tren tidak valid.');
 return {source:s.text(value.source,100,'Nama sumber tren',true),sourceUrl:url(value.sourceUrl).href,region:s.text(value.region,100,'Wilayah',true),start,end,notes:s.text(value.notes??'',1000,'Catatan tren'),metric:'relative-interest-0-100',reportedBySubmitter:true};
}
function save(input){
 const t=scope(input),all=s.read(BANK,[]),old=input.id?raw(input):null,meta=trend(input.trend);
 if(!old&&all.filter(x=>own(x,t)).length>=100)s.fail('Maksimal 100 bank keyword per blog.',409);
 if(!Array.isArray(input.rows)||input.rows.length<1||input.rows.length>100)s.fail('Masukkan 1–100 keyword.');
 const seen=new Set(),topics=new Set(),rows=[];
 for(const r of input.rows){
  if(!r||typeof r!=='object'||Array.isArray(r))s.fail('Baris keyword tidak valid.');
  const keyword=s.text(r.keyword,250,'Keyword',true),topic=s.text(r.topic??keyword,250,'Topik',true),intent=r.intent??'unknown',interest=r.interest??null;
  if(/[\r\n\t]/.test(keyword+topic)||!intents.includes(intent))s.fail('Keyword, topik, atau intent tidak valid.');
  if(interest!==null&&(!meta||typeof interest!=='number'||!Number.isFinite(interest)||interest<0||interest>100))s.fail('Minat relatif harus angka 0–100 dengan metadata sumber dan periode.');
  if(seen.has(s.contentKey(keyword))||topics.has(s.contentKey(topic)))s.fail('Keyword atau topik duplikat dalam daftar: '+keyword);
  seen.add(s.contentKey(keyword));topics.add(s.contentKey(topic));rows.push({keyword,topic,intent,interest});
 }
 const item={...t,id:old?.id||crypto.randomUUID(),name:s.text(input.name,100,'Nama bank keyword',true),rows,trend:meta,createdAt:old?.createdAt||now(),updatedAt:now()};
 s.write(BANK,[...all.filter(x=>x.id!==item.id),item]);return item;
}
function remove(input){const item=raw(input);s.write(BANK,s.read(BANK,[]).filter(x=>x.id!==item.id));return{deleted:true};}
function blogHost(input){scope(input);const blog=getAccountBlogs(input.accountId).find(x=>String(x.blogId)===input.blogId);return url(blog.url).hostname;}
function inventory(input){const host=blogHost(input),item=s.read(MAP,[]).find(x=>own(x,input));return item?.host===host?item:{accountId:input.accountId,blogId:input.blogId,host,urls:[],updatedAt:null};}
function parseSitemap(content,format){
 const src=s.text(content,200000,'Sitemap',true).replace(/^\uFEFF/,'');
 if(format==='txt')return{kind:'urlset',urls:src.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)};
 if(format!=='xml')s.fail('Pilih XML atau TXT.');
 if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(src))s.fail('DOCTYPE/ENTITY tidak diizinkan.');
 // XML-mode parser, no network or external entity resolution. Only direct sitemap loc elements.
 let doc;try{doc=parseDocument(src,{xmlMode:true,decodeEntities:true});}catch{s.fail('XML tidak dapat dibaca.');}
 const tags=x=>x.children?.filter(c=>c.type==='tag')||[],name=x=>x.name?.split(':').at(-1);
 const roots=tags(doc);if(roots.length!==1||!['urlset','sitemapindex'].includes(name(roots[0])))s.fail('XML harus berupa urlset atau sitemapindex.');
 const kind=name(roots[0]),prefix=roots[0].name.slice(0,-kind.length),child=kind==='urlset'?'url':'sitemap',urls=[];
 for(const n of tags(roots[0]).filter(n=>n.name===prefix+child)){
  const loc=tags(n).filter(n=>n.name===prefix+'loc');
  if(loc.length!==1||loc[0].children.some(c=>c.type!=='text'&&c.type!=='cdata'))s.fail('Setiap entri harus memiliki satu loc teks.');
  const value=loc[0].children.map(c=>c.type==='cdata'?c.children?.map(y=>y.data||'').join(''):c.data).join('').trim();
  if(value)urls.push(value);
 }
 return{kind,urls};
}
function importSitemap(input){
 const t=scope(input),host=blogHost(input);
 if(input.authorizedSource!==true)s.fail('Impor sitemap milik sendiri atau yang berizin.');
 const parsed=parseSitemap(input.content,input.format??'xml');if(!parsed.urls.length||parsed.urls.length>1000)s.fail('Impor 1–1000 URL per file; bagi sitemap besar.');
 const valid=new Set(),skipped=[];
 for(const value of parsed.urls){
  try{const u=url(value);if(u.hostname!==host){skipped.push({url:value.slice(0,2000),reason:'different-blog-host'});continue;}if(valid.has(u.href)){skipped.push({url:u.href,reason:'duplicate'});continue;}valid.add(u.href);}
  catch{skipped.push({url:value.slice(0,2000),reason:'invalid-url'});}
 }
 if(parsed.kind==='sitemapindex')return{kind:parsed.kind,childSitemaps:[...valid],skipped,stored:false,note:'Impor isi setiap sitemap anak secara terpisah; tidak ada fetch otomatis.'};
 if(!valid.size)s.fail('Tidak ada URL valid untuk hostname blog ini.');
 const prior=inventory(input),all=s.read(MAP,[]),urls=[...new Set([...(input.replace===true?[]:prior.urls),...valid])];if(urls.length>4000)s.fail('Maksimal 4000 URL per blog. Gunakan replace jika ingin mengganti snapshot.',409);
 const item={...t,host,urls,updatedAt:now(),source:'submitted-sitemap-not-verified'};
 s.write(MAP,[...all.filter(x=>!own(x,t)),item]);return{kind:parsed.kind,stored:true,newCount:urls.filter(x=>!prior.urls.includes(x)).length,total:urls.length,skipped,updatedAt:item.updatedAt};
}
function words(value){return s.contentKey(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();}
function slug(value){try{const u=new URL(value);return words(decodeURIComponent(u.pathname.split('/').filter(Boolean).at(-1)||'').replace(/\.(html?|php)$/i,''));}catch{return '';}}
function inspect(input){
 const item=raw(input),map=inventory(input),p=bulk.preview({...input,rows:item.rows.map(({topic,keyword})=>({topic,keyword}))});
 const localKeywords=new Set([...s.listArticles().filter(x=>own(x,input)).map(x=>s.contentKey(x.title)),...require('./muse').list().filter(x=>own(x,input)&&x.status!=='cancelled').flatMap(x=>[s.contentKey(x.keyword),s.contentKey(x.topic)])]);
 const skip=new Map(p.skipped.map(x=>[s.contentKey(x.topic),x.reason])),plans=s.read('content-plans',[]).filter(x=>own(x,input)).flatMap(p=>p.items||[]),planTopics=new Set(plans.flatMap(x=>[s.contentKey(x.topic),s.contentKey(x.keyword)]));
 const slugs=map.urls.map(url=>({url,slug:slug(url)}));
 const rows=item.rows.map(row=>{
  const kw=words(row.keyword),topic=words(row.topic),exact=slugs.filter(x=>x.slug&&(x.slug===kw||x.slug===topic)).slice(0,5).map(x=>x.url);
  const tokens=kw.split(' ').filter(Boolean),near=exact.length?[]:slugs.filter(x=>tokens.length>=2&&tokens.every(t=>x.slug.split(' ').includes(t))).slice(0,5).map(x=>x.url);
  const reason=skip.get(s.contentKey(row.topic))||(localKeywords.has(s.contentKey(row.keyword))?'existing-local-work':null)|| (planTopics.has(s.contentKey(row.topic))||planTopics.has(s.contentKey(row.keyword))?'existing-plan':exact.length?'matching-sitemap-slug':near.length?'possible-sitemap-match':null);
  return {...row,reason,matchingUrls:[...exact,...near]};
 });
 return {...item,rows,sitemapCount:map.urls.length,note:'Exact local/title and plan matches plus sitemap slug heuristics; not verified indexing, search volume, ranking, or plagiarism.'};
}
function prepare(input){
 const item=inspect(input),selected=input.keywords;
 if(selected!==undefined&&(!Array.isArray(selected)||!selected.length||selected.length>100))s.fail('Pilih 1–100 keyword.');
 const keys=selected?new Set(selected.map(x=>s.contentKey(s.text(x,250,'Keyword',true)))):null;
 if(keys&&[...keys].some(k=>!item.rows.some(r=>s.contentKey(r.keyword)===k)))s.fail('Keyword tidak ditemukan dalam bank ini.',404);
 const rows=item.rows.filter(r=>!keys||keys.has(s.contentKey(r.keyword)));
 return{accepted:rows.filter(r=>!r.reason).map(({topic,keyword,intent})=>({topic,keyword,intent})),skipped:rows.filter(r=>r.reason),note:item.note};
}
module.exports={intents,list,save,remove,inspect,prepare,inventory,importSitemap};
