'use strict';
const https=require('node:https'),dns=require('node:dns').promises,net=require('node:net'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const m=require('./news-media'),s=require('./studio');
const MAX=20*1024*1024;let running=0;
const blocked=new net.BlockList();for(const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]])blocked.addSubnet(ip,bits);
const publicIP=ip=>net.isIP(ip)===4&&!blocked.check(ip,'ipv4');
async function download(url,{lookup=dns.lookup,request=https.request}={}){
 const u=new URL(m.url(url));if(m.kind(u.href)!=='mp4'||/(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|youtube-nocookie\.com)$/i.test(u.hostname))s.fail('Hanya file MP4 berizin langsung, bukan download YouTube atau stream.');
 let timer;let addresses;
 try{addresses=await Promise.race([lookup(u.hostname,{all:true,family:4}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DNS timeout')),5000);})]);}finally{clearTimeout(timer);}
 if(!addresses.length||addresses.some(x=>!publicIP(x.address)))s.fail('Alamat sumber tidak publik.',403);
 const address=addresses[0].address;
 return new Promise((resolve,reject)=>{
  const req=request(u,{method:'GET',headers:{Accept:'video/mp4','Accept-Encoding':'identity'},agent:false,family:4,autoSelectFamily:false,lookup:(_h,opt,cb)=>opt.all?cb(null,[{address,family:4}]):cb(null,address,4)},res=>{
   const type=String(res.headers['content-type']||'').split(';')[0].trim().toLowerCase(),length=Number(res.headers['content-length']||0);
   if(res.statusCode!==200||type!=='video/mp4'||length>MAX||res.headers['content-encoding']&&!/^identity$/i.test(res.headers['content-encoding'])){req.destroy(Error('Invalid MP4 response'));return;}
   let size=0;const chunks=[];res.on('data',b=>{size+=b.length;if(size>MAX){req.destroy(Error('MP4 size limit'));return;}chunks.push(b);});res.on('aborted',()=>reject(Error('Incomplete response')));res.on('error',reject);res.on('end',()=>{if(!res.complete||length&&size!==length)return reject(Error('Incomplete response'));resolve(Buffer.concat(chunks));});
  });const timer=setTimeout(()=>req.destroy(Error('Transfer timeout')),30000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
 });
}
function inspect(buf){if(!Buffer.isBuffer(buf)||buf.length<16||buf.length>MAX||buf.toString('ascii',4,8)!=='ftyp'||buf.readUInt32BE(0)<16||buf.readUInt32BE(0)>buf.length)s.fail('File bukan MP4 yang didukung atau melebihi 20 MiB.');return crypto.createHash('sha256').update(buf).digest('hex');}
function config(){const c=require('../config').loadConfig();if(!c.cloudinaryCloudName||!c.cloudinaryApiKey||!c.cloudinaryApiSecret)s.fail('Konfigurasi Cloudinary diperlukan.',409);return c;}
async function upload(buf,publicId,c){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bp-video-')),file=path.join(dir,'source.mp4');
 try{fs.writeFileSync(file,buf,{mode:0o600});return await require('cloudinary').v2.uploader.upload(file,{cloud_name:c.cloudinaryCloudName,api_key:c.cloudinaryApiKey,api_secret:c.cloudinaryApiSecret,resource_type:'video',public_id:publicId,overwrite:false,timeout:60000,secure:true});}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
}
async function transfer(a,{fetcher=download,uploader=upload,credentials=config}={}){
 s.target(a.accountId,a.blogId);const source=m.url(a.url),at=m.attribution(a),basis=m.rights(a);
 if(a.confirm!==true)s.fail('Konfirmasi transfer dan biaya CDN diperlukan.');
 if(m.kind(source)!=='mp4'||/(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|youtube-nocookie\.com)$/i.test(new URL(source).hostname))s.fail('Hanya file MP4 berizin langsung, bukan download YouTube atau stream.');
 const c=credentials();if(running>=2)s.fail('Antrean transfer penuh. Coba kemudian.',409);
 running++;try{
  let buf;try{buf=await fetcher(source);}catch(e){if(e.studioError)throw e;s.fail('Download MP4 gagal, redirect diblokir atau batas ukuran/waktu terlampaui.',502);}
  const sha256=inspect(buf),scope=crypto.createHash('sha256').update(JSON.stringify([a.accountId,a.blogId])).digest('hex').slice(0,16),publicId='blogger-publisher/news-video/'+scope+'/'+sha256;
  let result;try{result=await uploader(buf,publicId,c);}catch{s.fail('Upload Cloudinary gagal atau hasil belum pasti; periksa CDN sebelum mengulang.',502);}
  const u=m.url(result?.secure_url);if(new URL(u).hostname!=='res.cloudinary.com'||m.kind(u)!=='mp4')s.fail('Cloudinary tidak mengembalikan URL MP4 yang didukung.',502);
  const poster=new URL(u);const posterCandidate=poster.pathname.includes('/video/upload/')&&!poster.search?(poster.pathname=poster.pathname.replace(/\.mp4$/i,'.jpg'),poster.href):null;
  return {...at,posterCandidate,permissionBasis:basis,rightToUse:true,originalUrl:source,url:u,mode:'mp4',sha256,bytes:buf.length,cdn:'cloudinary',publicId,remotePublished:false,note:'CDN upload accepted; playback and poster not verified. Poster candidate requires frame-use permission and may incur CDN transformation costs. Apply to draft using preview_news_media, then apply_news_media.'};
 }finally{running--;}
}
module.exports={download,inspect,transfer,publicIP,MAX};
