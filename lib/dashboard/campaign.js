'use strict';
const crypto=require('node:crypto'),s=require('./studio'),editorial=require('./editorial'),bulk=require('./bulk'),muse=require('./muse'),automation=require('./automation'),media=require('./media'),repurpose=require('./repurpose'),social=require('./muse-social');
const STORE='campaigns',platforms=Object.keys(repurpose.platforms),scope=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
function rows(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).filter(r=>scope(r,input));}
function raw(input){const r=rows(input).find(r=>r.id===input.id);if(!r)s.fail('Campaign tidak ditemukan pada blog ini.',404);return r;}
function write(c){s.write(STORE,[c,...s.read(STORE,[]).filter(r=>r.id!==c.id)]);return c;}
function work(c){
 const task=muse.list().find(t=>t.campaignId===c.id&&scope(t,c));
 const batch=automation.batchList().find(b=>b.campaignId===c.id&&scope(b.config,c));
 const id=c.articleId||task?.articleId||batch?.items.find(i=>i.articleId)?.articleId;
 const articles=s.listArticles();const article=id?articles.find(a=>a.id===id&&scope(a,c)):articles.find(a=>a.campaignId===c.id&&scope(a,c));
 return{task,batch,article};
}
function articleScope(c,id){const a=s.getArticle(id);if(!scope(a,c))s.fail('Artikel bukan milik blog campaign.',404);return a;}
function article(c){const a=work(c).article;if(!a)s.fail('Hubungkan artikel atau selesaikan tugas penulisan terlebih dahulu.',409);return articleScope(c,a.id);}
function linked(c){
 const {task,batch,article:a}=work(c);
 const assets=c.assetIds.map(id=>{try{return media.get({...c,id});}catch(e){if(e.status===404)return{id,unavailable:true};throw e;}});
 const variants=c.socialDraft?.url&&a?.remoteStatus==='published'&&c.socialDraft.url===a.remoteUrl?c.socialDraft:null;
 const deliveries=social.list({...c,campaignId:c.id}).map(p=>({id:p.id,route:p.route,platform:p.platform,destination:p.name,destinationId:p.destinationId,scheduledAt:p.delivery?.scheduledAt||p.scheduledAt,status:p.delivery?(p.route==='postiz'&&p.delivery.status==='scheduled'?'remote-scheduled':p.delivery.status):p.status,proposalStatus:p.status,delivery:p.delivery,resultId:p.resultId||null}));
 return{...c,socialDraft:variants,staleSocialDraft:!!c.socialDraft&&!variants,assets,article:a?{id:a.id,title:a.title,status:a.status,remoteStatus:a.remoteStatus,url:a.remoteUrl||null}:null,writing:task?{provider:'muse',id:task.id,status:task.status}:batch?{provider:batch.config.provider,id:batch.id,status:batch.status,itemStatus:batch.items[0]?.status}:c.writingRef?{provider:c.writingRef.provider,id:c.writingRef.groupId,status:'history-unavailable'}:null,deliveries};
}
function get(input){return linked(raw(input));}
function list(input){return rows(input).map(c=>{const r=linked(c);return{id:c.id,name:c.name,topic:c.topic,platforms:c.platforms,updatedAt:c.updatedAt,article:r.article,writing:r.writing,deliveryCount:r.deliveries.length};});}
function save(input){
 const all=rows(input),old=input.id?raw(input):null,name=s.text(input.name,100,'Nama campaign',true),topic=s.text(input.topic,250,'Topik',true),keyword=s.text(input.keyword??old?.keyword??'',250,'Keyword')||topic,brief=s.text(input.brief??old?.brief??'',5000,'Brief');
 const selected=input.platforms??old?.platforms??[],assetIds=input.assetIds??old?.assetIds??[];
 if(!Array.isArray(selected)||selected.length>platforms.length||new Set(selected).size!==selected.length||selected.some(p=>!platforms.includes(p)))s.fail('Platform campaign tidak valid.');
 if(!Array.isArray(assetIds)||assetIds.length>20||new Set(assetIds).size!==assetIds.length)s.fail('Pilih maksimal 20 aset unik.');
 for(const id of assetIds){if(old?.assetIds.includes(id)&&!input.assetIds)continue;media.get({...input,id});}
 if(!old&&all.length>=100)s.fail('Maksimal 100 campaign per blog.',409);
 const w=old?work(old):{},requested=input.articleId===undefined?old?.articleId:input.articleId;
 if(requested)articleScope(input,requested);
 if(old&&(w.task||w.batch||w.article||old.writingRef)&&requested!==old.articleId&&requested!==w.article?.id)s.fail('Artikel campaign sudah ditentukan oleh tugas atau artikel sebelumnya.',409);
 const previous=old&&!input.presetId?{...old.settings,brandSnapshot:old.settings.brandSnapshot??null}:{};
 const settings=editorial.resolve({...previous,...input,advanced:{...(previous.advanced||{}),...(input.advanced||{}),...((previous.advanced?.structure||input.advanced?.structure)?{structure:{...(previous.advanced?.structure||{}),...(input.advanced?.structure||{})}}:{})}});
 // The campaign brief is an explicit editorial override; the rest of the preset is snapshotted.
 if(brief||old?.brief&&input.brief!==undefined)settings.advanced={...settings.advanced,brief};
 const prepared=editorial.prepare({...settings,topic,keyword});
 const c={...old,id:old?.id||crypto.randomUUID(),accountId:input.accountId,blogId:input.blogId,name,topic,keyword,brief,settings:{language:prepared.language,tone:prepared.tone,words:prepared.words,advanced:prepared.advanced,brandSnapshot:prepared.brandSnapshot,workflowSnapshot:prepared.workflowSnapshot},platforms:selected,assetIds,articleId:requested||null,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
 return linked(write(c));
}
function remove(input){const c=raw(input);s.write(STORE,s.read(STORE,[]).filter(r=>r.id!==c.id));return{deleted:true,workPreserved:true};}
function start(input,launch=true){
 const c=raw(input),w=work(c);if(w.article||w.task||w.batch||c.writingRef)s.fail('Campaign sudah mempunyai artikel atau tugas. Periksa proses yang ada.',409);
 const provider=input.provider??'muse';
 const result=bulk.start({...c.settings,brandSnapshot:c.settings.brandSnapshot??null,accountId:c.accountId,blogId:c.blogId,provider,confirm:input.confirm,internalLinks:input.internalLinks,rows:[{topic:c.topic,keyword:c.keyword}]},launch,{campaignId:c.id});
 if(result.created)write({...c,writingRef:{groupId:result.id,provider},updatedAt:new Date().toISOString()});return result;
}
function attach(input){const c=raw(input);if(!c.assetIds.includes(input.assetId))s.fail('Pilih aset pada campaign terlebih dahulu.');const a=article(c);return media.attach({...c,id:input.assetId,articleId:a.id,placement:input.placement});}
async function publish(input,publisher=s.publishArticle){
 const c=raw(input),a=article(c);
 if(input.confirm!==true)s.fail('Konfirmasi tindakan publikasi diperlukan.');
 if(input.mode==='queue'){if(!s.listJobs().some(j=>scope(j,c)&&j.enabled))s.fail('Aktifkan jadwal posting blog terlebih dahulu.',409);return s.queueArticle(a.id,true);}
 if(!['draft','published'].includes(input.mode))s.fail('Mode publikasi tidak valid.');
 return publisher(a.id,input.mode);
}
function variantsSave(input){
 const c=raw(input),a=article(c);
 const draft=repurpose.validateVariants({...input,articleId:a.id});
 if(draft.variants.some(v=>!c.platforms.includes(v.platform)))s.fail('Pilih platform di campaign terlebih dahulu.');
 return linked(write({...c,socialDraft:draft,updatedAt:new Date().toISOString()})).socialDraft;
}
function variantsGenerate(input){
 const c=raw(input),a=article(c);if(!c.platforms.length)s.fail('Pilih platform campaign terlebih dahulu.');
 const assetId=input.assetId;if(assetId&&!c.assetIds.includes(assetId))s.fail('Aset belum dipilih pada campaign.');
 const image=assetId?media.get({...c,id:assetId}).url:undefined;
 const result=repurpose.generate({...input,articleId:a.id,...(image?{imageUrl:image}:{})});
 return variantsSave({...input,variants:result.variants.filter(v=>c.platforms.includes(v.platform))});
}
async function destinations(input,fetcher=fetch){const c=raw(input),r=await social.destinations(c,fetcher);return{...r,destinations:r.destinations.filter(d=>c.platforms.includes(d.platform))};}
async function schedule(input,fetcher=fetch,now=Date.now()){
 const c=raw(input),a=article(c),platform=input.platform;
 if(!c.platforms.includes(platform))s.fail('Platform belum dipilih di campaign.');
 const v=c.socialDraft?.url===a.remoteUrl?c.socialDraft.variants.find(v=>v.platform===platform):null;
 const caption=input.caption??v?.caption;
 if(!caption)s.fail('Buat atau isi caption untuk platform ini.');
 const imageUrl=input.route==='native'&&platform==='instagram'?input.imageUrl??v?.imageUrl:undefined;
 return social.scheduleDirect({...input,accountId:c.accountId,blogId:c.blogId,articleId:a.id,caption,imageUrl},fetcher,now,{campaignId:c.id,expectedPlatform:platform});
}
module.exports={list,get,save,remove,start,attach,publish,variantsSave,variantsGenerate,destinations,schedule,platforms};
