'use strict';
(()=>{
 let preview=null;
 const msg=t=>$('social-message').textContent=t;
 const get=p=>api('studio/social'+p);
 async function refresh(){
  const [r,a]=await Promise.all([get(''),api('studio/articles')]);
  $('social-config').textContent=r.configured?'Koneksi Postiz dikonfigurasi. Pilih artikel dan channel untuk membuat draft atau jadwal.':'Belum dikonfigurasi. Isi POSTIZ_API_KEY dan POSTIZ_API_URL pada .env workspace server lalu restart.';
  const sel=$('social-article'),current=sel.value;
  sel.replaceChildren(new Option('Pilih artikel',''),...a.articles.filter(x=>x.remoteStatus==='published'&&x.remoteUrl).map(x=>new Option(x.title+' · '+x.accountId+' / '+x.blogId,x.id)));
  if([...sel.options].some(x=>x.value===current))sel.value=current;
  const rows=r.history.map(x=>{const tr=node('tr');tr.append(node('td',x.title),node('td',new Date(x.date).toLocaleString('id-ID')),node('td',x.mode),node('td',x.status==='uncertain'?'Periksa Postiz':x.status==='scheduled'?'Terjadwal di Postiz':'Draft di Postiz'));return tr;});
  $('social-history').replaceChildren(...rows);if(!rows.length)emptyTable($('social-history'),4,'Belum ada pengiriman.');
 }
 function clear(){preview=null;$('social-channels').replaceChildren();}
 const handle=fn=>async e=>{e?.preventDefault();try{await fn();}catch(e){msg(e.message);}};
 document.addEventListener('studio:view',e=>{if(e.detail==='social'){clear();refresh().catch(e=>msg(e.message));}});
 $('social-refresh').addEventListener('click',handle(async()=>{clear();await refresh();}));
 $('social-article').addEventListener('change',clear);
 $('social-mode').addEventListener('change',()=>{$('social-time-label').hidden=$('social-mode').value!=='schedule';});
 $('social-preview').addEventListener('click',handle(async()=>{
  clear();const id=$('social-article').value;if(!id)throw Error('Pilih artikel.');
  const r=await get('/preview?articleId='+encodeURIComponent(id));if($('social-article').value!==id)return;preview=r;
  for(const c of r.channels){
   const box=node('div',undefined,'panel'),label=node('label',undefined,'checkline'),check=node('input');check.type='checkbox';check.disabled=!c.available;
   label.append(check,node('span',c.name+' · '+c.platform+(c.available?'':' · Belum tersedia untuk teks / perlu reconnect')));
   const area=node('textarea');area.rows=4;area.value=c.caption;area.disabled=!c.available;area.setAttribute('aria-label','Caption '+c.name);
   box.append(label,area);$('social-channels').append(box);c.check=check;c.area=area;
  }
  msg(r.channels.length?'Pilih channel dan periksa caption.':'Belum ada channel Postiz terhubung.');
 }));
 $('social-form').addEventListener('submit',handle(async()=>{
  if(!preview||preview.articleId!==$('social-article').value)throw Error('Siapkan caption terlebih dahulu.');
  const posts=preview.channels.filter(c=>c.check.checked&&c.available).map(c=>({channelId:c.id,content:c.area.value}));
  if(!posts.length)throw Error('Pilih channel.');
  const mode=$('social-mode').value,date=mode==='schedule'?new Date($('social-time').value):null;
  if(date&&!Number.isFinite(date.getTime()))throw Error('Pilih waktu jadwal.');
  if(!confirm((mode==='schedule'?'Jadwalkan':'Buat draft')+' ke '+posts.length+' channel?'+(date?' '+date.toLocaleString('id-ID'):'')))return;
  $('social-send').disabled=true;
  try{const r=await api('studio/social/dispatch',{method:'POST',body:JSON.stringify({articleId:preview.articleId,posts,mode,date:date?.toISOString(),confirm:true,madeWithAI:$('social-ai').checked,paidPartnership:$('social-paid').checked})});clear();msg(r.status==='scheduled'?'Jadwal diterima Postiz.':'Draft dibuat di Postiz.');}
  finally{$('social-send').disabled=false;await refresh();}
 }));
})();
