'use strict';
(()=>{
 const op='studio/muse-social',msg=t=>$('ms-message').textContent=t;
 const labels={pending:'Menunggu persetujuan',approving:'Memproses',approved:'Disetujui','review-required':'Periksa hasil',rejected:'Ditolak'};
 const deliveryLabels={scheduled:'Terjadwal',sending:'Mengirim',published:'Terbit (ID diterima)',uncertain:'Hasil belum pasti',failed:'Validasi gagal',missed:'Terlewat',cancelled:'Dibatalkan',ready:'Siap dibagikan','reported-shared':'Dilaporkan dibagikan'};
 const fmt=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
 function action(row,act){
  const b=node('button',act==='approve'?'Setujui jadwal':'Tolak','secondary');b.type='button';
  if(act==='approve')b.className='primary';
  b.addEventListener('click',async()=>{if(!confirm(act==='approve'?'Setujui jadwal untuk '+row.name+' pada '+fmt.format(new Date(row.scheduledAt))+' WIB?':'Tolak usulan ini?'))return;
   b.disabled=true;try{await api(op+'/'+encodeURIComponent(row.id)+'/change',{method:'POST',body:JSON.stringify({action:act,confirm:true})});msg(act==='approve'?'Usulan disetujui. Periksa status jadwal.':'Usulan ditolak.');}catch(e){msg(e.message);}finally{b.disabled=false;await refresh().catch(e=>msg(e.message));}
  });return b;
 }
 async function refresh(){
  const r=await api(op),box=$('ms-proposals');box.replaceChildren();
  if(!r.proposals.length){box.append(empty('Belum ada usulan distribusi dari MCP.'));return;}
  for(const p of r.proposals){
   const card=node('div',undefined,'panel'),head=node('h3',p.title+' · '+(p.status==='approved'&&p.actor==='mcp-direct'?'Dijadwalkan langsung oleh MCP':labels[p.status]||p.status));
   card.append(head,node('p',p.accountId+' / '+p.blogId+' → '+p.name+' ('+p.platform+' · '+p.route+')'),node('p',fmt.format(new Date(p.scheduledAt))+' WIB'));
   const caption=node('textarea');caption.rows=4;caption.readOnly=true;caption.value=p.caption;caption.setAttribute('aria-label','Caption usulan');card.append(caption);
   if(p.imageUrl)card.append(node('p','Gambar: '+p.imageUrl));
   if(p.route==='postiz')card.append(node('p','Konten AI: '+(p.madeWithAI?'Ya':'Tidak')+' · Kemitraan berbayar: '+(p.paidPartnership?'Ya':'Tidak')));
   if(p.route==='manual')card.append(node('p','Tugas manual: bukan publikasi otomatis.'));
   if(p.reason)card.append(node('p',p.reason));
   if(p.delivery){const status=p.route==='postiz'&&p.delivery.status==='scheduled'?'Diterima Postiz, belum bukti terbit':deliveryLabels[p.delivery.status]||p.delivery.status;card.append(node('p','Status jadwal: '+status+(p.delivery.remoteId?' · ID '+p.delivery.remoteId:'')));}
   if(p.status==='pending'){const buttons=node('div',undefined,'studio-actions');buttons.append(action(p,'approve'),action(p,'reject'));card.append(buttons);}
   box.append(card);
  }
 }
 $('ms-refresh').addEventListener('click',()=>refresh().catch(e=>msg(e.message)));
 $('ms-copy').addEventListener('click',async()=>{const t=$('ms-prompt');try{await navigator.clipboard.writeText(t.value);msg('Perintah disalin.');}catch{t.focus();t.select();msg('Salin dengan Ctrl+C.');}});
 document.addEventListener('studio:view',e=>{if(e.detail==='muse')refresh().catch(e=>msg(e.message));});
})();
