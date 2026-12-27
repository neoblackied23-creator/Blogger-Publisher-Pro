'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loadConfig,saveConfig}=require('../config'),{uploadImage}=require('../uploader'),{buildAuthClient}=require('../api/helpers/auth-client');
const {read,write,fail,text,target}=require('./studio');
const providers={openai:{endpoint:'https://api.openai.com/v1/chat/completions'},gemini:{endpoint:'https://generativelanguage.googleapis.com/v1beta/models/'},anthropic:{endpoint:'https://api.anthropic.com/v1/messages'},custom:{}};
function aiSettings(){const all=read('ai',{});return Object.fromEntries(Object.entries(all).map(([k,v])=>[k,{model:v.model,endpoint:k==='custom'?v.endpoint:undefined,hasKey:!!v.key}]));}
function saveAi(input){const p=input.provider;if(!Object.hasOwn(providers,p))fail('Provider tidak valid.');const all=read('ai',{}),old=all[p]||{};const model=text(input.model,150,'Model',true);let endpoint;if(p==='custom'){try{const u=new URL(input.endpoint);if(u.username||u.password||u.hash||u.search||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error();endpoint=u.href;}catch{fail('Endpoint custom harus HTTPS atau HTTP localhost, tanpa query/kredensial.');}}
const key=input.key?text(input.key,4000,'API key',true):old.key;all[p]={model,endpoint,key};write('ai',all);return aiSettings();}
async function requestText(p,prompt,request=fetch){if(!Object.hasOwn(providers,p))fail('Provider tidak valid.');const c=read('ai',{})[p];if(!c?.model||p!=='custom'&&!c.key)fail('Konfigurasikan AI provider terlebih dahulu.');
let url=providers[p].endpoint,headers={'Content-Type':'application/json'},body;
if(p==='gemini'){url+=encodeURIComponent(c.model)+':generateContent';headers['x-goog-api-key']=c.key;body={contents:[{parts:[{text:prompt}]}]};}
else if(p==='anthropic'){headers['x-api-key']=c.key;headers['anthropic-version']='2023-06-01';body={model:c.model,max_tokens:4096,messages:[{role:'user',content:prompt}]};}
else{if(p==='custom')url=c.endpoint;if(c.key)headers.Authorization='Bearer '+c.key;body={model:c.model,messages:[{role:'user',content:prompt}]};}
let r;try{r=await request(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(90000)});}catch{fail('Tidak dapat terhubung ke AI provider.',502);}if(!r.ok)fail('AI provider mengembalikan HTTP '+r.status+'. Periksa konfigurasi, model dan kuota.',502);const j=await r.json();const content=p==='gemini'?j.candidates?.[0]?.content?.parts?.map(x=>x.text||'').join(''):p==='anthropic'?j.content?.map(x=>x.text||'').join(''):j.choices?.[0]?.message?.content;if(typeof content!=='string'||!content.trim())fail('AI tidak mengembalikan teks.',502);return content;}
async function generate(input,request=fetch){const brief=require('./editorial').prepare(input);const content=await requestText(input.provider,brief.prompt,request);return{title:brief.title,body:content.slice(0,100000),labels:brief.brandSnapshot?.labels||[]};}
const cdnFields={drive:[],imgbb:['imgbbApiKey'],cloudinary:['cloudinaryCloudName','cloudinaryApiKey','cloudinaryApiSecret'],github:['githubRepo','githubToken']};
function cdnSettings(){const c=loadConfig();return{provider:c.imageProvider,configured:Object.fromEntries(Object.entries(cdnFields).map(([k,fields])=>[k,fields.every(f=>!!c[f])])),envOverride:!!process.env.IMAGE_PROVIDER};}
function saveCdn(input){if(!Object.hasOwn(cdnFields,input.provider))fail('CDN tidak valid.');const next={imageProvider:input.provider};for(const f of cdnFields[input.provider])if(input[f])next[f]=text(input[f],4000,f,true);saveConfig(next);return cdnSettings();}
function imageType(buf){if(buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return'png';if(buf[0]===255&&buf[1]===216&&buf[2]===255)return'jpg';if(/^GIF8[79]a$/.test(buf.subarray(0,6).toString()))return'gif';if(buf.subarray(0,4).toString()==='RIFF'&&buf.subarray(8,12).toString()==='WEBP')return'webp';return null;}
async function upload(input){const creds=target(input.accountId,input.blogId);if(typeof input.base64!=='string'||input.base64.length>7*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64))fail('Gambar tidak valid atau terlalu besar (maks 5 MB).');const buf=Buffer.from(input.base64,'base64');const ext=imageType(buf);if(!ext||buf.length>5*1024*1024)fail('Format harus PNG/JPEG/GIF/WebP, maks 5 MB.');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bp-image-')),file=path.join(dir,require('node:crypto').randomUUID()+'.'+ext);try{fs.writeFileSync(file,buf);const url=await uploadImage(buildAuthClient(input.accountId,creds),file);const u=new URL(url);if(!['http:','https:'].includes(u.protocol))fail('CDN tidak mengembalikan URL valid.',502);return{url:u.href};}finally{fs.rmSync(dir,{recursive:true,force:true});}}
async function generateImage(input,request=fetch,uploader=upload){
 target(input.accountId,input.blogId);
 const key=read('ai',{}).openai?.key;if(!key)fail('Konfigurasi OpenAI API Key diperlukan untuk gambar.');
 const prompt=text(input.prompt,2000,'Prompt gambar',true),model=text(input.imageModel||'gpt-image-1',100,'Model gambar',true);
 const size=input.size??'1536x1024';if(!['1024x1024','1536x1024','1024x1536'].includes(size))fail('Ukuran gambar tidak valid.');
 if(!/^gpt-image-[a-zA-Z0-9.-]+$/.test(model))fail('Gunakan model GPT Image yang tersedia pada akun API Anda.');
 let response;try{response=await request('https://api.openai.com/v1/images/generations',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({model,prompt,n:1,size,quality:'medium',output_format:'jpeg'}),redirect:'error',signal:AbortSignal.timeout(180000)});}catch{fail('Gagal menghubungi Image API.',502);}
 if(!response.ok)fail('Image API mengembalikan HTTP '+response.status+'.',502);
 const data=await response.json(),base64=data.data?.[0]?.b64_json;
 if(typeof base64!=='string')fail('Image API tidak mengembalikan gambar base64.',502);
 return uploader({accountId:input.accountId,blogId:input.blogId,base64});
}
module.exports={requestText,aiSettings,saveAi,generate,cdnSettings,saveCdn,upload,generateImage};
