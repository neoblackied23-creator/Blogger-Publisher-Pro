'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
// An exclusive, fail-closed local filesystem lock. Never steal based on age/PID reuse.
function acquire(file){
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 const token=crypto.randomUUID(),record=JSON.stringify({pid:process.pid,token,createdAt:new Date().toISOString()});
 let fd;
 try{fd=fs.openSync(file,'wx',0o600);}
 catch(e){if(e.code==='EEXIST'){const err=new Error('Publication/workspace lock already exists. Stop the owning process and verify recovery before clearing a stale lock.');err.code='BP_LOCKED';err.status=409;throw err;}throw e;}
 try{fs.writeFileSync(fd,record);fs.fsyncSync(fd);}catch(e){fs.closeSync(fd);fs.unlinkSync(file);throw e;}fs.closeSync(fd);
 let released=false;
 const release=()=>{if(released)return;released=true;try{if(fs.readFileSync(file,'utf8')===record)fs.unlinkSync(file);}catch(e){if(e.code!=='ENOENT')console.error('Unable to release publication lock; manual review required.');}};
 return release;
}
// Windows does not support opening/fsyncing a directory with Node. On POSIX
// flush the rename metadata when supported; after rename cannot truthfully roll back
// a committed provider record, so a directory flush error is advisory.
function syncDirectory(dir){if(process.platform==='win32')return;let fd;try{fd=fs.openSync(dir,'r');fs.fsyncSync(fd);}catch{console.warn('Directory metadata flush unavailable.');}finally{if(fd!==undefined)fs.closeSync(fd);}}
function atomicWrite(file,data,mode=0o600){
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';let fd;
 try{fd=fs.openSync(tmp,'wx',mode);fs.writeFileSync(fd,data);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);syncDirectory(path.dirname(file));}
 finally{if(fd!==undefined)fs.closeSync(fd);fs.rmSync(tmp,{force:true});}
}
module.exports={acquire,atomicWrite};
