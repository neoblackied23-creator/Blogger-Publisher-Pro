'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const s=require('../dashboard/studio'),cfg=require('../multiconfig'),pkg=require('../../package.json');
function health(){
 let storageWritable=false,dir;
 try{const root=path.join(cfg.BASE_DIR,'studio');fs.mkdirSync(root,{recursive:true,mode:0o700});dir=fs.mkdtempSync(path.join(root,'.health-'));const p=path.join(dir,'probe');fs.writeFileSync(p,'ok');storageWritable=fs.readFileSync(p,'utf8')==='ok';}catch{}finally{if(dir)try{fs.rmSync(dir,{recursive:true,force:true});}catch{storageWritable=false;}}
 const accounts=cfg.listAccounts(),authorized=accounts.filter(id=>!!cfg.getAccountCredentials(id)?.tokens?.refresh_token);
 const native=require('../dashboard/native-social').publicAccounts(),m=s.metrics(),count=rows=>rows.reduce((a,x)=>(a[x.status]=(a[x.status]||0)+1,a),{});
 return {version:pkg.version,uptimeSeconds:Math.floor(process.uptime()),storageWritable,bloggerAccounts:accounts.length,authorizedBloggerAccounts:authorized.length,yieldConnections:require('../dashboard/yield-studio').connectionList().length,socialDestinations:{native:native.length,publishEnabled:native.filter(x=>x.access==='publish-enabled'&&!x.expired).length,postizConfigured:!!process.env.POSTIZ_API_KEY?.trim(),postizCount:null},queueCounts:{draft:m.draft,queued:m.queued,published:m.published,uncertain:m.uncertain,jobs:m.jobs,social:count(s.read('social-calendar',[])),writing:count(require('../dashboard/muse').list())},remoteConnectivityVerified:false};
}
function listArticles(a){
 s.target(a.accountId,a.blogId);
 let rows=s.listArticles().filter(x=>x.accountId===a.accountId&&x.blogId===a.blogId);
 // Preserve the original array response unless the caller opts into filters/pagination.
 if(!['status','query','limit','cursor','view'].some(k=>Object.hasOwn(a,k)))return rows;
 const q=s.contentKey(a.query||''),status=a.status||'all',limit=a.limit||25;
 rows=rows.filter(x=>(status==='all'||x.status===status)&&(!q||s.contentKey([x.title,x.description,...(x.labels||[])].join(' ')).includes(q)));
 const total=rows.length,scope=crypto.createHash('sha256').update(JSON.stringify([a.accountId,a.blogId,status,q,...(a.view==='summary'?['summary']:[])])).digest('hex');
 const sortKey=x=>String(x.createdAt||'')+'|'+x.id;
 rows.sort((a,b)=>sortKey(b).localeCompare(sortKey(a)));
 if(a.cursor){let c;try{c=JSON.parse(Buffer.from(a.cursor,'base64url').toString('utf8'));}catch{s.fail('Cursor tidak valid.');}if(c?.scope!==scope||typeof c?.after!=='string')s.fail('Cursor tidak cocok dengan filter atau blog.');rows=rows.filter(x=>sortKey(x).localeCompare(c.after)<0);}
 const page=rows.slice(0,limit),nextCursor=rows.length>limit?Buffer.from(JSON.stringify({scope,after:sortKey(page.at(-1))})).toString('base64url'):null;
 return {articles:a.view==='summary'?page.map(({id,accountId,blogId,title,description,labels,status,createdAt,updatedAt,remoteId,remoteStatus,remoteUrl,scheduledAt})=>({id,accountId,blogId,title,description,labels,status,createdAt,updatedAt,remoteId,remoteStatus,remoteUrl,scheduledAt})):page,total,limit,nextCursor};
}
const groups=['blogger','social','yield','wordpress','longform','content','system'];
function group(name){
 if(/^(yield_|.*yield.*connection|.*yield.*job)/.test(name))return 'yield';
 if(/^(wordpress_|.*wordpress)/.test(name))return 'wordpress';
 if(/^(longform_|.*book_|.*novel_|.*series|.*manuscript)/.test(name))return 'longform';
 if(/social|facebook|repurpose|campaign/.test(name))return 'social';
 if(/^(test_blogger_connection|publish_dry_run|list_accounts|list_articles|create_draft|get_article|update_article|queue_draft|unqueue_article|send_draft|publish_article|list_remote_posts|sync_remote_link_index|get_remote_link_index_status|sync_blogger_article|sync_blogger_articles|get_blogger_sync_status|configure_blogger_sync|get_blog_domain_status|check_blog_domain|reconcile_blog_domain|import_remote_article|recover_uncertain_article|.*blog_profile|.*blog_workspace|.*publish_schedule|list_schedules)$/.test(name))return 'blogger';
 if(/health_check|capabilities|activity_summary|idempotency|workflow_status|storage_status|check_storage_integrity|operations_report|telegram_alert_status|queue_failure|queue_recovery|token_expiry/.test(name))return 'system';
 return 'content';
}
function workflow(a){
 s.target(a.accountId,a.blogId);const article=s.getArticle(a.articleId);
 if(article.accountId!==a.accountId||article.blogId!==a.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);
 const select=(file,fn)=>s.read(file,[]).filter(x=>x.articleId===article.id).map(fn);
 const native=select('native-publications',x=>({id:x.id,platform:x.platform,destinationId:x.accountId,destinationName:x.accountName,status:x.status,remoteId:x.remoteId||null,at:x.finishedAt||x.createdAt,deliveryVerified:x.status==='published'?'provider-accepted':false}));
 const schedules=select('social-calendar',x=>({id:x.id,platform:x.platform,destinationId:x.accountId,destinationName:x.accountName,status:x.status,remoteId:x.remoteId||null,scheduledAt:x.scheduledAt,deliveryVerified:x.status==='published'?'provider-accepted':false}));
 const postiz=select('social-dispatch',x=>({id:x.id,destinationIds:x.channels,status:x.status,scheduledAt:x.date,deliveryVerified:false}));
 const manual=select('facebook-personal-tasks',x=>({id:x.id,destinationName:x.profileLabel,status:x.status,scheduledAt:x.scheduledAt,deliveryVerified:false}));
 const proposals=select('muse-social-proposals',x=>({id:x.id,route:x.route,destinationId:x.destinationId,status:x.status,resultId:x.resultId,scheduledAt:x.scheduledAt}));
 return {article:{id:article.id,title:article.title,status:article.status,remoteStatus:article.remoteStatus||null,remoteId:article.remoteId||null,remoteUrl:article.remoteUrl||null,scheduledAt:article.scheduledAt||null},social:{native,schedules,postiz,manual,proposals},remoteConnectivityVerified:false,notes:['Local records only. Native IDs indicate provider acceptance, Postiz schedule acceptance is not delivery, manual shares are user-reported.']};
}
module.exports={health,listArticles,groups,group,workflow};
