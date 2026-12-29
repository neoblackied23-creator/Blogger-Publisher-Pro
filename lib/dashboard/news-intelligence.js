'use strict';
// Research metadata supplied by a human/agent. The server never fetches article URLs.
const crypto=require('node:crypto'),s=require('./studio');
const STORE='news-stories',roles=['primary','report','syndicated','video','other'];
const own=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const STOP=new Set('a an the is are was were and or to of in on for with by at from as how why what when new latest breaking news update says said yang dan di ke dari untuk pada berita terbaru'.split(' '));
const terms=t=>[...new Set(String(t||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])].filter(x=>!STOP.has(x));
const normalized=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function similarity(a,b){const x=terms(a),y=terms(b);if(normalized(a)===normalized(b)&&normalized(a))return 1;if(x.length<3||y.length<3)return 0;const common=x.filter(t=>y.includes(t)).length;return common/new Set([...x,...y]).size;}
function url(v){
 const raw=s.text(v,2000,'URL sumber',true);
 let u;try{u=new URL(raw);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)throw Error();}catch{s.fail('URL sumber harus HTTP(S) tanpa kredensial/port.');}
 u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||['fbclid','gclid','mc_cid','mc_eid'].includes(k.toLowerCase()))u.searchParams.delete(k);u.searchParams.sort();return u.href;
}
const host=u=>new URL(u).hostname.toLowerCase().replace(/^www\./,'');
const aggregator=h=>h==='msn.com'||h.endsWith('.msn.com')||h==='yahoo.com'||h.endsWith('.yahoo.com');
const video=h=>h==='youtube.com'||h.endsWith('.youtube.com')||h==='youtu.be';
function date(v){if(!v)return null;const raw=s.text(v,40,'Tanggal sumber',true);if(!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d))?$/.test(raw)||!Number.isFinite(Date.parse(raw)))s.fail('Tanggal harus ISO 8601.');return raw.length===10?raw:new Date(raw).toISOString();}
function source(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||!roles.includes(v.role))s.fail('Jenis sumber tidak valid.');
 if(v.reviewed!==undefined&&typeof v.reviewed!=='boolean')s.fail('Review harus boolean.');
 const link=url(v.url),originalUrl=v.originalUrl?url(v.originalUrl):null,publisher=s.text(v.publisher??'',150,'Penerbit'),originHost=host(originalUrl||link);
 const role=video(host(link))?'video':aggregator(host(link))?'syndicated':v.role;
 const primary=role==='primary',countable=['primary','report','syndicated'].includes(role)&&!aggregator(originHost)&&!video(originHost)&&(role!=='syndicated'||!!originalUrl);
 return {url:link,originalUrl,publisher,role,publishedAt:date(v.publishedAt),notes:s.text(v.notes??'',500,'Catatan sumber'),reviewedBySubmitter:v.reviewed===true,originHost,countable,primary};
}
function scoped(t){s.target(t.accountId,t.blogId);return s.read(STORE,[]).filter(x=>own(x,t));}
function raw(t){const r=scoped(t).find(x=>x.id===t.id);if(!r)s.fail('Kandidat berita tidak ditemukan pada blog ini.',404);return r;}
function assessSources(r,now=Date.now(),days=2){
 // Merge reports with matching original publisher URL host or reported publisher name.
 const groups=[];for(const src of r.sources.filter(x=>x.countable&&x.reviewedBySubmitter)){
  const keys=[src.originHost,...(src.publisher?['publisher:'+normalized(src.publisher)]:[])];
  const overlap=groups.filter(g=>g.keys.some(k=>keys.includes(k)));
  const merged={keys:[...new Set([...keys,...overlap.flatMap(g=>g.keys)])],urls:[...new Set([src.originalUrl||src.url,...overlap.flatMap(g=>g.urls)])],primary:src.primary||overlap.some(g=>g.primary)};
  for(const g of overlap)groups.splice(groups.indexOf(g),1);groups.push(merged);
 }
 const reviewed=r.sources.filter(x=>x.reviewedBySubmitter).length;
 const dates=r.sources.map(x=>Date.parse(x.publishedAt||'')).filter(Number.isFinite),freshness={windowDays:days,dated:dates.length,withinWindow:dates.filter(n=>n<=now&&n>=now-days*86400000).length,future:dates.filter(n=>n>now).length,old:dates.filter(n=>n<now-days*86400000).length};
 const warnings=[];if(groups.length<2)warnings.push('Kurang dari dua kelompok penerbit yang dilaporkan sudah ditinjau. Cari sumber asli/independen.');
 if(!groups.some(g=>g.primary))warnings.push('Belum ada sumber primer yang ditandai sudah ditinjau.');
 if(r.openQuestions)warnings.push('Pertanyaan atau konflik fakta masih tercatat.');
 if(r.sources.some(x=>x.role==='syndicated'&&!x.countable))warnings.push('Sindikasi tanpa sumber asli tidak dihitung sebagai kelompok penerbit.');
 if(r.sources.some(x=>!x.publishedAt))warnings.push('Sebagian tanggal sumber belum tersedia.');
 if(freshness.dated&&!freshness.withinWindow)warnings.push('Tidak ada tanggal sumber dalam rentang berita pilihan. Periksa perkembangan terbaru.');
 if(freshness.future)warnings.push('Tanggal sumber di masa depan: periksa kembali metadata.');
 return {sourceCount:r.sources.length,reviewedBySubmitter:reviewed,reportedPublisherGroups:groups.length,primaryReported:groups.some(g=>g.primary),groups,freshness,warnings,liveEvidenceVerified:false,note:'Indikator metadata dari submitter; kelompok penerbit, review, dan sumber primer bukan bukti independensi atau kebenaran fakta.'};
}
function matches(t,{stories=scoped(t),tasks=s.read('muse-tasks',[]),articles=s.listArticles(),remote=require('./remote-link-index').get(t)?.posts||[]}={}){
 const topic=s.text(t.topic,300,'Topik',true),rows=[];
 const add=(type,id,title,exact=false)=>{const score=exact?1:similarity(topic,title);if(score>=0.5)rows.push({type,id,title,score:Math.round(score*100)/100,exact:exact||normalized(topic)===normalized(title)});};
 for(const r of stories)if(r.id!==t.id)add('story',r.id,r.topic,!!t.eventKey&&normalized(r.eventKey)===normalized(t.eventKey));
 for(const r of tasks)if(own(r,t)&&!['cancelled','failed'].includes(r.status))add('muse-task',r.id,r.topic,!!t.id&&r.newsStoryId===t.id||!!t.videoId&&r.newsVideoId===t.videoId||!!t.eventKey&&normalized(r.newsEventKey)===normalized(t.eventKey));
 for(const r of articles)if(own(r,t))add('article',r.id,r.title);
 for(const r of remote)add('live-index',r.remoteId,r.title);
 return rows.sort((a,b)=>b.score-a.score).slice(0,30);
}
function get(t){const r=raw(t),days=require('./news-discovery').profile(t).days;return {...r,assessment:assessSources(r,Date.now(),days),matches:matches(r)};}
function list(t){const rows=scoped(t),days=require('./news-discovery').profile(t).days;return rows.slice().reverse().map(r=>({id:r.id,revision:r.revision,topic:r.topic,eventKey:r.eventKey,updatedAt:r.updatedAt,assessment:assessSources(r,Date.now(),days)}));}
function save(t){
 s.target(t.accountId,t.blogId);const topic=s.text(t.topic,300,'Topik',true),eventKey=s.text(t.eventKey??'',200,'Identitas peristiwa'),openQuestions=s.text(t.openQuestions??'',2000,'Pertanyaan terbuka');
 if(!Array.isArray(t.sources)||t.sources.length>15)s.fail('Maksimal 15 sumber per kandidat.');
 const sources=t.sources.map(source);if(new Set(sources.map(x=>x.url)).size!==sources.length)s.fail('URL sumber duplikat setelah normalisasi.');
 let result;s.mutate(STORE,[],rows=>{
  const old=t.id?rows.find(x=>own(x,t)&&x.id===t.id):null;
  if(t.id&&!old)s.fail('Kandidat berita tidak ditemukan pada blog ini.',404);
  if(old&&t.revision!==old.revision)s.fail('Kandidat sudah berubah; muat ulang sebelum menyimpan.',409);
  if(!old&&rows.filter(x=>own(x,t)).length>=200)s.fail('Maksimal 200 kandidat per blog.',409);
  result={id:old?.id||crypto.randomUUID(),accountId:t.accountId,blogId:t.blogId,revision:crypto.randomUUID(),topic,eventKey,openQuestions,sources,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
  return [...rows.filter(x=>x.id!==result.id),result];
 });return get(result);
}
function notes(r){const a=r.assessment||assessSources(r);const text=['Candidate research supplied by the user/agent, not verified evidence. Event: '+r.topic,'Reported event key: '+r.eventKey,'Unresolved questions/conflicting claims: '+r.openQuestions,'Reported publisher groups: '+a.reportedPublisherGroups+'; never assume independent corroboration. '+a.warnings.join(' '),...r.sources.map(x=>[x.role,x.publisher,x.url,x.originalUrl?'Original: '+x.originalUrl:'',x.publishedAt||'Date unknown',x.reviewedBySubmitter?'Submitter reports reviewed':'Not reviewed',x.notes].filter(Boolean).join(' | '))].join('\n');return text.length>9500?text.slice(0,9400)+'\n[Brief truncated; full candidate snapshot remains available in the writing task.]':text;}
function guard(t,tasks){
 if(t.allowFollowUp===true)return;
 const duplicate=tasks.find(x=>own(x,t)&&!['cancelled','failed'].includes(x.status)&&(normalized(x.topic)===normalized(t.topics[0])||t.newsVideoId&&x.newsVideoId===t.newsVideoId||t.newsStoryId&&x.newsStoryId===t.newsStoryId||t.newsEventKey&&normalized(x.newsEventKey)===normalized(t.newsEventKey)));
 if(duplicate)s.fail('Topik/peristiwa berita sudah memiliki tugas. Untuk perkembangan baru, gunakan allowFollowUp dengan sengaja.',409);
}
module.exports={save,get,list,assessSources,matches,notes,guard,similarity};
