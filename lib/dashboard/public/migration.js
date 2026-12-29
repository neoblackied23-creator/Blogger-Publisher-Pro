'use strict';
(()=>{
 const el=id=>document.getElementById('migration-'+id),base='migration/';
 const say=x=>el('result').textContent=typeof x==='string'?x:JSON.stringify(x,null,2);
 async function check(){const x=await api(base+'status');el('status').textContent=(x.startupMode?'MODE MIGRASI AKTIF: worker dan MCP diblokir.':'Mode normal. Restart dalam mode migrasi untuk backup final.')+' Backup otomatis: '+(x.auto.enabled?('Dikonfigurasi; '+(x.lastAuto?.status||'belum berjalan')+'; terakhir sukses: '+(x.lastAuto?.lastSuccessAt||'belum tercatat')+(x.lastAuto?.errorCode?' ('+x.lastAuto.errorCode+')':'')):'Belum dikonfigurasi')+'. Antrean artikel: '+x.review.queuedArticles+'; status tidak pasti: '+x.review.uncertainArticles+'; jadwal lama: '+x.review.legacySchedules+'; job studio: '+x.review.studioJobs+'.';for(const id of ['export','verify','drive'])el(id).disabled=!x.startupMode;}
 const secret=()=>({adminPassword:el('admin').value,passphrase:el('secret').value});
 const post=(route,body)=>api(base+route,{method:'POST',body:JSON.stringify(body)});
 const run=(id,fn)=>el(id).addEventListener('click',async()=>{el(id).disabled=true;say('Memproses…');try{await fn();}catch(e){say(e.message);}finally{el('admin').value='';el('secret').value='';await check().catch(()=>{});}});
 run('check',check);
 run('export',async()=>{const r=await fetch('/dashboard/api/'+base+'export',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(secret())});if(!r.ok)throw Error((await r.json()).error);const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download='blogger-migration-'+new Date().toISOString().slice(0,10)+'.bpb';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);say('Backup terenkripsi siap disimpan. Simpan passphrase secara terpisah.');});
 run('verify',async()=>{const f=el('file').files[0];if(!f||f.size>48*1024*1024)throw Error('Pilih file .bpb maksimal 48 MB. Gunakan CLI untuk ukuran lebih besar.');const b64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f);});say(await post('verify',{...secret(),archive:b64}));});
 run('drive',async()=>{if(!el('drive-account').value)throw Error('Pilih akun Google.');if(!confirm('Upload hanya arsip terenkripsi ke Google Drive akun terpilih?')){say('Dibatalkan.');return;}say(await post('drive',{...secret(),accountId:el('drive-account').value,confirm:true}));});
 document.addEventListener('studio:accounts',e=>el('drive-account').replaceChildren(new Option('Pilih akun',''),...e.detail.filter(a=>a.authorized).map(a=>new Option(a.email||a.accountId,a.accountId))));
 document.addEventListener('studio:view',e=>{if(e.detail==='settings')check().catch(e=>say(e.message));});
})();
