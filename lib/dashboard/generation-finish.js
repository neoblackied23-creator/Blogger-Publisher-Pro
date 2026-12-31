'use strict';
const s=require('./studio'),seo=require('./seo'),faq=require('./article-faq');
const fields=['avoidDuplicate','faqSchema','internalLinks','featuredImage'];
function normalize(value){
 if(value===undefined)return null;
 if(!value||typeof value!=='object'||Array.isArray(value))s.fail('Opsi SEO otomatis tidak valid.');
 for(const [k,v] of Object.entries(value))if(!fields.includes(k)||typeof v!=='boolean')s.fail('Opsi SEO tidak valid: '+k);
 return Object.fromEntries(fields.map(k=>[k,value[k]===true]));
}
function duplicate(scope,title){
 if(s.hasTitle(scope,title))return true;
 return !!require('./remote-link-index').get(scope)?.posts.some(p=>s.contentKey(p.title)===s.contentKey(title));
}
function assertUnique(scope,title){
 if(duplicate(scope,title)){const e=new Error('Judul sudah ada pada blog atau indeks LIVE tersimpan.');e.studioError=true;e.status=409;e.generationDuplicate=true;throw e;}
}
function prepare(config,draft,{image=null,warning=''}={}){
 const opt=config.postProcess??null,scope={accountId:config.accountId,blogId:config.blogId};
 const title=s.text(draft.title,250,'Judul',true);let body=s.text(draft.body,100000,'Isi artikel',true);
 if(opt?.avoidDuplicate)assertUnique(scope,title);
 const initial=body;
 if(opt?.internalLinks||config.internalLinks)body=require('./internal-links').augmentDraft({...scope,keyword:config.keyword,title,body,labels:draft.labels,newsArticle:config.newsTask===true||config.newsEditorialRequired===true||!!config.newsVideoId});
 const data={...scope,title,body,description:draft.description||'',labels:draft.labels??[]};
 const warnings=warning?[warning]:[];let imageMissing=false,faqState='not-requested';
 if(opt?.featuredImage){
  if(image){data.featuredImageUrl=image.url;data.featuredImageAlt=image.alt||'';data.featuredImageCaption=image.caption||'';}
  else{imageMissing=true;if(!warning)warnings.push('Featured image belum tersedia; draft disimpan untuk diperiksa.');}
  if(image&&!image.alt)warnings.push('Alt featured image belum tersedia.');
 }
 if(opt?.faqSchema){
  const f=faq.extract(s.renderArticle(data,{hero:true}).html);
  data.faqSchemaEnabled=f.valid;faqState=f.valid?'enabled':'not-valid';
  if(!f.valid)warnings.push('FAQ Schema belum valid: '+f.issues.join(' '));
 }
 const result=seo.audit({...scope,title,body,description:data.description,keyword:config.keyword});
 data.description=result.description;
 const report=opt?{at:new Date().toISOString(),kind:'generation-snapshot',score:result.score,words:result.words,checks:result.checks,internalLinksChanged:initial!==body,faqSchema:faqState,featuredImage:opt.featuredImage?(image?'selected':'missing'):'not-requested',warnings,advisory:true}:null;
 return {data,report,warning:warnings.join(' '),holdQueue:!!warning||imageMissing};
}
module.exports={fields,normalize,duplicate,assertUnique,prepare};
