'use strict';
const crypto=require('node:crypto'),s=require('../dashboard/studio'),{getOrCreateApiKey}=require('../multiconfig');
const STORE='mcp-access',profiles=['full','read-only','blog-read','blog-write'];
const scopedRead=new Set(['list_articles','get_article','get_blog_profile','list_remote_posts','publish_dry_run','audit_advanced_seo','get_news_media_monitor','get_news_media_schedule','get_news_media_repair_queue','check_news_media_health','rank_news_media_candidates','preview_news_media_fallback','verify_published_news_media','get_news_pipeline_status','validate_article_media','discover_news_media','preview_news_media','get_blogger_sync_status','get_blog_domain_status','list_news_stories','get_news_story','find_news_topic_matches','get_remote_link_index_status','audit_internal_links','suggest_internal_links','get_internal_link_graph']);
const scopedWrite=new Set(['apply_news_media','create_draft','update_article','unqueue_article','queue_draft','send_draft','publish_article']);
const idOnly=new Set(['queue_draft','send_draft','publish_article']);
const diagnostic=new Set(['storage_status','check_storage_integrity']);
const hash=k=>crypto.createHash('sha256').update(k).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const initial=()=>({legacyEnabled:true,keys:[]});
function read(){const r=s.read(STORE,initial());if(typeof r.legacyEnabled!=='boolean'||!Array.isArray(r.keys))s.fail('Konfigurasi akses MCP tidak valid.',503);return r;}
const live=(k,now=Date.now())=>!k.revokedAt&&(!k.expiresAt||Date.parse(k.expiresAt)>now);
function summary(k){const {digest,...safe}=k;return {...safe,active:live(k)};}
function status(){const r=read();return {legacyEnabled:r.legacyEnabled,keys:r.keys.map(summary),profiles};}
function update(fn){return s.mutate(STORE,initial(),r=>{if(typeof r.legacyEnabled!=='boolean'||!Array.isArray(r.keys))s.fail('Konfigurasi akses MCP tidak valid.',503);return fn(r);});}
function issue(input){
 const label=s.text(input.label,80,'Nama konektor',true),profile=input.profile;
 if(!profiles.includes(profile))s.fail('Profil akses tidak valid.');
 let scope={};if(profile.startsWith('blog-')){s.target(input.accountId,input.blogId);scope={accountId:input.accountId,blogId:input.blogId};}
 let expiresAt=null;if(input.days!==undefined&&input.days!==null){if(!Number.isInteger(input.days)||input.days<1||input.days>365)s.fail('Masa berlaku 1–365 hari.');expiresAt=new Date(Date.now()+input.days*86400000).toISOString();}
 const token='bpm_'+crypto.randomBytes(32).toString('hex'),k={id:crypto.randomUUID(),label,profile,...scope,digest:hash(token),createdAt:new Date().toISOString(),expiresAt,lastUsedAt:null,revokedAt:null};
 update(r=>{if(r.keys.length>=250)s.fail('Batas riwayat key tercapai.',409);return {...r,keys:[...r.keys,k]};});
 return {key:token,connector:summary(k)};
}
function revoke(id){let result;update(r=>{const k=r.keys.find(x=>x.id===id);if(!k)s.fail('Konektor tidak ditemukan.',404);if(!k.revokedAt)k.revokedAt=new Date().toISOString();result=summary(k);return r;});return result;}
function legacy(enabled){if(typeof enabled!=='boolean')s.fail('Status legacy harus boolean.');update(r=>{if(!enabled&&!r.keys.some(k=>k.profile==='full'&&live(k)))s.fail('Buat key full yang aktif terlebih dahulu.',409);return {...r,legacyEnabled:enabled};});return status();}
function authenticate(token){
 if(typeof token!=='string'||token.length>256)return null;const r=read();
 if(r.legacyEnabled&&equal(hash(token),hash(getOrCreateApiKey())))return {id:'legacy',profile:'full'};
 if(!/^bpm_[a-f0-9]{64}$/.test(token))return null;
 const digest=hash(token),k=r.keys.find(x=>equal(x.digest,digest)&&live(x));if(!k)return null;
 if(!k.lastUsedAt||Date.now()-Date.parse(k.lastUsedAt)>300000)try{update(state=>{const row=state.keys.find(x=>x.id===k.id);if(row&&live(row))row.lastUsedAt=new Date().toISOString();return state;});}catch{}
 return summary(k);
}
function visible(principal,name){
 if(principal.profile==='full')return true;
 if(name==='list_accounts'||name==='list_tool_groups')return true;
 if(scopedRead.has(name))return true;
 if(principal.profile==='read-only')return diagnostic.has(name);
 return principal.profile==='blog-write'&&scopedWrite.has(name);
}
function authorize(p,name,args){
 if(!visible(p,name))s.fail('Tool tidak diizinkan oleh key ini.',403);
 if(!p.profile.startsWith('blog-')||['list_accounts','list_tool_groups'].includes(name))return;
 let scope=args;if(idOnly.has(name)){try{scope=s.getArticle(args.id);}catch{s.fail('Blog di luar akses key ini.',403);}}
 if(scope.accountId!==p.accountId||scope.blogId!==p.blogId)s.fail('Blog di luar akses key ini.',403);
 // Verify selected blog independently of cached lists.
 s.target(p.accountId,p.blogId);
}
function middleware(req,res,next){
 const x=req.headers['x-api-key'],auth=req.headers.authorization,b=typeof auth==='string'&&/^Bearer /i.test(auth)?auth.slice(7):undefined;
 if(x&&b&&x!==b)return res.status(401).json({error:'Conflicting credentials.'});
 try{const p=authenticate(x||b);if(!p)return res.status(401).json({error:'Unauthorized: Invalid, expired or revoked API key.'});req.mcpPrincipal=p;next();}catch{return res.status(503).json({error:'MCP authentication unavailable.'});}
}
module.exports={status,issue,revoke,legacy,authenticate,authorize,visible,middleware};
