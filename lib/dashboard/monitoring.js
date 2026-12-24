'use strict';
const s=require('./studio'),calendar=require('./social-calendar'),native=require('./native-social'),personal=require('./facebook-personal');
const cfg=require('../multiconfig');
const DAY=86400000,WIB=7*3600000;
const validDays=[7,30,90];
const statuses=['scheduled','sending','published','uncertain','failed','missed','cancelled','remote-scheduled','remote-draft','manual-scheduled','manual-ready','manual-shared','manual-cancelled'];
function dayKey(time){return new Date(time+WIB).toISOString().slice(0,10);}
function filter(input,now){
 const days=input.days===undefined?30:Number(input.days);
 if(!validDays.includes(days))s.fail('Periode harus 7, 30 atau 90 hari.');
 const accountId=input.accountId||'',blogId=input.blogId||'';
 if(typeof accountId!=='string'||typeof blogId!=='string'||blogId&&!accountId)s.fail('Filter blog tidak valid.');
 if(accountId&&!cfg.listAccounts().includes(accountId))s.fail('Akun tidak ditemukan.',404);
 if(blogId&&!cfg.getAccountBlogs(accountId).some(b=>String(b.blogId)===blogId))s.fail('Blog tidak ditemukan.',404);
 const today=dayKey(now),from=Date.parse(today+'T00:00:00+07:00')-(days-1)*DAY;
 return{days,accountId,blogId,from,to:now};
}
function report(input={},now=Date.now()){
 const f=filter(input,now),articles=s.listArticles(),byId=new Map(articles.map(a=>[a.id,a]));
 function matches(a){return !f.accountId||a?.accountId===f.accountId&&(!f.blogId||a?.blogId===f.blogId);}
 const owned=articles.filter(matches);
 function belongs(row){return matches(byId.get(row.articleId)||{accountId:row.bloggerAccountId,blogId:row.blogId});}
 const jobs=s.read('social-calendar',[]).filter(belongs),hist=s.read('native-publications',[]).filter(belongs);
 const byKey=new Map(hist.map(x=>[x.key,x])),jobKeys=new Set(jobs.filter(x=>['sending','published','uncertain'].includes(x.status)).map(x=>x.key));
 const rows=[];
 function row(x,source,status,at,extra={}){
  const a=byId.get(x.articleId);
  return {id:x.id,articleId:x.articleId,title:x.title||a?.title||'Artikel',bloggerAccountId:a?.accountId||x.bloggerAccountId||'',blogId:a?.blogId||x.blogId||'',source,platform:x.platform||source,destination:x.accountName||x.profileLabel||source,status,at,scheduledAt:x.scheduledAt||null,remoteId:x.remoteId||null,...extra};
 }
 for(const j of jobs){
  const h=byKey.get(j.key),linked=h&&jobKeys.has(j.key)&&['sending','published','uncertain'].includes(j.status);
  const x=linked?{...j,remoteId:h.remoteId||j.remoteId}:j;
  const state=linked&&h.status==='published'?'published':j.status;
  rows.push(row(x,'native',state,j.closedAt||j.startedAt||j.scheduledAt,{reason:j.reason||null,canReschedule:['missed','failed'].includes(j.status)}));
 }
 for(const h of hist)if(!jobKeys.has(h.key))rows.push(row(h,'native',h.status,h.finishedAt||h.createdAt));
 for(const d of s.read('social-dispatch',[]).filter(belongs)){
  // Count Postiz dispatch batches, not individual remote posts; acceptance does not mean published.
  rows.push(row({...d,accountName:(d.channels||[]).join(', '),platform:'postiz'},'postiz',d.status==='scheduled'?'remote-scheduled':d.status==='draft-created'?'remote-draft':'uncertain',d.createdAt||d.date,{scheduledAt:d.mode==='schedule'?d.date:null,channels:(d.channels||[]).length}));
 }
 for(const t of personal.list({},now).filter(belongs)){
  const state={scheduled:'manual-scheduled',ready:'manual-ready','reported-shared':'manual-shared',cancelled:'manual-cancelled'}[t.state]||'uncertain';
  rows.push(row({...t,platform:'facebook-personal'},'manual',state,t.closedAt||t.scheduledAt));
 }
 // Snapshot counts include future schedules and older actionable issues. History is date-filtered,
 // based on event/outcome timestamp (or scheduled time for pending entries).
 const counts=Object.fromEntries(statuses.map(x=>[x,0]));
 for(const r of rows)if(Object.hasOwn(counts,r.status))counts[r.status]++;
 const history=rows.filter(r=>Date.parse(r.at)>=f.from&&Date.parse(r.at)<=f.to).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const upcoming=rows.filter(r=>['scheduled','manual-scheduled','remote-scheduled'].includes(r.status)&&Date.parse(r.scheduledAt)>now).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
 const attention=rows.filter(r=>['uncertain','failed','missed','manual-ready'].includes(r.status)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const trend=Array.from({length:f.days},(_,i)=>({day:dayKey(f.from+i*DAY),published:0,remoteAccepted:0,manualShared:0,attention:0}));
 const daily=new Map(trend.map(r=>[r.day,r]));
 for(const r of history){const d=daily.get(dayKey(Date.parse(r.at)));if(!d)continue;
  if(r.status==='published')d.published++;
  else if(r.status==='remote-scheduled'||r.status==='remote-draft')d.remoteAccepted++;
  else if(r.status==='manual-shared')d.manualShared++;
  else if(['uncertain','failed','missed'].includes(r.status))d.attention++;
 }
 const grouped=new Map();
 for(const r of rows){const key=JSON.stringify([r.source,r.platform,r.destination]);let g=grouped.get(key);if(!g){g={source:r.source,platform:r.platform,destination:r.destination,total:0,published:0,scheduled:0,attention:0};grouped.set(key,g);}g.total++;if(r.status==='published')g.published++;if(['scheduled','remote-scheduled','manual-scheduled'].includes(r.status))g.scheduled++;if(['uncertain','failed','missed','manual-ready'].includes(r.status))g.attention++;}
 const activity=s.read('activity',[]).filter(x=>Date.parse(x.at)>=f.from&&Date.parse(x.at)<=f.to);
 const scopedActivity=activity.filter(x=>matches(x.accountId?x:byId.get(x.articleId)));
 // Copy only explicitly known fields; never return credentials, payloads, captions or raw exceptions.
 const events=scopedActivity.slice(0,100).map(({at,action,status,tool,accountId,blogId,articleId})=>({at,action,status,tool,accountId,blogId,articleId}));
 const mcp=scopedActivity.filter(x=>x.action==='mcp'),proposals=s.read('muse-social-proposals',[]).filter(x=>matches(x));
 return{timezone:'Asia/Jakarta',filter:{days:f.days,accountId:f.accountId,blogId:f.blogId},articles:{total:owned.length,published:owned.filter(a=>a.remoteStatus==='published'&&a.status!=='uncertain').length,draft:owned.filter(a=>['draft','edited','remote-draft'].includes(a.status)).length,queued:owned.filter(a=>a.status==='queued').length,uncertain:owned.filter(a=>a.status==='uncertain').length},
 counts,historyTotal:history.length,history:history.slice(0,100),upcoming:upcoming.slice(0,100),attention:attention.slice(0,100),trend,destinations:[...grouped.values()].sort((a,b)=>b.total-a.total).slice(0,100),events,mcp:{calls:mcp.length,success:mcp.filter(x=>x.status==='success').length,failed:mcp.filter(x=>x.status==='failed').length,last:mcp[0]?.at||null},proposals:{pending:proposals.filter(x=>x.status==='pending').length,review:proposals.filter(x=>['review-required','approving'].includes(x.status)).length},worker:calendar.health(),connections:native.publicAccounts().map(({id,platform,name,access,expired,expiresAt})=>({id,platform,name,access,expired,expiresAt})),postizConfigured:!!process.env.POSTIZ_API_KEY?.trim()};
}
module.exports={report};
