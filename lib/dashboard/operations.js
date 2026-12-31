'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const s=require('./studio'),cfg=require('../multiconfig');
function disk(){
 let free=null,total=null,size=0,complete=true,count=0;
 try{const f=fs.statfsSync(cfg.BASE_DIR);free=f.bavail*f.bsize;total=f.blocks*f.bsize;}catch{}
 function walk(p){for(const d of fs.readdirSync(p,{withFileTypes:true})){if(++count>20000){complete=false;return;}const f=path.join(p,d.name);if(d.isSymbolicLink())continue;if(d.isDirectory())walk(f);else if(d.isFile())size+=fs.statSync(f).size;if(!complete)return;}}
 try{walk(cfg.BASE_DIR);}catch{complete=false;}
 let lastBackup=null;try{lastBackup=s.read('backup-receipt',null)?.createdAt||null;}catch{}return {freeBytes:free,totalBytes:total,dataBytes:size,measurementComplete:complete,filesScanned:count,lastBackup};
}
function tokenStatus({accountId}){
 if(!cfg.listAccounts().includes(accountId))s.fail('Akun tidak ditemukan.',404);
 const t=cfg.getAccountCredentials(accountId)?.tokens||{},expires=Number(t.expiry_date)||null;
 return {accountId,refreshTokenPresent:!!t.refresh_token,accessTokenPresent:!!t.access_token,expiresAt:expires?new Date(expires).toISOString():null,accessTokenState:!t.access_token?'missing':expires===null?'unknown':expires<=Date.now()?'expired':expires-Date.now()<300000?'expiring':'unexpired',remoteValidityVerified:false};
}
async function testBlogger(a,client=s.blogger){
 s.target(a.accountId,a.blogId);const start=Date.now();
 try{const r=await client(a.accountId,a.blogId).blogs.get({blogId:a.blogId},{timeout:10000,retry:false});if(String(r.data?.id)!==a.blogId)return {reachable:true,authorized:false,code:'BLOG_ID_MISMATCH',quotaRemaining:null};return {reachable:true,authorized:true,blogId:a.blogId,latencyMs:Date.now()-start,quotaRemaining:null,checkedAt:new Date().toISOString(),readOnly:true};}
 catch(e){const status=Number(e.response?.status)||null;return{reachable:status!==null,authorized:status===401||status===403?false:null,code:status===401?'UNAUTHORIZED':status===403?'FORBIDDEN':status===429?'RATE_LIMIT':'CONNECTION_FAILED',httpStatus:status,quotaRemaining:null,latencyMs:Date.now()-start};}
}
function deepHealth(){
 const basic=require('../mcp/inspection').health(),storage=disk(),mem=process.memoryUsage(),cpu=process.cpuUsage(),seconds=process.uptime(),failures=require('./queue-safety').list();
 const warnings=[];if(!basic.storageWritable)warnings.push('STORAGE_NOT_WRITABLE');if(!basic.authorizedBloggerAccounts)warnings.push('NO_BLOGGER_ACCOUNT');if(storage.freeBytes!==null&&storage.freeBytes<512*1024*1024)warnings.push('LOW_DISK_SPACE');if(basic.queueCounts.uncertain)warnings.push('UNCERTAIN_PUBLICATIONS');warnings.push('REMOTE_CONNECTIVITY_NOT_VERIFIED');
 return{...basic,overallStatus:!basic.storageWritable?'error':!basic.authorizedBloggerAccounts?'not_ready':'needs_remote_verification',server:{platform:process.platform,nodeVersion:process.version,memoryRssBytes:mem.rss,heapUsedBytes:mem.heapUsed,averageCpuPercent:seconds?Math.round((cpu.user+cpu.system)/1e6/seconds*10000)/100:null,totalSystemMemoryBytes:os.totalmem()},storage,queue:{...basic.queueCounts,failed:failures.filter(x=>x.state==='held').length,retrying:failures.filter(x=>x.state==='retry-wait').length},warnings,readyToPublish:false,notes:['Remote authorization must be verified separately; quota remaining is not available from local diagnostics. CPU is process lifetime average, not instantaneous.']};
}
function dryRun(a){
 s.target(a.accountId,a.blogId);const article=s.getArticle(a.articleId);if(article.accountId!==a.accountId||article.blogId!==a.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);
 const mode=a.mode||'draft';if(!['draft','published'].includes(mode))s.fail('Mode tidak valid.');
 const warnings=[],blockers=[];if(article.status==='uncertain')blockers.push('UNCERTAIN_PUBLISH');if(['scheduled','missing'].includes(article.remoteStatus))blockers.push('REMOTE_STATUS_HOLD');if(article.remoteStatus==='published'&&mode==='draft')blockers.push('ALREADY_PUBLISHED');
 let editorial=null;if(mode==='published'&&require('./news-editorial').metadata(article)){editorial=require('./news-editorial').decision(article);if(!editorial.publishAllowed)blockers.push('NEWS_EDITORIAL_HOLD');}
 const format=s.renderArticle(article,{hero:true}),html=format.html;if(!html.trim())blockers.push('EMPTY_RENDERED_BODY');
 if(!article.description)warnings.push('MISSING_DESCRIPTION');if(article.affiliateLinks?.length&&!article.affiliateDisclosure)warnings.push('MISSING_AFFILIATE_DISCLOSURE');
 if(article.scheduledAt&&Date.parse(article.scheduledAt)>Date.now())warnings.push('SCHEDULE_IN_FUTURE');
 return{articleId:article.id,mode,operation:article.remoteId?(mode==='published'&&article.remoteStatus!=='published'?'patch-and-publish':'patch'):'insert',title:article.title,renderedBytes:Buffer.byteLength(html),formatChanges:format.changes,editorial,labels:article.labels,localChecksPassed:!blockers.length,blockers,warnings,remoteConnectivityVerified:false,remoteWrite:false,notes:['Local simulation only. An explicit publish action is still required.']};
}
module.exports={deepHealth,tokenStatus,testBlogger,disk,dryRun};
