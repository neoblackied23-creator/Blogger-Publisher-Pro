'use strict';
const crypto=require('node:crypto'),s=require('./studio'),index=require('./remote-link-index');
const STORE='blogger-sync',LIMIT=50;
const same=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
const active=new Set(),key=t=>JSON.stringify([t.accountId,t.blogId]);
let timer=null,running=false;
const rows=()=>s.read(STORE,[]);
function status(t){s.target(t.accountId,t.blogId);return {...(rows().find(x=>same(x,t))||{accountId:t.accountId,blogId:t.blogId,enabled:false,intervalMinutes:360,cursor:null,nextRunAt:null}),running:active.has(key(t)),readOnlyRemote:true};}
function save(t,fields){const old=rows(),i=old.findIndex(a=>same(a,t)),row={...(i<0?{accountId:t.accountId,blogId:t.blogId}:old[i]),...fields};if(i<0)old.push(row);else old[i]=row;s.write(STORE,old);return row;}
function configure(t){status(t);if(typeof t.enabled!=='boolean')s.fail('Status otomatis harus boolean.');
 const intervalMinutes=t.intervalMinutes??360;if(!Number.isInteger(intervalMinutes)||intervalMinutes<60||intervalMinutes>1440)s.fail('Interval 60–1440 menit.');
 save(t,{enabled:t.enabled,intervalMinutes,cursor:null,nextRunAt:t.enabled?new Date(Date.now()+intervalMinutes*60000).toISOString():null,configuredAt:new Date().toISOString(),configRevision:crypto.randomUUID()});return status(t);
}
async function batch(t,clientFactory=s.blogger){
 status(t);const limit=t.limit??LIMIT;if(!Number.isInteger(limit)||limit<1||limit>LIMIT)s.fail('Limit 1–50.');
 if(t.afterId!==undefined&&t.afterId!==null&&(typeof t.afterId!=='string'||t.afterId.length>250))s.fail('Cursor tidak valid.');
 const k=key(t);if(active.has(k))s.fail('Sinkronisasi blog sedang berjalan.',409);active.add(k);
 try{
  const all=s.listArticles().filter(a=>same(a,t)&&a.remoteId&&a.status!=='uncertain'&&(!t.afterId||a.id>t.afterId)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const selected=all.slice(0,limit),results=[];
  for(const a of selected){if(require('./migration').locked())break;try{results.push(await s.syncKnownArticle({...t,articleId:a.id},clientFactory));}catch(e){results.push({articleId:a.id,remoteId:a.remoteId,error:e.studioError?e.message:'Permintaan Blogger gagal; metadata lama dipertahankan.'});}}
  const nextCursor=results.length&&all.length>results.length?selected[results.length-1].id:null;
  let indexResult=null;if(t.refreshIndex===true&&!nextCursor&&!require('./migration').locked())try{indexResult=await index.sync(t,clientFactory);}catch(e){indexResult={error:e.studioError?e.message:'Indeks gagal diperbarui.'};}
  return {processed:results.length,changed:results.filter(x=>x.changed).length,missing:results.filter(x=>x.remoteStatus==='missing').length,failed:results.filter(x=>x.error).length,results,nextCursor,index:indexResult,readOnlyRemote:true};
 }finally{active.delete(k);}
}
async function tick(clientFactory=s.blogger,now=Date.now()){
 if(running||require('./migration').locked())return;running=true;
 try{const t=rows().filter(x=>x.enabled&&Date.parse(x.nextRunAt)<=now&&!active.has(key(x))).sort((a,b)=>Date.parse(a.nextRunAt)-Date.parse(b.nextRunAt))[0];if(!t)return;
  let result;try{result=await batch({...t,afterId:t.cursor,refreshIndex:true},clientFactory);}catch{result={failed:1,error:'Sinkronisasi gagal.'};}
  const current=rows().find(x=>same(x,t));if(!current?.enabled||current.configRevision!==t.configRevision)return;
  save(t,{cursor:result.nextCursor??null,lastRunAt:new Date(now).toISOString(),lastResult:{processed:result.processed??0,changed:result.changed??0,missing:result.missing??0,failed:result.failed??0,indexError:result.index?.error??null},nextRunAt:new Date(now+(result.nextCursor?60000:t.intervalMinutes*60000)).toISOString()});
 }finally{running=false;}
}
function start(){if(!timer){timer=setInterval(()=>tick().catch(()=>console.warn('Blogger metadata sync failed.')),60000);timer.unref?.();}}
function stop(){clearInterval(timer);timer=null;}
module.exports={status,configure,batch,tick,start,stop};
