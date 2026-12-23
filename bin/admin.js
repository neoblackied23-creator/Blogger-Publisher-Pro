#!/usr/bin/env node
'use strict';
const {readAdmin,setAdmin,validUsername,validPassword}=require('../lib/dashboard/admin');
(async()=>{
 const ensure=process.argv.includes('--ensure');
 let existing;
 try{existing=readAdmin();}catch(e){if(ensure)throw e;}
 if(ensure&&existing)return;
 if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('Buka CMD interaktif untuk membuat atau reset admin.');
 const p=await import('@clack/prompts');
 const ask=async(fn,opts)=>{const v=await fn(opts);if(p.isCancel(v)){p.cancel('Dibatalkan.');process.exit(1);}return v;};
 p.intro(existing?'Reset admin dashboard (semua sesi lama akan berakhir)':'Buat admin dashboard');
 const username=await ask(p.text,{message:'Username',initialValue:existing?.username||'admin',validate:v=>validUsername(v)?undefined:'3–64 karakter: huruf, angka, titik, _ atau -.'});
 const password=await ask(p.password,{message:'Password baru (minimal 12 karakter)',validate:v=>validPassword(v)?undefined:'12–128 karakter.'});
 await ask(p.password,{message:'Ulangi password',validate:v=>v===password?undefined:'Password tidak sama.'});
 setAdmin(username,password);p.outro('Admin tersimpan. API Key dan data Blogger tidak berubah.');
})().catch(e=>{console.error('Admin: '+e.message);process.exitCode=1;});
