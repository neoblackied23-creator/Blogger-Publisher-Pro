'use strict';
const {URL}=require('node:url');
const keys=['slug','featuredImageUrl','affiliateLinks','affiliateDisclosure','scheduledAt'];
function fail(message){const e=new Error(message);e.studioError=true;e.status=400;throw e;}
function text(v,n,label){if(typeof v!=='string'||v.length>n)fail(label+' tidak valid.');return v.trim();}
function url(v){v=text(v,2048,'URL');let u;try{u=new URL(v);}catch{fail('URL tidak valid.');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)fail('URL harus HTTP(S) tanpa kredensial.');return u.href;}
function normalize(input,old={}){
 const result={};
 for(const k of keys){
  if(!Object.hasOwn(input,k)){if(Object.hasOwn(old,k))result[k]=old[k];continue;}
  const v=input[k];
  if(k==='slug'){const x=text(v,200,'Slug');if(x&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x))fail('Slug harus huruf kecil, angka dan tanda hubung.');result[k]=x;}
  else if(k==='featuredImageUrl')result[k]=v===''?'':url(v);
  else if(k==='affiliateDisclosure')result[k]=text(v,1000,'Disclosure');
  else if(k==='affiliateLinks'){if(!Array.isArray(v)||v.length>30)fail('Maksimal 30 link affiliate.');result[k]=v.map(x=>({url:url(x.url),label:text(x.label||'',150,'Label affiliate')}));}
  else {if(v===''){result[k]='';continue;}if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v)))fail('Gunakan waktu ISO 8601 dengan zona waktu.');result[k]=new Date(v).toISOString();}
 }
 return result;
}
const schema={slug:{type:'string',maxLength:200},featuredImageUrl:{type:'string',maxLength:2048},affiliateDisclosure:{type:'string',maxLength:1000},affiliateLinks:{type:'array',maxItems:30,items:{type:'object',properties:{url:{type:'string',maxLength:2048},label:{type:'string',maxLength:150}},required:['url'],additionalProperties:false}},scheduledAt:{type:'string',maxLength:40}};
module.exports={normalize,schema};
