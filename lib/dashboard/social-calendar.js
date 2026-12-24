'use strict';
const crypto=require('node:crypto'),s=require('./studio'),native=require('./native-publish'),personal=require('./facebook-personal');
const file='social-calendar',MIN=60000,DAY=86400000,WIB=7*3600000,GRACE=15*MIN;
const read=()=>s.read(file,[]);
function update(row){s.write(file,[row,...read().filter(x=>x.id!==row.id)]);return row;}
function time(value,now){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))s.fail('Gunakan waktu ISO 8601 dengan zona waktu.');
 const n=Date.parse(value);
 if(!Number.isFinite(n)||n<now+MIN||n>now+366*DAY)s.fail('Jadwal minimal satu menit ke depan dan maksimal satu tahun.');
 return new Date(n).toISOString();
}
function create(input,now=Date.now()){
 if(input.confirm!==true)s.fail('Konfirmasi jadwal diperlukan.');
 const scheduledAt=time(input.scheduledAt,now),v=native.validate(input),all=read();
 if(all.some(x=>x.key===v.key&&['scheduled','sending','uncertain','published'].includes(x.status)))s.fail('Artikel ini sudah masuk antrean atau pernah dipublikasikan ke akun tersebut.',409);
 if(all.length>=5000)s.fail('Batas 5000 jadwal tercapai.',409);
 return update({...v,id:crypto.randomUUID(),scheduledAt,status:'scheduled',createdAt:new Date(now).toISOString()});
}
function change(id,input,now=Date.now()){
 const row=read().find(x=>x.id===id);
 if(!row)s.fail('Jadwal tidak ditemukan.',404);
 if(input.confirm!==true)s.fail('Konfirmasi perubahan diperlukan.');
 if(!['scheduled','missed','failed'].includes(row.status))s.fail('Jadwal sudah diproses atau hasil belum pasti.',409);
 if(input.action==='cancel')return update({...row,status:'cancelled',closedAt:new Date(now).toISOString()});
 if(input.action!=='reschedule')s.fail('Aksi tidak valid.');
 const scheduledAt=time(input.scheduledAt,now),v=native.validate({...row,confirm:true});
 if(v.key!==row.key||v.url!==row.url)s.fail('Artikel atau akun berubah. Buat jadwal baru.',409);
 if(read().some(x=>x.id!==id&&x.key===row.key&&['scheduled','sending','uncertain','published'].includes(x.status)))s.fail('Sudah ada jadwal lain untuk artikel dan akun ini.',409);
 return update({...row,scheduledAt,status:'scheduled',closedAt:null,reason:null});
}
function nativeResult(key){return s.read('native-publications',[]).find(x=>x.key===key);}
function recover(now=Date.now()){
 const rows=read();let changed=false;
 for(const row of rows)if(row.status==='sending'){
  const result=nativeResult(row.key);
  row.status=result?.status==='published'?'published':'uncertain';row.remoteId=result?.remoteId||null;row.closedAt=new Date(now).toISOString();row.reason='Server terhenti saat pengiriman; periksa akun sosial.';changed=true;
 }
 if(changed)s.write(file,rows);
}
let running=false,timer=null,lastTickAt=null,lastCompletedAt=null,lastErrorAt=null;
async function tick({now=Date.now(),publish=native.publish}={}){
 if(running)return;running=true;lastTickAt=new Date(now).toISOString();
 try{
  const due=read().filter(x=>x.status==='scheduled'&&Date.parse(x.scheduledAt)<=now).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
  for(const row of due){
   if(now-Date.parse(row.scheduledAt)>GRACE){update({...row,status:'missed',reason:'Server melewatkan jadwal lebih dari 15 menit.',closedAt:new Date(now).toISOString()});continue;}
   // Validate again before recording a sending intent. A saved draft is an immutable reviewed snapshot.
   try{
    const v=native.validate({...row,confirm:true});
    if(v.key!==row.key||v.url!==row.url)s.fail('Artikel atau akun berubah.',409);
   }catch(e){
    update({...row,status:'failed',reason:Number.isInteger(e.status)?e.message:'Validasi jadwal gagal.',closedAt:new Date(now).toISOString()});continue;
   }
   update({...row,status:'sending',startedAt:new Date(now).toISOString()});
   try{
    const result=await publish({...row,confirm:true});
    if(result.status!=='published'||!result.remoteId)throw Error('unconfirmed');
    update({...row,status:'published',remoteId:result.remoteId,closedAt:new Date().toISOString()});
   }catch{
    const result=nativeResult(row.key);
    // Any error after the sending intent is conservative: don't automatically retry.
    update({...row,status:result?.status==='published'?'published':'uncertain',remoteId:result?.remoteId||null,reason:'Periksa hasil pada akun sosial sebelum mencoba lagi.',closedAt:new Date().toISOString()});
   }
   // One outbound publication per tick. Overdue/missed rows get marked on subsequent ticks.
   break;
  }
  lastCompletedAt=new Date().toISOString();
 }catch(e){lastErrorAt=new Date().toISOString();throw e;}
 finally{running=false;}
}
function start(){
 if(timer)return;recover();
 const run=()=>tick().catch(()=>console.error('[Social Calendar] Worker gagal; periksa penyimpanan Studio.'));
 timer=setInterval(run,15000);timer.unref();run();
}
function stop(){if(timer)clearInterval(timer);timer=null;}
function health(){return {enabled:timer!==null,busy:running,lastTickAt,lastCompletedAt,lastErrorAt,intervalSeconds:15};}
function monthWindow(month,now=Date.now()){
 month=month||new Date(now+WIB).toISOString().slice(0,7);
 if(typeof month!=='string'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))s.fail('Bulan tidak valid.');
 const [y,m]=month.split('-').map(Number),from=Date.UTC(y,m-1,1)-WIB,to=Date.UTC(y,m,1)-WIB;
 return {month,from,to};
}
function calendar(month,now=Date.now()){
 const {month:label,from,to}=monthWindow(month,now);
 const jobs=read().map(x=>({...x,source:'native',canChange:['scheduled','missed','failed'].includes(x.status)}));
 const remote=s.read('social-dispatch',[]).filter(x=>x.mode==='schedule').map(x=>({id:x.id,source:'postiz',title:x.title,articleId:x.articleId,scheduledAt:x.date,status:x.status==='scheduled'?'remote-scheduled':'uncertain',accountName:(x.channels||[]).join(', '),platform:'postiz',canChange:false}));
 const manual=personal.list({},now).map(x=>({id:x.id,source:'manual',title:x.title,articleId:x.articleId,scheduledAt:x.scheduledAt,status:x.state,accountName:x.profileLabel,platform:'facebook-personal',canChange:false}));
 const entries=[...jobs,...remote,...manual].filter(x=>Date.parse(x.scheduledAt)>=from&&Date.parse(x.scheduledAt)<to).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
 return {month:label,timezone:'Asia/Jakarta',entries};
}
module.exports={create,change,tick,recover,start,stop,calendar,monthWindow,health};
