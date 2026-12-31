'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{execFile,spawnSync}=require('node:child_process'),{promisify}=require('node:util'),s=require('./studio');
const {crc32}=require('node:zlib');
const exec=promisify(execFile),MAX_BYTES=5*1024*1024,MAX_PIXELS=24_000_000,MAX_SIDE=8192;
const presets=Object.freeze({fit:null,'blog-featured':[1200,630],'landscape-thumbnail':[1280,720],'square-social':[1080,1080],'portrait-social':[1080,1350]}),formats=['jpeg','png','webp'],sig=Buffer.from([137,80,78,71,13,10,26,10]);
function bad(){s.fail('Struktur gambar tidak valid atau terpotong. Gunakan PNG/JPEG/GIF/WebP.');}
function bounds(w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>MAX_SIDE||h>MAX_SIDE||w*h>MAX_PIXELS)s.fail('Dimensi gambar di luar batas (8192 sisi, 24 megapiksel).');}
function decode(base64,max=MAX_BYTES){
 if(typeof base64!=='string'||base64.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)||base64.length%4!==0)s.fail('Base64 gambar tidak valid atau terlalu besar.');
 const b=Buffer.from(base64,'base64');if(!b.length||b.length>max||b.toString('base64')!==base64)s.fail('Base64 gambar tidak valid atau terlalu besar.');return b;
}
function png(b){
 if(b.length<45||b.readUInt32BE(8)!==13||b.toString('ascii',12,16)!=='IHDR')bad();
 const width=b.readUInt32BE(16),height=b.readUInt32BE(20);bounds(width,height);
 let p=8,data=false,end=false,animated=false;while(p+12<=b.length){const len=b.readUInt32BE(p),type=b.toString('ascii',p+4,p+8);if(len>b.length-p-12||crc32(b.subarray(p+4,p+8+len))!==b.readUInt32BE(p+8+len))bad();if(type==='IDAT'&&len>0)data=true;if(type==='acTL')animated=true;p+=len+12;if(type==='IEND'){if(len!==0||p!==b.length)bad();end=true;break;}}
 if(!data||!end)bad();return {format:'png',width,height,animated};
}
function jpeg(b){
 if(b.length<16||b.at(-2)!==0xff||b.at(-1)!==0xd9)bad();
 let p=2,width,height,scan=false;
 while(p<b.length-1){if(b[p++]!==0xff)bad();while(b[p]===0xff)p++;const marker=b[p++];if(marker===0xd9)break;if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
  if(p+2>b.length)bad();const n=b.readUInt16BE(p);if(n<2||p+n>b.length)bad();
  // Only actual start-of-frame markers; excludes DHT, DAC, JPG extensions.
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){if(n<8)bad();height=b.readUInt16BE(p+3);width=b.readUInt16BE(p+5);bounds(width,height);}
  if(marker===0xda){scan=true;break;}p+=n;
 }if(!scan||!width||!height)bad();return{format:'jpeg',width,height,animated:false};
}
function gif(b){
 if(b.length<14)bad();const width=b.readUInt16LE(6),height=b.readUInt16LE(8);bounds(width,height);
 let p=13,frames=0,ended=false,pixelBudget=0;if(b[10]&128)p+=3*(2**((b[10]&7)+1));
 function blocks(){while(p<b.length){const n=b[p++];if(!n)return;if(p+n>b.length)bad();p+=n;}bad();}
 while(p<b.length){const t=b[p++];if(t===0x3b){ended=p===b.length;break;}if(t===0x21){if(p>=b.length)bad();p++;blocks();continue;}if(t!==0x2c||p+9>b.length)bad();
  const w=b.readUInt16LE(p+4),h=b.readUInt16LE(p+6),flags=b[p+8];bounds(w,h);pixelBudget+=w*h;if(pixelBudget>120_000_000)s.fail('GIF melebihi batas piksel total.');p+=9;if(flags&128)p+=3*(2**((flags&7)+1));if(p>=b.length)bad();p++;blocks();frames++;if(frames>250)s.fail('GIF melebihi batas 250 frame.');
 }if(!ended||!frames)bad();return{format:'gif',width,height,animated:frames>1};
}
function webp(b){
 if(b.length<20||b.readUInt32LE(4)!==b.length-8)bad();let p=12,width,height,animated=false,payload=false,canvas=false,pixels=0,frames=0;
 while(p+8<=b.length){const type=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4),i=p+8;if(n>b.length-i||i+n+(n%2)>b.length)bad();
  if(type==='VP8X'){if(n!==10)bad();animated=animated||!!(b[i]&2);width=1+b.readUIntLE(i+4,3);height=1+b.readUIntLE(i+7,3);bounds(width,height);canvas=true;}
  if(type==='VP8 '){if(n<10||b[i+3]!==0x9d||b[i+4]!==1||b[i+5]!==0x2a)bad();const w=b.readUInt16LE(i+6)&0x3fff,h=b.readUInt16LE(i+8)&0x3fff;bounds(w,h);if(!canvas){width=w;height=h;}payload=true;}
  if(type==='VP8L'){if(n<5||b[i]!==0x2f)bad();const bits=b.readUInt32LE(i+1),w=(bits&0x3fff)+1,h=((bits>>>14)&0x3fff)+1;bounds(w,h);if(!canvas){width=w;height=h;}payload=true;}
  if(type==='ANMF'){if(n<16)bad();const w=1+b.readUIntLE(i+6,3),h=1+b.readUIntLE(i+9,3);bounds(w,h);pixels+=w*h;if(++frames>250||pixels>120_000_000)s.fail('WebP animasi melebihi batas frame/piksel.');animated=true;payload=true;}
  p=i+n+(n%2);
 }if(p!==b.length||!payload||!width||!height)bad();return{format:'webp',width,height,animated};
}
function inspectBuffer(b){
 if(!Buffer.isBuffer(b)||!b.length||b.length>MAX_BYTES)s.fail('Ukuran gambar maksimal 5 MB.');
 let meta;try{
 if(b.subarray(0,8).equals(sig))meta=png(b);
 else if(b[0]===255&&b[1]===216&&b[2]===255)meta=jpeg(b);
 else if(/^GIF8[79]a$/.test(b.toString('ascii',0,6)))meta=gif(b);
 else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')meta=webp(b);
 else bad();
 }catch(e){if(e.studioError)throw e;bad();}
 bounds(meta.width,meta.height);
 return{...meta,bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex'),validation:'structural-not-full-decode'};
}
function inspect(input){s.target(input.accountId,input.blogId);return inspectBuffer(decode(input.base64));}
function resolveEngine(){
 const bundled=path.resolve(__dirname,'../../runtime/imagemagick',process.platform==='win32'?'magick.exe':'magick');
 const source=fs.existsSync(bundled)?'bundled':'system',command=source==='bundled'?bundled:'magick';
 const r=spawnSync(command,['-version'],{encoding:'utf8',timeout:3000,windowsHide:true,maxBuffer:32768});
 const version=String(r.stdout||'').match(/^Version: ImageMagick (7\.[^\s]+)/)?.[1]||null;
 return {command,source,version,available:r.status===0&&!!version};
}
function capabilities(){const r=resolveEngine();return {serverOptimizer:r.available,engine:'ImageMagick 7',source:r.available?r.source:'unavailable',version:r.available?r.version:null,browserOptimizer:true,formats,presets,maxBytes:MAX_BYTES,maxPixels:MAX_PIXELS,maxSide:MAX_SIDE,note:'Structural inspection works without ImageMagick. Browser optimization uses Canvas. Server/MCP optimization prefers the app-bundled ImageMagick 7, then system PATH. No URL fetching.'};}
function options(input){const format=input.format??'webp',maxEdge=input.maxEdge??1600,quality=input.quality??82,preset=input.preset??'fit';if(!Object.hasOwn(presets,preset))s.fail('Preset gambar tidak valid.');if(!formats.includes(format)||!Number.isInteger(maxEdge)||maxEdge<320||maxEdge>4096||!Number.isInteger(quality)||quality<40||quality>100)s.fail('Format JPEG/PNG/WebP, sisi 320–4096, kualitas 40–100.');return {format,maxEdge,quality,preset};}
let running=0;
async function optimize(input){
 s.target(input.accountId,input.blogId);const bytes=decode(input.base64),original=inspectBuffer(bytes),opt=options(input);
 if(original.animated)s.fail('Animasi tidak dikompres atau diratakan. Upload asli untuk mempertahankan animasi.');
 const engine=resolveEngine();if(!engine.available)s.fail('ImageMagick 7 tidak tersedia. Gunakan patch Universal, instalasi Standalone, optimasi browser atau upload asli.',503);
 if(running>=2)s.fail('Optimizer sedang sibuk.',429);running++;let dir;
 try{
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'bp-opt-'));const source=path.join(dir,'input.'+original.format),dest=path.join(dir,'output.'+opt.format);fs.writeFileSync(source,bytes,{mode:0o600});
  const args=['-limit','memory','128MiB','-limit','map','256MiB','-limit','disk','256MiB','-limit','thread','2','-limit','time','20','-limit','width','8192','-limit','height','8192','-define','registry:temporary-path='+dir,original.format+':'+source,'-auto-orient'];
  const dimensions=presets[opt.preset];if(dimensions){const geometry=dimensions.join('x');args.push('-resize',geometry+'^','-gravity','center','-extent',geometry);}else args.push('-resize',opt.maxEdge+'x'+opt.maxEdge+'>');args.push('-strip');
  if(opt.format==='jpeg')args.push('-background','white','-alpha','remove','-alpha','off');
  if(opt.format!=='png')args.push('-quality',String(opt.quality));args.push(opt.format+':'+dest);
  try{await exec(engine.command,args,{timeout:30000,windowsHide:true,maxBuffer:65536});}catch{s.fail('Decoder/optimizer gagal atau melebihi batas sumber daya.',422);}
  const stat=fs.statSync(dest);if(stat.size>MAX_BYTES)s.fail('Gambar hasil melebihi 5 MB; pilih ukuran atau kualitas lebih rendah.');
  const output=fs.readFileSync(dest),result=inspectBuffer(output);if(result.format!==opt.format||result.animated||(dimensions?result.width!==dimensions[0]||result.height!==dimensions[1]:Math.max(result.width,result.height)>opt.maxEdge))s.fail('Output optimizer tidak sesuai.',502);
  return {base64:output.toString('base64'),original,result,savedBytes:original.bytes-result.bytes,engine:'imagemagick',preset:opt.preset};
 }finally{running--;if(dir)fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports={decode,inspect,inspectBuffer,capabilities,resolveEngine,optimize,options,formats,presets,MAX_BYTES};
