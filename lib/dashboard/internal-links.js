'use strict';
const crypto=require('node:crypto'),{marked}=require('marked'),{parseDocument}=require('htmlparser2'),s=require('./studio'),seo=require('./seo'),{getAccountBlogs}=require('../multiconfig');
const own=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const STOP=new Set('yang dan untuk dengan dari dalam pada ini itu cara the and with for how your apa lebih atau adalah tentang artikel panduan tips'.split(' '));
const tokens=v=>[...new Set((String(v??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>x.length>=3&&!STOP.has(x)))];
const LIMITATION='Audit snapshot lokal dan indeks Blogger tersinkron, bukan crawler atau bukti indeks/HTTP status; konten Blogger yang tayang bisa berbeda.';
function webUrl(value,base){try{const u=new URL(value,base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)return null;return u;}catch{return null;}}
function key(u){if(!u)return null;const v=new URL(u.href);v.hash='';if(['0','1'].includes(v.searchParams.get('m')))v.searchParams.delete('m');return v.hostname+v.pathname+v.search;}
function context(input){
 s.target(input.accountId,input.blogId);
 const articles=s.listArticles().filter(a=>own(a,input)),blog=getAccountBlogs(input.accountId).find(b=>String(b.blogId)===input.blogId),base=webUrl(blog?.url);
 const snapshot=require('./remote-link-index').get(input),remote=snapshot?.posts||[],remoteById=new Map(remote.map(a=>[a.remoteId,a])),remoteIds=new Set(remoteById.keys());
 const newer=a=>snapshot&&Date.parse(a.remoteSyncedAt)>=Date.parse(snapshot.startedAt||snapshot.syncedAt);
 const locals=articles.filter(a=>a.remoteStatus==='published'&&a.status!=='uncertain'&&webUrl(a.remoteUrl)&&(!snapshot||remoteIds.has(a.remoteId)||Date.parse(a.remoteSyncedAt)>Date.parse(snapshot.startedAt||snapshot.syncedAt)));
 const localIds=new Set(locals.map(a=>a.remoteId)),blocked=new Set(articles.filter(a=>a.status==='uncertain'||(['draft','scheduled','missing'].includes(a.remoteStatus)&&newer(a))).map(a=>a.remoteId));
 const published=[...locals.map(a=>{const r=remoteById.get(a.remoteId);return r&&!newer(a)?{...a,title:r.title,remoteUrl:r.remoteUrl,labels:r.labels}:{...a,title:a.remoteTitle||a.title};}),...remote.filter(a=>!localIds.has(a.remoteId)&&!blocked.has(a.remoteId))].filter(a=>require('./blog-domain').current(input,a.remoteUrl)),hosts=new Set([base?.hostname,...published.map(a=>webUrl(a.remoteUrl).hostname)].filter(Boolean));
 const byKey=new Map();for(const a of published){const k=key(webUrl(a.remoteUrl));if(!byKey.has(k))byKey.set(k,a);}
 let sitemap=[];if(base)try{sitemap=require('./keywords').inventory(input).urls;}catch(e){if(!e.studioError)throw e;}
 return {articles,published,locals,snapshot,hosts,base,byKey,sitemap:new Set(sitemap.map(u=>key(webUrl(u))))};
}
function source(ctx,input){const a=ctx.articles.find(a=>a.id===input.id);if(!a)s.fail('Artikel tidak ditemukan pada blog ini.',404);return a;}
function revision(a){return crypto.createHash('sha256').update(JSON.stringify([a.id,a.updatedAt,a.status,a.title,a.body,a.remoteUrl])).digest('hex');}
function extract(body){
 // Parse rendered Markdown without fetching anything; covers Markdown and raw HTML anchors.
 const dom=parseDocument(marked.parse(body)),out=[],stack=[dom];while(stack.length){const n=stack.pop();if(n.name==='a'&&Object.hasOwn(n.attribs||{},'href')){
  const texts=[],q=[...(n.children||[])].reverse();while(q.length){const c=q.pop();if(c.type==='text')texts.push(c.data);if(c.children)q.push(...c.children.slice().reverse());}
  out.push({href:n.attribs.href,anchor:texts.join('').trim()});
 }if(n.children)stack.push(...n.children.slice().reverse());}return out;
}
function linkRows(a,ctx){
 const real=a.remoteStatus==='published'?webUrl(a.remoteUrl):null,base=real||ctx.base,seen=new Set(),selfKey=key(real);
 return extract(a.body).map(l=>{
  const raw=l.href.trim();if(raw.startsWith('#'))return {...l,kind:'fragment',duplicate:false};
  const absolute=/^[a-z][a-z\d+.-]*:/i.test(raw)||raw.startsWith('//');
  if(!absolute&&!real&&!raw.startsWith('/'))return {...l,kind:'unresolved-relative',duplicate:false};
  const u=webUrl(raw,base?.href),k=key(u);if(!u)return {...l,kind:'unsupported',duplicate:false};
  const duplicate=seen.has(k);seen.add(k);const target=ctx.byKey.get(k);
  const kind=k===selfKey?'self':target?'known-article':ctx.hosts.has(u.hostname)?ctx.sitemap.has(k)?'sitemap-only':'unknown-internal':'external';
  return {...l,url:u.href,kind,duplicate,...(target?{targetId:target.id}:{}),key:k};
 });
}
function audit(input){const ctx=context(input),a=source(ctx,input),links=linkRows(a,ctx);
 return {articleId:a.id,title:a.title,revision:revision(a),links:links.map(({key,...l})=>l),summary:{total:links.length,internal:links.filter(l=>['known-article','sitemap-only','unknown-internal','self'].includes(l.kind)).length,duplicates:links.filter(l=>l.duplicate).length,self:links.filter(l=>l.kind==='self').length,unknown:links.filter(l=>l.kind==='unknown-internal').length,unsupported:links.filter(l=>['unsupported','unresolved-relative'].includes(l.kind)).length},note:LIMITATION};
}
function graph(input){
 const ctx=context(input),n=ctx.published.length,limit=input.limit??100,offset=input.offset??0;if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0)s.fail('Limit 1–100 dan offset >= 0.');
 // Global scan is bounded; a partial graph must not assert orphan status.
 const scanned=ctx.locals.slice(0,500),truncated=n>scanned.length,inbound=new Map(),outbound=new Map();
 for(const a of scanned){const ids=new Set(linkRows(a,ctx).filter(l=>l.kind==='known-article'&&l.targetId!==a.id).map(l=>l.targetId));outbound.set(a.id,ids.size);for(const id of ids)inbound.set(id,(inbound.get(id)||0)+1);}
 const articles=ctx.published.slice(offset,offset+limit).map(a=>({id:a.id,title:a.title,url:a.remoteUrl,inbound:inbound.get(a.id)||0,outbound:outbound.get(a.id)??null,orphanCandidate:!truncated&&(inbound.get(a.id)||0)===0}));
 return {total:n,scanned:scanned.length,truncated,articles,nextOffset:offset+limit<n?offset+limit:null,note:LIMITATION+' '+(truncated?'Hanya isi artikel lokal (maksimal 500) dipindai; inbound adalah hitungan parsial.':'Orphan hanya berarti belum memiliki tautan masuk pada snapshot ini.')};
}
function paragraphs(body){
 // Only standalone, wholly plain Markdown paragraphs. Never touch headings, code, lists,
 // existing links, HTML, escaped syntax, or offsets that do not exactly match the source.
 const result=[];let offset=0;for(const t of marked.lexer(body)){
  const raw=t.raw;if(typeof raw!=='string'||!body.startsWith(raw,offset))break;
  if(t.type==='paragraph'&&t.tokens?.every(x=>x.type==='text'&&x.raw===x.text)&&!/[\[\]<>\\`*~_]/.test(raw))result.push({offset,raw});
  offset+=raw.length;
 }return result;
}
function phraseList(title){
 const words=String(title).match(/[\p{L}\p{N}]+/gu)||[],out=new Set();
 for(let len=Math.min(5,words.length);len>=2;len--)for(let i=0;i+len<=words.length;i++){const p=words.slice(i,i+len).join(' ');if(tokens(p).length>=2)out.add(p);}
 return [...out];
}
function escapeRe(v){return v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function findAnchor(body,title,used=[],ps=paragraphs(body)){for(const phrase of phraseList(title)){
  const re=new RegExp('(?<![\\p{L}\\p{N}])'+phrase.split(' ').map(escapeRe).join('[ \\t]+')+'(?![\\p{L}\\p{N}])','iu');
  for(const p of ps){const match=re.exec(p.raw);if(match){const start=p.offset+match.index,end=start+match[0].length;if(body[start-1]!=='!'&&!used.some(x=>start<x.end&&end>x.start))return {start,end,anchor:match[0]};}}
 }return null;
}
function suggestionsFor(a,ctx,keyword='',limit=10){
 const existing=new Set(linkRows(a,ctx).map(l=>l.key).filter(Boolean)),self=key(webUrl(a.remoteUrl)),titleWords=new Set(tokens(a.title+' '+keyword)),textWords=new Set(tokens(seo.inspectMarkdown(a.body).plain)),seen=new Set();
 const candidates=[],ps=paragraphs(a.body);for(const t of ctx.published){
  const u=webUrl(t.remoteUrl),k=key(u);if(t.id===a.id||a.remoteId&&t.remoteId===a.remoteId||k===self||existing.has(k)||seen.has(k))continue;seen.add(k);
  const ts=tokens(t.title+' '+(t.labels||[]).join(' ')),common=ts.filter(w=>titleWords.has(w)||textWords.has(w)),weight=common.reduce((sum,w)=>sum+(titleWords.has(w)?3:1),0);if(!weight)continue;
  candidates.push({id:t.id,title:t.title,url:seo.safeUrl(t.remoteUrl),score:weight,matchedTerms:common});
 }
 return candidates.sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title)).slice(0,Math.max(60,limit)).map(t=>{const anchor=findAnchor(a.body,t.title,[],ps);return {...t,score:t.score+(anchor?4:0),anchor:anchor?.anchor??null};}).sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title)).slice(0,limit);
}
function suggest(input){const ctx=context(input),a=source(ctx,input),limit=input.limit??10;if(!Number.isInteger(limit)||limit<1||limit>30)s.fail('Limit rekomendasi 1–30.');
 return {articleId:a.id,revision:revision(a),indexSyncedAt:ctx.snapshot?.syncedAt??null,suggestions:suggestionsFor(a,ctx,s.text(input.keyword??'',300,'Keyword'),limit),note:LIMITATION+' Gunakan sinkronisasi Blogger untuk artikel lama; sitemap-only tidak disisipkan otomatis.'};}
function build(a,ctx,ids,placement){
 if(!['inline','related','auto'].includes(placement))s.fail('Penempatan harus inline, related, atau auto.');
 if(!Array.isArray(ids)||!ids.length||ids.length>10||new Set(ids).size!==ids.length)s.fail('Pilih 1–10 artikel tujuan unik.');
 const existing=new Set(linkRows(a,ctx).map(l=>l.key).filter(Boolean)),used=[],added=[],skipped=[],related=[],self=key(webUrl(a.remoteUrl));
 for(const id of ids){
  const t=ctx.published.find(x=>x.id===id);if(!t)s.fail('Artikel tujuan bukan publikasi yang dikenal dalam blog ini.',404);
  const k=key(webUrl(t.remoteUrl)),url=seo.safeUrl(t.remoteUrl);if(!url||id===a.id||a.remoteId&&t.remoteId===a.remoteId||k===self){skipped.push({id,reason:'self'});continue;}if(existing.has(k)){skipped.push({id,reason:'already-linked'});continue;}
  const match=placement==='related'?null:findAnchor(a.body,t.title,used);
  if(match){used.push({...match,url});added.push({id,url,anchor:match.anchor,placement:'inline'});existing.add(k);}
  else if(placement==='auto'||placement==='related'){const anchor=t.title.replace(/[\[\]\\\r\n<>]/g,' ').trim()||'Artikel terkait';related.push('- ['+anchor+']('+url+')');added.push({id,url,anchor,placement:'related'});existing.add(k);}
  else skipped.push({id,reason:'no-natural-anchor'});
 }
 let body=a.body;for(const x of used.sort((a,b)=>b.start-a.start))body=body.slice(0,x.start)+'['+x.anchor+']('+x.url+')'+body.slice(x.end);
 if(related.length)body+='\n\n## Baca juga\n\n'+related.join('\n');
 if(body.length>100000)s.fail('Hasil melebihi batas panjang artikel.');
 if(added.length){const after=new Set(linkRows({...a,body},ctx).map(l=>l.key).filter(Boolean));if(added.some(x=>!after.has(key(webUrl(x.url)))))s.fail('Markup sumber menghalangi penyisipan tautan. Periksa struktur Markdown atau gunakan penempatan lain.',409);}
 return {body,added,skipped};
}
function preview(input){const ctx=context(input),a=source(ctx,input),r=build(a,ctx,input.targetIds,input.placement??'inline');return {...r,articleId:a.id,revision:revision(a),previewToken:crypto.createHash('sha256').update(JSON.stringify([revision(a),input.targetIds,input.placement??'inline',r])).digest('hex'),note:LIMITATION};}
function apply(input){
 const ctx=context(input),a=source(ctx,input);if(['queued','uncertain'].includes(a.status))s.fail('Artikel diantrekan atau belum pasti; batalkan antrean/periksa Blogger terlebih dahulu.',409);
 const r=preview(input);if(input.previewToken!==r.previewToken)s.fail('Artikel atau tujuan berubah. Buat preview baru.',409);
 if(!r.added.length)return {articleId:a.id,status:a.status,added:[],skipped:r.skipped,changed:false};
 const saved=s.saveArticle({...a,body:r.body},a.id);return {articleId:saved.id,status:saved.status,added:r.added,skipped:r.skipped,changed:true};
}
function augmentDraft(input){const ctx=context(input),a={...input,body:s.text(input.body,100000,'Isi',true)},ids=suggestionsFor(a,ctx,input.keyword,3).map(x=>x.id);if(!ids.length)return a.body;try{return build(a,ctx,ids,'auto').body;}catch(e){if(e.studioError&&/Markup sumber|Hasil melebihi/.test(e.message))return a.body;throw e;}}
module.exports={audit,graph,suggest,preview,apply,augmentDraft};
