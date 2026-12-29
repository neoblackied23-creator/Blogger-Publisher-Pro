'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{acquire,atomicWrite}=require('./process-lock');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const journalPath=file=>path.join(path.dirname(file),'.'+path.basename(file)+'.bp-publish.json');
function open(file,blogId,raw){
 const stdin=file==='-',key=stdin?sha(JSON.stringify([String(blogId),sha(raw)])):null;
 const journal=stdin?path.join(require('../multiconfig').BASE_DIR,'legacy-publication',key+'.json'):journalPath(fs.realpathSync(file));
 const release=acquire(journal+'.lock');
 function read(){try{return JSON.parse(fs.readFileSync(journal,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
 function write(row){atomicWrite(journal,JSON.stringify(row,null,2));}
 function clear(){fs.unlinkSync(journal);}
 return {journal,release,read,write,clear,stdin};
}
function assertIdentity(data,blogId,expectedId){
 if(!data?.id||data.blog?.id&&String(data.blog.id)!==String(blogId)||expectedId&&String(data.id)!==String(expectedId))throw Error('Blogger response identity mismatch; publication outcome uncertain.');
}
module.exports={open,sha,assertIdentity,journalPath};
