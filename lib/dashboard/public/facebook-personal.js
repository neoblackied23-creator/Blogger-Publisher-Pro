'use strict';
(()=>{
 const op='studio/facebook-personal',msg=t=>$('fb-personal-message').textContent=t;
 const post=(p,body)=>api(op+p,{method:'POST',body:JSON.stringify(body)});
 let articles=[];
 function button(text,fn){const b=node('button',text,'secondary');b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){msg(e.message);}finally{b.disabled=false;}});return b;}
 async function copy(text){try{await navigator.clipboard.writeText(text);msg('Caption dan link disalin. Periksa dan tempel sendiri di Facebook.');}catch{msg('Clipboard tidak tersedia. Salin caption dan URL dari dialog berikut.');prompt('Salin caption dan URL:',text);}}
 async function tasks(){
  const r=await api(op),labels={ready:'Siap dibagikan',scheduled:'Terjadwal (manual)', 'reported-shared':'Dilaporkan sudah dibagikan',cancelled:'Dibatalkan'};
  const rows=r.tasks.map(t=>{const tr=node('tr'),g=node('div',undefined,'studio-actions'),td=node('td');
   if(t.state==='ready'){
    g.append(button('Salin caption + link',()=>copy(t.caption+'\n\n'+t.url)));
    g.append(button('Buka Facebook',async()=>{const x=await api(op+'/'+encodeURIComponent(t.id)+'/share');const u=new URL(x.url);if(u.protocol!=='https:'||u.hostname!=='www.facebook.com')throw Error('URL Facebook tidak valid.');location.assign(u.href);}));
    g.append(button('Tandai sudah dibagikan',async()=>{if(confirm('Apakah Anda sendiri sudah membagikan artikel ini ke profil Facebook yang benar?')){await post('/'+t.id+'/change',{action:'shared',confirm:true});await tasks();}}));
   }
   if(['ready','scheduled'].includes(t.state))g.append(button('Batalkan',async()=>{if(confirm('Batalkan tugas ini?')){await post('/'+t.id+'/change',{action:'cancel',confirm:true});await tasks();}}));
   td.append(g);tr.append(node('td',t.title+' · '+t.profileLabel),node('td',new Date(t.scheduledAt).toLocaleString('id-ID')),node('td',labels[t.state]||t.state),td);return tr;
  });
  $('fb-personal-tasks').replaceChildren(...rows);if(!rows.length)emptyTable($('fb-personal-tasks'),4,'Belum ada tugas berbagi.');
 }
 async function refresh(){
  const a=await api('studio/articles');articles=a.articles.filter(x=>x.remoteStatus==='published'&&x.remoteUrl);const sel=$('fb-personal-article'),old=sel.value;sel.replaceChildren(new Option('Pilih artikel',''),...articles.map(x=>new Option(x.title+' · '+x.accountId+' / '+x.blogId,x.id)));if([...sel.options].some(x=>x.value===old))sel.value=old;await tasks();
 }
 document.addEventListener('studio:view',e=>{if(e.detail==='social')refresh().catch(e=>msg(e.message));});
 $('fb-personal-refresh').addEventListener('click',()=>refresh().catch(e=>msg(e.message)));
 $('fb-personal-article').addEventListener('change',async()=>{const a=articles.find(x=>x.id===$('fb-personal-article').value);const field=$('fb-personal-caption'),fallback=a?.description||a?.title||'';field.value=fallback;if(!a)return;try{const r=await api('studio/repurpose?articleId='+encodeURIComponent(a.id));const v=r.draft?.variants.find(x=>x.platform==='facebook-personal');if(v&&$('fb-personal-article').value===a.id&&field.value===fallback)field.value=v.caption.split(a.remoteUrl).join('').trim();}catch(e){msg(e.message);}});
 $('fb-personal-form').addEventListener('submit',async e=>{e.preventDefault();const btn=e.currentTarget.querySelector('button[type=submit]');btn.disabled=true;try{const d=new Date($('fb-personal-time').value);if(!Number.isFinite(d.getTime()))throw Error('Pilih waktu berbagi.');await post('',{articleId:$('fb-personal-article').value,profileLabel:$('fb-personal-profile').value,caption:$('fb-personal-caption').value,scheduledAt:d.toISOString()});msg('Jadwal disimpan. Saat waktunya tiba, buka Facebook dan bagikan sendiri.');await tasks();}catch(e){msg(e.message);}finally{btn.disabled=false;}});
 setInterval(()=>{if(!$('workspace').hidden&&!$('view-social').hidden)tasks().catch(()=>{});},30000);
 if(new URLSearchParams(location.search).get('facebook-share')==='returned'){history.replaceState(null,'','/');selectView('social');msg('Kembali dari Facebook. Periksa timeline dan tandai hanya jika benar-benar sudah dibagikan.');}
})();
