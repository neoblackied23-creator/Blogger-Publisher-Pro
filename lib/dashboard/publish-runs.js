'use strict';
// One automatic Blogger publishing attempt per blog per UTC minute; no missed-tick replay.
const s=require('./studio'),qs=require('./queue-safety'),store='publish-job-runs';
const rows=()=>s.read(store,[]);
function setRun(id,changes){s.mutate(store,[],all=>all.map(x=>x.id===id?{...x,...changes}:x));}
function recover(){
 const articles=new Map(s.listArticles().map(a=>[a.id,a]));
 return s.mutate(store,[],all=>all.map(r=>r.state==='running'?{...r,state:articles.get(r.articleId)?.status==='published'?'published':'interrupted',finishedAt:new Date().toISOString(),recovered:true}:r));
}
async function run(job,{now=Date.now(),publish=s.publishArticle}={}){
 const slot=Math.floor(now/60000),key=job.accountId+'|'+job.blogId+'|'+slot;
 const failures=new Map(qs.list(job).map(r=>[r.articleId,r]));
 const a=s.listArticles().filter(x=>x.accountId===job.accountId&&x.blogId===job.blogId&&x.status==='queued'&&!s.isArticleActive(x.id)&&!['published','scheduled','missing'].includes(x.remoteStatus)&&(!x.scheduledAt||Date.parse(x.scheduledAt)<=now)&&(!failures.has(x.id)||failures.get(x.id).state==='retry-wait'&&Date.parse(failures.get(x.id).nextAttemptAt)<=now)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt))[0];
 if(!a)return{state:'empty'};
 let reserved=false;const entry={id:key,jobId:job.id,articleId:a.id,accountId:job.accountId,blogId:job.blogId,slot,state:'running',startedAt:new Date(now).toISOString()};
 s.mutate(store,[],all=>{if(all.some(r=>r.id===key||r.state==='running'&&r.accountId===job.accountId&&r.blogId===job.blogId))return;reserved=true;return [entry,...all.filter(r=>r.state==='running'),...all.filter(r=>r.state!=='running'&&r.slot>=slot-1440*7).slice(0,999)];});
 if(!reserved)return{state:'duplicate-tick'};
 // Article could have been unqueued by an operator while we acquired the slot.
 if(s.getArticle(a.id).status!=='queued'){setRun(key,{state:'skipped',finishedAt:new Date().toISOString()});return{state:'skipped'};}
 let result;try{result=await publish(a.id,'published');}
 catch(e){try{qs.record(a,e,now);}catch{}setRun(key,{state:'failed',finishedAt:new Date().toISOString()});s.log('schedule','failed',{jobId:job.id,accountId:job.accountId,blogId:job.blogId});return{state:'failed',articleId:a.id};}
 // A bookkeeping error cannot turn a confirmed provider success into a retry.
 try{setRun(key,{state:'published',finishedAt:new Date().toISOString()});}catch{}try{qs.clear(a.id);}catch{}return{state:'published',articleId:result.id};
}
function status(input){s.target(input.accountId,input.blogId);const own=x=>x.accountId===input.accountId&&x.blogId===input.blogId;
 return{runs:rows().filter(own).slice(0,50),queue:qs.list(input),uncertain:s.listArticles().filter(x=>own(x)&&x.status==='uncertain').map(({id,title,remoteId})=>({id,title,remoteId})),remoteConnectivityVerified:false};
}
module.exports={run,recover,status};
