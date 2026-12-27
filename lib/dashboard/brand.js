'use strict';
const s=require('./studio');
const STORE='blog-profiles',sizes=['1024x1024','1536x1024','1024x1536'],styles=['photorealistic','illustration','digital-art','watercolor','oil-painting','sketch','3d-render','anime','minimalist','infographic','custom'];
const fields={name:100,niche:200,persona:300,brandVoice:3000,audience:300,country:80,pointOfView:80,readability:80,articleType:80,instructions:2000,language:50,tone:80,imageNotes:600};
const scope=(a,b)=>a.accountId===b.accountId&&a.blogId===b.blogId;
function normalized(input){
 const profile={accountId:input.accountId,blogId:input.blogId};
 for(const [key,max] of Object.entries(fields))profile[key]=s.text(input[key]??(key==='language'?require('./content-language').defaultName():key==='tone'?'informatif':''),max,key,key==='name'||key==='language'||key==='tone');
 const words=input.words??800;if(!Number.isInteger(words)||words<300||words>2000)s.fail('Jumlah kata 300–2000.');
 const labels=input.labels??[];if(!Array.isArray(labels)||labels.length>20)s.fail('Maksimal 20 label Blogger.');
 profile.labels=[...new Set(labels.map(x=>s.text(x,100,'Label',true)))];profile.words=words;
 profile.imageSize=input.imageSize??'1536x1024';profile.imageStyle=input.imageStyle??'custom';
 if(!sizes.includes(profile.imageSize)||!styles.includes(profile.imageStyle))s.fail('Preferensi gambar tidak valid.');
 return profile;
}
function get(input){s.target(input.accountId,input.blogId);return s.read(STORE,[]).find(p=>scope(p,input))||null;}
function save(input){get(input);const p={...normalized(input),updatedAt:new Date().toISOString()};s.write(STORE,[...s.read(STORE,[]).filter(x=>!scope(x,p)),p]);return p;}
function remove(input){get(input);s.write(STORE,s.read(STORE,[]).filter(x=>!scope(x,input)));return{deleted:true};}
// Snapshot data is only editorial context, never authorization, credentials or a destination override.
function snapshot(input){
 if(!Object.hasOwn(input,'brandSnapshot'))return input.accountId!==undefined&&input.blogId!==undefined?get(input):null;
 if(input.brandSnapshot===null)return null;
 if(!input.brandSnapshot||typeof input.brandSnapshot!=='object'||!scope(input,input.brandSnapshot))s.fail('Snapshot brand tidak cocok dengan blog.');
 return normalized(input.brandSnapshot);
}
function advanced(p){if(!p)return{};return Object.fromEntries(['brandVoice','audience','country','pointOfView','readability','articleType','instructions'].filter(k=>p[k]).map(k=>[k,p[k]]));}
function labels(p,extra=[]){return [...new Set([...(p?.labels||[]),...extra])].slice(0,20);}
module.exports={get,save,remove,snapshot,advanced,labels,sizes,styles,fields};
