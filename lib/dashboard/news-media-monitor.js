'use strict';
// Operational evidence only: no remote calls, publication, rights checks or repair.
const crypto=require('node:crypto'),s=require('./studio'),cfg=require('../multiconfig'),editorial=require('./news-editorial');
const STORE='news-media-checks',MAX_RECORDS=4000,MAX_BLOGS=100,PER_BLOG=50,MAX_ROWS=100,TTL=24*3600000;
// An unchanged read-only metadata sync updates only remoteSyncedAt; it is not a content revision.
const digest=({remoteSyncedAt,...a})=>crypto.createHash('sha256').update(JSON.stringify(a)).digest('hex');
const k=(a,id=a.id)=>JSON.stringify([a.accountId,a.blogId,id]);
const bad=new Set(['unavailable','unexpected-type','embed-disabled']);
function save(a,kind,result){
 if(result.stale)return false;
 // Only store counts; exclude URLs, response headers, provider errors, tokens and HTML.
 const counts={checked:result.results.length,definitive:0,inconclusive:0,optimizationSuggested:0,omitted:result.omitted||0,missingRemote:0,missingPublic:0,unknown:0};
 if(kind==='health')for(const row of result.results){
  if(bad.has(row.state))counts.definitive++;
  else if(!['reachable','embed-enabled'].includes(row.state))counts.inconclusive++;
  if(row.optimizationSuggested===true)counts.optimizationSuggested++;
 }
 else if(kind==='live')for(const row of result.results){
  if(row.storedInBlogger===false)counts.missingRemote++;
  if(row.presentInPublicHtml===false)counts.missingPublic++;
  if(row.storedInBlogger===null||row.presentInPublicHtml===null)counts.unknown++;
 }
 else throw Error('Unknown media evidence kind');
 const record={accountId:a.accountId,blogId:a.blogId,articleId:a.id,kind,revision:digest(a),checkedAt:result.checkedAt,counts,
  ...(kind==='live'?{remoteBodyState:result.remoteBodyState,publicPageState:result.publicPageState}:{})};
 try{
  s.mutate(STORE,[],rows=>[record,...rows.filter(x=>!(k(x,x.articleId)===k(a)&&x.kind===kind))].slice(0,MAX_RECORDS));
  return true;
 }catch{ s.log('news-media-monitor','warning',{accountId:a.accountId,blogId:a.blogId,articleId:a.id});return false;}
}
function state(r,revision,now){
 if(!r)return {state:'not-checked'};
 const time=Date.parse(r.checkedAt);
 if(r.revision!==revision)return {state:'changed',checkedAt:r.checkedAt};
 if(!Number.isFinite(time)||time>now||now-time>=TTL)return {state:'expired',checkedAt:r.checkedAt};
 const counts=r.counts;
 if(!counts||typeof counts.checked!=='number')return {state:'not-checked'};
 const uncertain=r.kind==='health'?counts.inconclusive||counts.omitted:r.remoteBodyState!=='read'||r.publicPageState!=='html-read'||counts.unknown;
 const issue=r.kind==='health'?counts.definitive:counts.missingRemote||counts.missingPublic;
 return {state:issue?'issue':uncertain?'partial':counts.checked?'checked':'no-media',checkedAt:r.checkedAt,counts,
  ...(r.kind==='live'?{remoteBodyState:r.remoteBodyState,publicPageState:r.publicPageState}:{})};
}
function articleEvidence(a,now=Date.now()){
 const revision=digest(a),rows=s.read(STORE,[]).filter(x=>k(x,x.articleId)===k(a));
 const live=a.remoteStatus==='published'&&!!a.remoteId&&a.status!=='uncertain';
 return {health:state(rows.find(x=>x.kind==='health'),revision,now),live:live?state(rows.find(x=>x.kind==='live'),revision,now):{state:'not-applicable'}};
}
function allowedBlogs(){
 const out=[];
 for(const accountId of cfg.listAccounts()){
  const c=cfg.getAccountCredentials(accountId);if(!c?.tokens?.refresh_token)continue;
  for(const b of cfg.getAccountBlogs(accountId)){const blogId=String(b.blogId);if(Array.isArray(c.selectedBlogIds)&&!c.selectedBlogIds.includes(blogId))continue;out.push({accountId,blogId,name:b.name||blogId});}
 }
 return out;
}
function calculate(targets,now=Date.now()){
 const records=new Map(s.read(STORE,[]).map(r=>[k(r,r.articleId)+'|'+r.kind,r])),tasks=s.read('muse-tasks',[]),articleGroups=new Map(targets.map(t=>[k(t,''),[]]));
 for(const a of s.listArticles()){const group=articleGroups.get(k(a,''));if(group)group.push(a);}
 const blogs=[],rows=[];
 for(const t of targets){
  const owned=articleGroups.get(k(t,'')),sample=owned.slice().reverse().slice(0,PER_BLOG);
  const summary={...t,localArticles:owned.length,sampledArticles:sample.length,newsArticles:0,attention:0,missingFeatured:0,missingAlt:0,missingProvenance:0,healthIssues:0,liveIssues:0,healthNeedsCheck:0,liveNeedsCheck:0,inconclusive:0,optimizationSuggested:0,truncated:owned.length>sample.length};
  for(const a of sample){
   if(!editorial.metadata(a,tasks))continue;
   summary.newsArticles++;
   const im=a.newsMedia?.image,live=a.remoteStatus==='published'&&!!a.remoteId&&a.status!=='uncertain',rev=digest(a);
   const health=state(records.get(k(a)+'|health'),rev,now),remote=live?state(records.get(k(a)+'|live'),rev,now):{state:'not-applicable'};
   const flags=[];
   function flag(name,condition){if(condition){summary[name]++;flags.push(name);}}
   flag('missingFeatured',!a.featuredImageUrl);
   flag('missingAlt',!!a.featuredImageUrl&&!a.featuredImageAlt?.trim());
   flag('missingProvenance',!!a.featuredImageUrl&&(!im||im.url!==a.featuredImageUrl||!im.permissionBasis||!im.credit||!im.sourceUrl));
   flag('healthIssues',health.state==='issue');
   flag('liveIssues',remote.state==='issue');
   flag('healthNeedsCheck',['not-checked','changed','expired'].includes(health.state)&&!!(a.featuredImageUrl||(a.newsMedia?.video&&a.newsMedia.video.mode!=='link')||/!\[|<img\b/i.test(a.body||'')));
   flag('liveNeedsCheck',live&&['not-checked','changed','expired'].includes(remote.state));
   flag('inconclusive',health.state==='partial'||remote.state==='partial'||!!health.counts?.inconclusive||!!health.counts?.omitted||!!remote.counts?.unknown||!!remote.counts&&remote.publicPageState!=='html-read');
   flag('optimizationSuggested',!!health.counts?.optimizationSuggested);
   if(flags.length)summary.attention++;
   rows.push({articleId:a.id,accountId:a.accountId,blogId:a.blogId,title:a.title,status:a.status,remoteStatus:a.remoteStatus||null,flags,health,live:remote});
  }
  blogs.push(summary);
 }
 const urgency=r=>r.flags.some(x=>['healthIssues','liveIssues','missingFeatured'].includes(x))?2:r.flags.length?1:0;
 rows.sort((a,b)=>urgency(b)-urgency(a));
 const totals={};for(const name of ['localArticles','sampledArticles','newsArticles','attention','missingFeatured','missingAlt','missingProvenance','healthIssues','liveIssues','healthNeedsCheck','liveNeedsCheck','inconclusive','optimizationSuggested'])totals[name]=blogs.reduce((sum,b)=>sum+b[name],0);
 return {checkedAt:new Date(now).toISOString(),freshnessHours:24,perBlogLimit:PER_BLOG,totals,blogs,articles:rows.slice(0,MAX_ROWS),articleRowsTruncated:rows.length>MAX_ROWS,truncated:blogs.some(b=>b.truncated),note:'Latest local news sample per blog, not entire remote Blogger archive. Evidence expires after 24h or local article revision changes. Reachability and markup are not playback, factual or rights verification. No remote calls or automatic repairs.'};
}
function report(a,now){s.target(a.accountId,a.blogId);return calculate([{accountId:a.accountId,blogId:a.blogId}],now);}
function workspace(now){const all=allowedBlogs(),r=calculate(all.slice(0,MAX_BLOGS),now);return {...r,registeredBlogs:all.length,blogsTruncated:all.length>MAX_BLOGS};}
module.exports={articleEvidence,save,report,workspace,digest};

const repairActions={
 missingFeatured:'Prepare relevant, authorized image with discover_news_media and preview_news_media.',
 missingAlt:'Provide accurate descriptive alt text using preview_news_media.',
 missingProvenance:'Verify original publisher, credit and reuse permission; record with preview_news_media.',
 healthIssues:'Recheck URL and embeddability; use preview_news_media_fallback for a confirmed broken video.',
 liveIssues:'Inspect Blogger and public markup; compare draft and LIVE before proposing a correction.',
 optimizationSuggested:'Consider WebP optimization only with permission to modify and CDN cost confirmation.',
 healthNeedsCheck:'Run check_news_media_health.',
 liveNeedsCheck:'Run verify_published_news_media.',
 inconclusive:'Recheck incomplete evidence later; do not remove media solely because a check was blocked.'
};
function repairQueue(a,now){
 const r=report(a,now);
 const items=r.articles.filter(x=>x.flags.length).map(x=>({...x,priority:x.flags.some(f=>['healthIssues','liveIssues','missingFeatured'].includes(f))?'high':'normal',recommendations:x.flags.map(f=>repairActions[f]),status:'review-needed'}));
 return {items,total:items.length,sampleLimit:r.perBlogLimit,truncated:r.truncated,note:'Derived worklist, not automatic changes or publication jobs. Recheck before repair; entries clear as current evidence and metadata change. Never infer rights from credit alone.'};
}
module.exports.repairQueue=repairQueue;
