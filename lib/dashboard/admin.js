'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {BASE_DIR}=require('../multiconfig');
const file=path.join(BASE_DIR,'dashboard-admin.json');
const options={N:32768,r:8,p:1,maxmem:64*1024*1024};
const validUsername=u=>typeof u==='string'&&/^[a-zA-Z0-9_.-]{3,64}$/.test(u);
const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=128&&Buffer.byteLength(p)<=512;
function readAdmin(){
 try{
  const a=JSON.parse(fs.readFileSync(file,'utf8'));
  if(a.version!==1||!validUsername(a.username)||!/^[a-f0-9]{64}$/.test(a.salt)||!/^[a-f0-9]{128}$/.test(a.hash)||!/^[a-f0-9]{64}$/.test(a.revision))throw Error('Data admin tidak valid.');
  return a;
 }catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function derive(password,salt){return crypto.scryptSync(password,Buffer.from(salt,'hex'),64,options);}
function verify(username,password){
 const a=readAdmin();
 if(!a||!validUsername(username)||!validPassword(password))return false;
 const b=derive(password,a.salt);
 return crypto.timingSafeEqual(b,Buffer.from(a.hash,'hex'))&&a.username===username;
}
function setAdmin(username,password){
 if(!validUsername(username))throw Error('Username harus 3–64 karakter (huruf, angka, titik, garis bawah atau strip).');
 if(!validPassword(password))throw Error('Password harus 12–128 karakter.');
 const salt=crypto.randomBytes(32).toString('hex');
 const a={version:1,username,salt,hash:derive(password,salt).toString('hex'),revision:crypto.randomBytes(32).toString('hex')};
 fs.mkdirSync(BASE_DIR,{recursive:true,mode:0o700});
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(a,null,2),{mode:0o600,flag:'wx'});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 return {username:a.username};
}
module.exports={readAdmin,verify,setAdmin,validUsername,validPassword};
