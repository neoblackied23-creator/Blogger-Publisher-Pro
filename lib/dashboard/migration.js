'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Readable}=require('node:stream'),{BASE_DIR,getAccountCredentials}=require('../multiconfig'),backup=require('../../scripts/private-backup.cjs'),s=require('./studio');
const marker=base=>path.join(base,'migration.lock');
function locked(base=BASE_DIR){return fs.existsSync(marker(base));}
function lock(base=BASE_DIR){fs.mkdirSync(base,{recursive:true,mode:0o700});if(!locked(base))fs.writeFileSync(marker(base),JSON.stringify({at:new Date().toISOString()}),{mode:0o600,flag:'wx'});}
function unlock(base=BASE_DIR){fs.rmSync(marker(base),{force:true});}
function snapshot(password,workspace=process.cwd(),base=BASE_DIR){
 const v=backup.snapshot(base,workspace,true),info=backup.validate(v),archive=backup.encrypt(v,password);
 return {archive,info,name:'blogger-migration-'+new Date().toISOString().replace(/[:.]/g,'-')+'.bpb'};
}
function verify(archive,password){return backup.validate(backup.decrypt(archive,password));}
function applyArchive(archive,password,workspace,{base=BASE_DIR,replace=false}={}){
 const value=backup.decrypt(archive,password),info=backup.validate(value);
 if(!value.files.some(f=>f.path==='private-data/dashboard-admin.json')||!value.files.some(f=>f.path==='private-data/api.key'))throw Error('Archive missing dashboard identity or API key.');
 const dest=path.resolve(workspace),home=path.resolve(base),parent=path.dirname(home);
 if(dest===home||dest.startsWith(home+path.sep)||home.startsWith(dest+path.sep)||fs.existsSync(dest))throw Error('Workspace must be a new directory outside private data.');
 if(fs.existsSync(home)&&!replace)throw Error('Destination private data exists. Explicit --replace-existing required; previous data will be retained.');
 fs.mkdirSync(parent,{recursive:true,mode:0o700});
 const tmp=fs.mkdtempSync(path.join(parent,'.bp-migration-')),stage=path.join(tmp,'stage'),previous=home+'.before-migration-'+crypto.randomUUID();
 let moved=false,installed=false,workspaceInstalled=false;
 try{
  backup.restore(value,stage);const staged=path.join(stage,'private-data');lock(staged);
  const work=path.join(stage,'workspace');if(!fs.existsSync(work))fs.mkdirSync(work,{mode:0o700});
  // Copy to a newly created destination, supporting another drive; no merge into existing folders.
  fs.mkdirSync(dest,{mode:0o700});workspaceInstalled=true;for(const entry of fs.readdirSync(work))fs.cpSync(path.join(work,entry),path.join(dest,entry),{recursive:true,errorOnExist:true,force:false});
  if(fs.existsSync(home)){fs.renameSync(home,previous);moved=true;}
  fs.renameSync(staged,home);installed=true;
  return{...info,migrationMode:true,previousData:moved?previous:null,workspace:dest};
 }catch(e){if(installed)fs.rmSync(home,{recursive:true,force:true});if(moved)fs.renameSync(previous,home);if(workspaceInstalled)fs.rmSync(dest,{recursive:true,force:true});throw e;}
 finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
async function driveUpload(accountId,encrypted,makeClient=()=>{const c=getAccountCredentials(accountId);if(!c?.tokens?.refresh_token)s.fail('Akun Google belum terotorisasi.',409);return require('googleapis').google.drive({version:'v3',auth:require('../api/helpers/auth-client').buildAuthClient(accountId,c)});}){
 const client=makeClient();const r=await client.files.create({requestBody:{name:encrypted.name,mimeType:'application/octet-stream'},media:{mimeType:'application/octet-stream',body:Readable.from([encrypted.archive])},fields:'id,name'},{retry:false,timeout:120000});
 if(!r.data?.id)s.fail('Status upload belum pasti. Periksa Drive sebelum mengulang.',502);
 return {fileId:r.data.id,name:encrypted.name,sharingChanged:false};
}
function autoConfig(){return {enabled:!!process.env.BP_AUTO_BACKUP_DIR&&(process.env.BP_AUTO_BACKUP_PASSWORD||'').length>=14,intervalHours:24,maxFiles:7};}
function status(){const metrics=s.metrics(),legacy=require('../multiconfig').loadSchedules();return {review:{legacySchedules:legacy.length,queuedArticles:metrics.queued,uncertainArticles:metrics.uncertain,studioJobs:metrics.jobs,requiresManualReview:true},migrationMode:locked(),limits:{sourceBytes:128*1024*1024,webUploadBytes:48*1024*1024},workspaceFolders:backup.WORKSPACE_DIRS,auto:autoConfig(),lastAuto:s.read('migration-auto-status',null),lastBackup:s.read('backup-receipt',null)};}
let timer=null;
function autoTick(now=Date.now()){
 if(!autoConfig().enabled||locked())return;
 const last=s.read('migration-auto-status',null);if(last?.at&&now-Date.parse(last.at)<86400000)return;
 const at=new Date(now).toISOString();let result='failed';
 try{
  const folder=fs.realpathSync(process.env.BP_AUTO_BACKUP_DIR),home=fs.realpathSync(BASE_DIR),workspace=fs.realpathSync(process.cwd());
  const within=(a,b)=>{const r=path.relative(b,a);return !r||!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r);};
  if(within(folder,home)||within(folder,workspace))throw Error('Use an external backup directory.');
  if(fs.readdirSync(folder).filter(n=>/^blogger-migration-.*\.bpb$/.test(n)).length>=7)result='limit-reached';
  else{const e=snapshot(process.env.BP_AUTO_BACKUP_PASSWORD);fs.writeFileSync(path.join(folder,e.name),e.archive,{flag:'wx',mode:0o600});result='saved-live-snapshot';}
 }catch{}s.write('migration-auto-status',{at,status:result,cutoverReady:false});
}
function startAuto(){if(timer||!autoConfig().enabled)return;timer=setInterval(()=>{try{autoTick();}catch{}},60000);timer.unref();}
function stopAuto(){if(timer)clearInterval(timer);timer=null;}
module.exports={lock,unlock,locked,snapshot,verify,applyArchive,driveUpload,status,startAuto,stopAuto,autoTick};
