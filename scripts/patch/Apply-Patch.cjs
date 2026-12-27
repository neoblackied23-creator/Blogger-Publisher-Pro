'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), net=require('node:net'), {execFileSync}=require('node:child_process'), readline=require('node:readline/promises');
const ROOT=__dirname, PAYLOAD=path.join(ROOT,'payload'), VERSION='1.6.0-rc.46';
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
 if(pkg.name!=='blogger-publisher'||!/^1\.(3|4|5)\.\d+(?:-[\w.]+)?$|^1\.6\.0-rc\.(?:[1-9]|1[0-9]|2[0-9]|3[0-9]|4[0-6])$/.test(pkg.version)||!fs.existsSync(path.join(target,'bin','serve.js')))throw Error('Folder bukan instalasi Blogger Publisher yang didukung.');
 return pkg;
}
function safeFile(root,rel){
 if(!/^[a-zA-Z0-9_.\/-]+$/.test(rel)||rel.split('/').some(x=>!x||x==='.'||x==='..')||path.isAbsolute(rel))throw Error('Path manifest tidak valid: '+rel);
 const parts=rel.split('/');let p=root;
 for(const item of parts){p=path.join(p,item);if(fs.existsSync(p)&&fs.lstatSync(p).isSymbolicLink())throw Error('Symlink/junction tidak didukung: '+p);}
 return p;
}
const allowed=rel=>/^(?:lib|bin|scripts|docs|tests)\/[a-zA-Z0-9_./-]+$/.test(rel)&&!rel.split("/").some(p=>p.startsWith(".")||/^(?:node_modules|credentials\.json|token\.json)$/i.test(p))||/^(?:package(?:-lock)?\.json|README\.md|CHANGELOG\.md|SECURITY\.md|LICENSE|[A-Za-z-]+\.cmd)$/.test(rel);
function manifest(){
 const list=JSON.parse(fs.readFileSync(path.join(ROOT,'manifest.json'),'utf8'));
 for(const [rel,digest] of Object.entries(list)){
 if(!allowed(rel)||!/^([a-f0-9]{64})$/.test(digest))throw Error("File manifest tidak diizinkan: "+rel);
 if(hash(safeFile(PAYLOAD,rel))!==digest)throw Error('File patch rusak: '+rel);
 }
 if(!list['package.json']||!list['package-lock.json']||!list['lib/dashboard/public/index.html']||!list['lib/dashboard/public/muse.js']||!list['lib/dashboard/public/monitoring.js'])throw Error('Payload Muse tidak lengkap.');
 return list;
}
function apply(target){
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
 const pkg=validTarget(target),html=fs.readFileSync(path.join(target,'lib/dashboard/public/index.html'),'utf8');
 if(pkg.version!==VERSION||!html.includes('Muse AI (MCP Connector)')||!html.includes('data-view="muse"'))throw Error('Verifikasi dashboard Muse gagal.');
 return {backup,count:Object.keys(list).length,needDeps:oldLock!==lockDeps(path.join(target,'package-lock.json'))||JSON.stringify(old.dependencies)!==JSON.stringify(pkg.dependencies)||!fs.existsSync(path.join(target,'node_modules','express','package.json'))};
 }catch(e){
 for(const rel of changed.reverse()){const dst=safeFile(target,rel);if(originals.includes(rel))fs.copyFileSync(safeFile(backup,rel),dst);else if(fs.existsSync(dst))fs.unlinkSync(dst);}
 throw Error(e.message+' | Backup: '+backup);
 }
}
async function main(){
 manifest();
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 try{
 const detected=detectWindows();
 console.log('Blogger Publisher Pro - Patch Kumulatif RC1-RC46');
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
module.exports={apply,manifest,detectCommand,validTarget};
