'use strict';
const s=require('./studio'),file='queue-failures';
function list(input={}){const rows=s.read(file,[]);return rows.filter(x=>(!input.accountId||x.accountId===input.accountId)&&(!input.blogId||x.blogId===input.blogId));}
function record(article,e,now=Date.now()){
 const rows=list(),old=rows.find(x=>x.articleId===article.id),attempts=(old?.attempts||0)+1;
 const status=Number(e.response?.status||e.status)||null;let state='held',reason='KNOWN_OR_UNCERTAIN_FAILURE';
 // Only retry an error explicitly marked before any provider write. Never retry an ambiguous remote send.
 if(e.beforeProviderWrite===true&&[502,503,504].includes(status)&&attempts<4){state='retry-wait';reason='PRE_WRITE_TRANSIENT';}
 const row={articleId:article.id,accountId:article.accountId,blogId:article.blogId,state,reason,attempts,httpStatus:status,at:new Date(now).toISOString(),nextAttemptAt:state==='retry-wait'?new Date(now+60_000*2**(attempts-1)).toISOString():null};
 s.write(file,[row,...rows.filter(x=>x.articleId!==article.id)]);return row;
}
function eligible(article,now=Date.now()){const row=list().find(x=>x.articleId===article.id);return !row||row.state==='retry-wait'&&Date.parse(row.nextAttemptAt)<=now;}
function clear(id){const rows=list();if(rows.some(x=>x.articleId===id))s.write(file,rows.filter(x=>x.articleId!==id));}
function release(a){s.target(a.accountId,a.blogId);const row=s.getArticle(a.articleId);if(row.accountId!==a.accountId||row.blogId!==a.blogId)s.fail('Artikel tidak ditemukan.',404);if(a.confirm!==true||row.status==='uncertain'||row.status!=='queued')s.fail('Hanya antrean yang bukan uncertain dapat dilepas setelah konfirmasi.',409);clear(row.id);return {articleId:row.id,released:true};}
module.exports={list,record,eligible,clear,release};
