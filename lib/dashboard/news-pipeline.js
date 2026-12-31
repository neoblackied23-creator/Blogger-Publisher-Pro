'use strict';
const s=require('./studio'),editorial=require('./news-editorial'),monitor=require('./news-media-monitor');
// A read-only, article-scoped summary: never return other blogs' matches or lease tokens.
function status(input){
 s.target(input.accountId,input.blogId);
 const a=s.getArticle(input.articleId);
 if(a.accountId!==input.accountId||a.blogId!==input.blogId)s.fail('Artikel tidak ditemukan pada blog ini.',404);
 if(!editorial.metadata(a))s.fail('Artikel bukan berita.',409);
 const r=editorial.decision(a),media=monitor.articleEvidence(a);
 const t=a.sourceTaskId?s.read('muse-tasks',[]).find(x=>x.id===a.sourceTaskId&&x.accountId===a.accountId&&x.blogId===a.blogId):null;
 const next=[],provenance=!!r.mediaAudit?.image&&r.mediaAudit.image.url===a.featuredImageUrl;
 if(!a.featuredImageUrl||!a.featuredImageAlt||!provenance||r.mediaAudit?.warnings.some(w=>w.startsWith('Invalid stored ')))next.push('preview_news_media / apply_news_media');
 if(['not-checked','changed','expired','partial','issue'].includes(media.health.state))next.push('check_news_media_health');
 if(['queued','uncertain'].includes(a.status)||['missing','scheduled'].includes(a.remoteStatus)||s.isArticleActive(a.id))next.push('Check publication queue/recovery before changing or resending.');
 else if(!r.publishAllowed)next.push('Resolve editorial issues or review the current revision in dashboard.');
 else if(a.remoteStatus==='published'&&a.status==='published'){if(media.live.state!=='checked')next.push('verify_published_news_media');}
 else next.push('publish_dry_run before explicitly requested queue/publish.');
 return {articleId:a.id,status:a.status,remoteStatus:a.remoteStatus||null,task:t?{id:t.id,status:t.status,queueOnComplete:t.queueOnComplete===true}:null,
 editorial:{mode:r.mode,revision:r.revision,approved:r.approved,requiresReview:r.requiresReview,localGateAllows:r.publishAllowed,issues:r.issues,warnings:r.warnings,autoBlockers:r.autoBlockers},
 media:{featuredImage:!!a.featuredImageUrl,alt:!!a.featuredImageAlt,provenance,videoMode:r.mediaAudit?.video?.mode||null,warnings:r.mediaAudit?.warnings||[],...media},next,note:'Read-only local status, not confirmation of rights, facts, remote publication or AdSense eligibility. Recommendations do not alter policy or authorize publication.'};
}
module.exports={status};
