'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), net=require('node:net'), {execFileSync}=require('node:child_process'), readline=require('node:readline/promises');
const ROOT=__dirname, PAYLOAD=path.join(ROOT,'payload'), VERSION='1.6.0-rc.100';
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function detectCommand(line){
 const m=String(line||'').match(/^\s*(?:"[^"]+"|\S+)\s+(?:"([^"]+?[\\/]bin[\\/]serve\.js)"|(.+?[\\/]bin[\\/]serve\.js))(?:\s|$)/i);
 return m?path.win32.dirname(path.win32.dirname(m[1]||m[2])):null;
}
function detectWindows(){
 if(process.platform!=='win32')return null;
 try{
 const command='$c=Get-NetTCPConnection -LocalPort 1826 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if($c){$p=Get-CimInstance Win32_Process -Filter ("ProcessId = "+$c.OwningProcess); [Console]::Write($p.CommandLine)}';
 return detectCommand(execFileSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',timeout:10000,windowsHide:true}));
 }catch{return null;}
}
function listener(){
 return new Promise(resolve=>{const s=net.createConnection({host:'127.0.0.1',port:1826});let done=false;const end=v=>{if(done)return;done=true;s.destroy();resolve(v);};s.on('connect',()=>end(true));s.on('error',e=>end(e.code!=='ECONNREFUSED'));s.setTimeout(2000,()=>end(true));});
}
function validTarget(target){
 const pkg=JSON.parse(fs.readFileSync(path.join(target,'package.json'),'utf8'));
 if(pkg.name!=='blogger-publisher'||!/^1\.(3|4|5)\.\d+(?:-[\w.]+)?$|^1\.6\.0-rc\.(?:[1-9]|1[0-9]|2[0-9]|3[0-9]|4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-9]|9[0-9]|100)$/.test(pkg.version)||!fs.existsSync(path.join(target,'bin','serve.js')))throw Error('Folder bukan instalasi Blogger Publisher yang didukung.');
 return pkg;
}
// lstat must also reject dangling links; existsSync follows the target and misses them.
function checkedStat(p){
 try{const st=fs.lstatSync(p);if(st.isSymbolicLink())throw Error('Symlink/junction tidak didukung: '+p);return st;}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
const portablePath=rel=>/^runtime\/imagemagick\/(?:[a-zA-Z0-9_ .()-]+\/)*[a-zA-Z0-9_ .()-]+$/.test(rel)&&!rel.split('/').some(x=>x.startsWith('.')||/[. ]$/.test(x));
function safeFile(root,rel){
 if((!portablePath(rel)&&!/^[a-zA-Z0-9_.\/-]+$/.test(rel))||rel.split('/').some(x=>!x||x==='.'||x==='..')||path.isAbsolute(rel))throw Error('Path manifest tidak valid: '+rel);
 const parts=rel.split('/');let p=root;
 checkedStat(root);
 for(const item of parts){
  // Windows treats device names and trailing dots/spaces specially even with extensions.
  if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(item)||/[. ]$/.test(item))throw Error('Nama path Windows tidak valid: '+rel);
  p=path.join(p,item);checkedStat(p);
 }
 return p;
}
const top=new Set(['package.json','package-lock.json','README.md','CHANGELOG.md','SECURITY.md','LICENSE','Start-Dashboard.cmd','Install-and-Start.cmd','Enable-AutoStart.cmd','Disable-AutoStart.cmd','Update-From-GitHub.cmd','Check-Update.cmd','Reset-Admin.cmd','Recover-Blogger-Lock.cmd']);
const allowed=rel=>portablePath(rel)||top.has(rel)||/^(?:lib|bin|scripts|docs|tests)\/[a-zA-Z0-9_./-]+\.(?:js|cjs|json|md|txt|cmd|html|css|ps1|iss)$/i.test(rel)&&!rel.split('/').some(p=>p.startsWith('.')||/^(?:node_modules|credentials\.json|token\.json|api\.key|secrets?\.json|accounts|articles|drafts|backups)$/i.test(p));
function verifySource(root){
 const pkg=JSON.parse(fs.readFileSync(safeFile(root,'package.json'),'utf8')),lock=JSON.parse(fs.readFileSync(safeFile(root,'package-lock.json'),'utf8')),html=fs.readFileSync(safeFile(root,'lib/dashboard/public/index.html'),'utf8');
 if(lock.version!==VERSION||lock.packages?.['']?.version!==VERSION)throw Error('Versi dependency lock tidak cocok.');
 if(pkg.version!==VERSION||!html.includes('Muse AI (MCP Connector)')||!html.includes('id="news-pipeline-check"'))throw Error('Versi atau dashboard tidak cocok.');
 for(const view of ['muse','wordpress','yield-studio','novel-studio','book-studio','series','book-publishing','market-research','news-discovery'])if(!html.includes('data-view="'+view+'"'))throw Error('Menu tidak lengkap: '+view);
 const assets=[...new Set([...html.matchAll(/(?:src|href)="\/dashboard\/assets\/([a-z0-9.-]+)"/g)].map(m=>m[1]))];
 if(!assets.includes('app.js')||!assets.includes('style.css')||!assets.includes('mcp-access.js'))throw Error('Aset dashboard tidak lengkap.');
 for(const file of assets)if(!fs.statSync(safeFile(root,'lib/dashboard/public/'+file)).isFile())throw Error('Aset tidak ditemukan: '+file);
 return assets;
}
const core=['package.json','package-lock.json','bin/serve.js','lib/api/server.js','lib/mcp/pro-server.js','lib/mcp/access.js','lib/dashboard/studio.js','lib/dashboard/studio-routes.js','lib/dashboard/muse.js','lib/dashboard/news-editorial.js','lib/dashboard/news-media.js','lib/dashboard/news-media-monitor.js','lib/dashboard/news-media-schedule.js','lib/dashboard/news-pipeline.js','lib/dashboard/public/index.html','lib/dashboard/public/muse.js','lib/dashboard/public/monitoring.js'];
function payloadFiles(root,rel=''){
 const rows=[];
 for(const e of fs.readdirSync(rel?safeFile(root,rel):root,{withFileTypes:true})){
  const key=rel?rel+'/'+e.name:e.name;
  safeFile(root,key);
  if(e.isDirectory())rows.push(...payloadFiles(root,key));else if(e.isFile())rows.push(key);else throw Error('Tipe file payload tidak didukung: '+key);
 }
 return rows;
}
function manifest(){
 const list=JSON.parse(fs.readFileSync(path.join(ROOT,'manifest.json'),'utf8'));
 if(!list||Array.isArray(list)||typeof list!=='object')throw Error('Manifest tidak valid.');
 const folded=new Set();
 for(const rel of Object.keys(list)){
  const key=rel.toLowerCase();
  if(folded.has(key))throw Error('Path manifest bentrok pada Windows: '+rel);
  folded.add(key);
 }
 for(const rel of core)if(!Object.hasOwn(list,rel))throw Error('Payload inti tidak lengkap: '+rel);
 for(const rel of payloadFiles(PAYLOAD))if(!Object.hasOwn(list,rel))throw Error('File payload tidak tercakup manifest: '+rel);
 if(Object.keys(list).some(portablePath)&&(!list['runtime/imagemagick/magick.exe']||!list['runtime/imagemagick/bp-bundle.json']))throw Error('Bundle ImageMagick tidak lengkap.');
 for(const [rel,digest] of Object.entries(list)){
 if(!allowed(rel)||!/^([a-f0-9]{64})$/.test(digest))throw Error("File manifest tidak diizinkan: "+rel);
 if(hash(safeFile(PAYLOAD,rel))!==digest)throw Error('File patch rusak: '+rel);
 }
 if(!list['package.json']||!list['package-lock.json']||!list['lib/dashboard/public/index.html']||!list['lib/dashboard/public/muse.js']||!list['lib/dashboard/public/monitoring.js'])throw Error('Payload Muse tidak lengkap.');
 for(const asset of verifySource(PAYLOAD))if(!list['lib/dashboard/public/'+asset])throw Error('Aset tidak tercakup manifest: '+asset);
 return list;
}
function apply(target){
 checkedStat(target);
 const old=validTarget(target), list=manifest();
 const lockDeps=f=>{try{const p=JSON.parse(fs.readFileSync(f,'utf8')).packages;delete p[''];return JSON.stringify(p);}catch{return null;}};
 const oldLock=lockDeps(path.join(target,'package-lock.json'));
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const backup=fs.mkdtempSync(path.join(path.dirname(target),path.basename(target)+'-backup-'+stamp+'-'));
 const originals=[],created=[],changed=[];
 try{
 for(const rel of Object.keys(list)){
  const dst=safeFile(target,rel);
  if(fs.existsSync(dst)){
   if(!fs.statSync(dst).isFile())throw Error('Target bukan file: '+dst);
   const b=safeFile(backup,rel);fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(dst,b);originals.push(rel);
  }else created.push(rel);
 }
 fs.writeFileSync(path.join(backup,'patch-backup.json'),JSON.stringify({originals,created,version:old.version},null,2));
 for(const rel of Object.keys(list)){
  const dst=safeFile(target,rel);fs.mkdirSync(path.dirname(dst),{recursive:true});changed.push(rel);fs.copyFileSync(safeFile(PAYLOAD,rel),dst);
 }
 for(const [rel,digest] of Object.entries(list))if(hash(safeFile(target,rel))!==digest)throw Error('Verifikasi gagal: '+rel);
 const pkg=validTarget(target);verifySource(target);
 return {backup,count:Object.keys(list).length,needDeps:oldLock!==lockDeps(path.join(target,'package-lock.json'))||JSON.stringify(old.dependencies)!==JSON.stringify(pkg.dependencies)||!fs.existsSync(path.join(target,'node_modules','express','package.json'))};
 }catch(e){
 for(const rel of changed.reverse()){const dst=safeFile(target,rel);if(originals.includes(rel))fs.copyFileSync(safeFile(backup,rel),dst);else if(fs.existsSync(dst))fs.unlinkSync(dst);}
 throw Error(e.message+' | Backup: '+backup);
 }
}
function installFresh(target){
 const list=manifest();target=path.resolve(target);
 if(checkedStat(target)){if(!fs.statSync(target).isDirectory()||fs.readdirSync(target).length)throw Error('Instalasi baru membutuhkan folder kosong. Gunakan Apply-Patch untuk upgrade.');}
 else fs.mkdirSync(target,{recursive:true});
 const copied=[];
 try{for(const [rel,digest] of Object.entries(list)){const dst=safeFile(target,rel);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(safeFile(PAYLOAD,rel),dst,fs.constants.COPYFILE_EXCL);copied.push(dst);if(hash(dst)!==digest)throw Error('Verifikasi gagal: '+rel);}
 validTarget(target);verifySource(target);return {count:copied.length,needDeps:true};
 }catch(e){for(const f of copied.reverse())fs.rmSync(f,{force:true});throw e;}
}
async function main(){
 manifest();
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 try{
 const fresh=process.argv.includes('--fresh');
 if(fresh){console.log('Instalasi source baru RC100 ke folder pilihan Anda. Tidak mengubah data home.');const input=(await rl.question('Folder instalasi baru (path lengkap): ')).trim().replace(/^"(.*)"$/,'$1');if(!input)throw Error('Folder belum dipilih.');if(await listener())throw Error('Server aktif pada port 1826. Hentikan dulu sebelum memasang instalasi baru.');if((await rl.question('Buat instalasi baru? (Y/N): ')).trim().toLowerCase()!=='y')return;const r=installFresh(input);console.log('BERHASIL: '+r.count+' file. Jalankan Install-and-Start.cmd di folder baru.');return;}
 const detected=detectWindows();
 console.log('Blogger Publisher Pro - Patch Kumulatif RC1-RC100');
 if(detected)console.log('Server aktif terdeteksi: '+detected);
 const input=await rl.question('Folder instalasi'+(detected?' (Enter = lokasi terdeteksi)':' (isi path lengkap)')+': ');
 const selected=input.trim().replace(/^"(.*)"$/,'$1')||detected;
 if(!selected)throw Error('Folder belum dipilih.');
 const target=fs.realpathSync(path.resolve(selected));validTarget(target);
 if(await listener()){
  console.log('Server masih aktif. Hentikan server lama dengan Ctrl+C di jendela server (bukan cloudflared).');
  await rl.question('Setelah server berhenti, tekan Enter di sini: ');
  if(await listener())throw Error('Port 1826 masih dipakai. Tidak ada file diubah.');
 }
 console.log('Target: '+target+'\nKonfigurasi, akun, API key dan artikel tidak akan ditimpa.');
 if((await rl.question('Terapkan patch dan buat backup? (Y/N): ')).trim().toLowerCase()!=='y'){console.log('Dibatalkan.');return;}
 if(await listener())throw Error('Port 1826 aktif kembali. Tidak ada file diubah.');
 const r=apply(target);
 console.log('BERHASIL: '+r.count+' file diverifikasi, versi '+VERSION+' dan menu Muse tersedia.');
 console.log('Backup: '+r.backup);
 console.log(r.needDeps?'Dependensi perlu disiapkan: jalankan Install-and-Start.cmd di folder target.':'Jalankan Start-Dashboard.cmd di folder target, lalu Ctrl+F5.');
 console.log('Target: '+target);
 console.log('Jika workspace data berbeda dari folder aplikasi, gunakan argumen path workspace lama saat start. Jangan pindahkan .env.');
 }finally{rl.close();}
}
if(require.main===module)main().catch(e=>{console.error('GAGAL: '+e.message);process.exitCode=1;});
module.exports={apply,manifest,detectCommand,validTarget,installFresh,verifySource};
