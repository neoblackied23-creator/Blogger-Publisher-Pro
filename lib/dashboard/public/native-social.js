'use strict';
(()=>{
 const msg=t=>$('native-message').textContent=t;
 const names={google:'Google / YouTube',meta:'Meta / Facebook + Instagram',threads:'Threads'};
 const hosts={google:['accounts.google.com'],meta:['www.facebook.com'],threads:['threads.net','www.threads.net']};
 async function refresh(){
 const r=await api('native-social'),bar=$('native-providers');bar.replaceChildren();
 for(const p of r.providers){
  const area=node('div',undefined,'panel'),opt=node('input'),label=node('label',undefined,'checkline'),btn=node('button','Hubungkan '+names[p.provider],'primary');btn.type='button';btn.disabled=!p.configured;opt.type='checkbox';label.append(opt,node('span','Minta izin publikasi resmi'));
  btn.addEventListener('click',async()=>{btn.disabled=true;try{const x=await api('native-social/'+p.provider+'/connect',{method:'POST',body:JSON.stringify({publish:opt.checked})}),u=new URL(x.authUrl);if(u.protocol!=='https:'||!hosts[p.provider].includes(u.hostname))throw Error('URL OAuth tidak valid.');location.assign(u.href);}catch(e){msg(e.message);btn.disabled=false;}});
  if(p.provider!=='google')area.append(label);area.append(btn,node('p',p.configured?'Redirect URI: '+p.redirectUri:'Isi kredensial OAuth provider dan origin yang sesuai pada .env server. Redirect URI: '+p.redirectUri));bar.append(area);
 }
 const rows=r.accounts.map(a=>{const tr=node('tr'),btn=node('button','Lepas koneksi lokal','secondary');btn.addEventListener('click',async()=>{if(!confirm('Hapus token lokal '+a.name+'? Akses pada provider dapat dicabut dari pengaturan akun provider.'))return;try{await api('native-social/'+encodeURIComponent(a.id)+'/disconnect',{method:'POST',body:'{"confirm":true}'});await refresh();}catch(e){msg(e.message);}});const action=node('td');action.append(btn);tr.append(node('td',a.platform),node('td',a.name),node('td',a.expired?'Token kedaluwarsa':(a.access==='publish-enabled'?'Izin publikasi diminta / tersedia':'Terhubung · baca saja')),action);return tr;});
 $('native-accounts').replaceChildren(...rows);if(!rows.length)emptyTable($('native-accounts'),4,'Belum ada akun native.');
 }
 $('native-refresh').addEventListener('click',()=>refresh().catch(e=>msg(e.message)));
 document.addEventListener('studio:view',e=>{if(e.detail==='social')refresh().catch(e=>msg(e.message));});
 if(new URLSearchParams(location.search).get('native-social')==='connected'){history.replaceState(null,'','/');selectView('social');msg('Otorisasi selesai. Jika akun belum tampil, klik Muat akun.');}
})();
