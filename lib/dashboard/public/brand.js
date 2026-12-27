'use strict';
(()=>{
 const $=id=>document.getElementById(id),v=k=>$('bp-'+k).value,set=(k,x)=>$('bp-'+k).value=x??'',msg=t=>$('bp-status').textContent=t;
 const fields=['name','niche','persona','audience','country','language','tone','articleType','pointOfView','readability','brandVoice','instructions','imageNotes','imageStyle','imageSize'];
 const target=()=>{try{return JSON.parse(v('target'));}catch{throw Error('Pilih akun / blog.');}};
 let request=0,current=null;
 const run=fn=>async e=>{e?.preventDefault();const b=e?.submitter||e?.currentTarget;if(b?.tagName==='BUTTON')b.disabled=true;try{await fn();}catch(err){msg(err.message);}finally{if(b?.tagName==='BUTTON')b.disabled=false;$('bp-delete').disabled=!current;}};
 function populate(p){current=p;for(const k of fields)set(k,p?.[k]??({language:window.contentLanguage?.defaultCode||'en',tone:'informatif',imageStyle:'custom',imageSize:'1536x1024'}[k]||''));set('words',p?.words??800);set('labels',(p?.labels||[]).join(', '));$('bp-form').hidden=false;$('bp-delete').disabled=!p;msg(p?'Profil aktif: '+p.name:'Belum ada profil. Isi pengaturan default blog ini.');}
 function clear(){request++;current=null;$('bp-form').hidden=true;$('bp-delete').disabled=true;msg('Pilih akun dan blog.');}
 function fill(accounts){const sel=$('bp-target'),old=sel.value;sel.replaceChildren(new Option('Pilih akun / blog',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:b.blogId})))));if([...sel.options].some(o=>o.value===old))sel.value=old;else clear();}
 async function load(){const stamp=++request,key=v('target');current=null;$('bp-form').hidden=true;$('bp-delete').disabled=true;if(!key){clear();return;}msg('Memuat profil…');const r=await api('studio/brand?'+new URLSearchParams(target()));if(stamp===request&&v('target')===key)populate(r.profile);}
 const post=(path,b)=>api('studio/brand'+path,{method:'POST',body:JSON.stringify(b)});
 $('bp-target').addEventListener('change',run(load));$('bp-refresh').addEventListener('click',run(load));
 $('bp-form').addEventListener('submit',run(async()=>{const stamp=++request,key=v('target'),p=await post('',{...target(),...Object.fromEntries(fields.map(k=>[k,v(k)])),words:Number(v('words')),labels:v('labels').split(',').map(x=>x.trim()).filter(Boolean)});if(stamp===request&&key===v('target')){populate(p);msg('Profil tersimpan. Berlaku untuk pekerjaan baru.');}}));
 $('bp-delete').addEventListener('click',run(async()=>{if(!current||!confirm('Hapus profil default blog ini? Draft dan pekerjaan lama tetap ada.'))return;const stamp=++request,key=v('target');await post('/delete',target());if(stamp===request&&key===v('target'))populate(null);}));
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 clear();
})();
