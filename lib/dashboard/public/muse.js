'use strict';
(()=>{
 const get=()=>api('studio/muse'),post=(path,payload)=>api('studio/muse/'+path,{method:'POST',body:JSON.stringify(payload)});
 const info=t=>$('muse-message').textContent=t;
 function fill(accounts){const select=$('muse-target'),old=select.value;select.replaceChildren(new Option('Pilih akun / blog',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:b.blogId})))));if([...select.options].some(o=>o.value===old))select.value=old;}
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 const labels={pending:'Menunggu Muse',claimed:'Diklaim',completed:'Penulisan selesai',failed:'Gagal',cancelled:'Dibatalkan'};
 function button(label,fn){const b=node('button',label,'secondary');b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){info(e.message);}finally{b.disabled=false;}});return b;}
 const open=id=>document.dispatchEvent(new CustomEvent('studio:edit-article',{detail:id}));
 function table(id,rows,n){const body=$(id);body.replaceChildren();if(!rows.length){emptyTable(body,n,'Belum ada data.');return;}for(const row of rows){const tr=node('tr');for(const v of row){const td=node('td');if(v instanceof HTMLElement)td.append(v);else td.textContent=v??'—';tr.append(td);}body.append(tr);}}
 let catalog=[],catalogOptions;
 function focusedUrl(){
  const group=$('muse-catalog-group').value,format=$('muse-result-format').value,url=new URL('/mcp',location.origin);
  if(group)url.searchParams.set('group',group);
  if(format==='text')url.searchParams.set('result','text');
  $('muse-focused-url').value=url.toString();
  const stat=group?catalogOptions?.groups.find(x=>x.group===group):catalogOptions?.full;
  $('muse-catalog-estimate').textContent=stat?stat.count+' tool · '+(stat.bytes/1024).toFixed(1)+' KiB skema JSON (profil full; bukan hitungan token).':'';
 }
 $('muse-catalog-group').addEventListener('change',focusedUrl);$('muse-result-format').addEventListener('change',focusedUrl);focusedUrl();
 function renderCatalog(){const q=$('muse-tool-search').value.trim().toLowerCase(),rows=catalog.filter(x=>(x.name+' '+x.description).toLowerCase().includes(q));table('muse-tool-list',rows.map(x=>[x.name,x.description]),2);}
 $('muse-tool-search').addEventListener('input',renderCatalog);
 async function loadCatalog(){const c=await api('studio/mcp-capabilities');catalog=c.tools;catalogOptions=c.catalogOptions;focusedUrl();$('muse-tool-status').textContent='Server '+c.version+' · '+c.toolCount+' tool tersedia (bukan status koneksi Muse).';$('muse-tool-notes').textContent=c.notes.join(' ');renderCatalog();}
 async function refresh(){const [r]=await Promise.all([get(),loadCatalog()]);$('muse-endpoint').textContent=location.origin+'/mcp';$('muse-last').textContent=r.activity[0]?new Date(r.activity[0].at).toLocaleString('id-ID')+' · '+r.activity[0].tool:'Belum ada aktivitas tercatat';for(const status of ['pending','claimed','completed'])$('muse-'+status).textContent=r.tasks.filter(t=>t.status===status).length;
 table('muse-tasks',r.tasks.map(t=>{const g=node('div',undefined,'studio-actions');if(t.articleId)g.append(button('Buka draft',()=>open(t.articleId)));if(['pending','claimed','failed'].includes(t.status))g.append(button('Batalkan',async()=>{if(!confirm('Batalkan tugas ini?'))return;await post('tasks/'+t.id+'/change',{action:'cancel'});await refresh();}));if(['failed','cancelled'].includes(t.status))g.append(button('Coba lagi',async()=>{await post('tasks/'+t.id+'/change',{action:'retry'});await refresh();}));return[t.topic,t.accountId+' / '+t.blogId,(labels[t.status]||t.status)+(t.error?' · '+t.error:'')+(t.warning?' · '+t.warning:''),g];}),4);
 table('muse-drafts',r.drafts.map(a=>[a.title,a.accountId+' / '+a.blogId,a.status,button('Buka artikel',()=>open(a.id))]),4);
 table('muse-activity',r.activity.map(a=>[new Date(a.at).toLocaleString('id-ID'),a.tool,a.status]),3);
 }
 const safe=async()=>{try{await refresh();}catch(e){if(e.status===401)showLogin(e.message);else info(e.message);}};
 $('muse-refresh').addEventListener('click',safe);document.addEventListener('studio:view',e=>{if(e.detail==='muse')safe();});
 $('muse-copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('muse-prompt').value);info('Perintah disalin. Tempel di Muse.');}catch{$('muse-prompt').focus();$('muse-prompt').select();info('Salin teks dengan Ctrl+C.');}});
 $('muse-form').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const t=JSON.parse($('muse-target').value),topics=$('muse-topics').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const r=await post('tasks',{...t,topics,keyword:$('muse-keyword').value,...($('muse-language').value.trim()?{language:$('muse-language').value}:{}),...($('muse-tone').value.trim()?{tone:$('muse-tone').value}:{}),...($('muse-words').value?{words:Number($('muse-words').value)}:{}),instructions:$('muse-instructions').value});$('muse-topics').value='';info(r.tasks.length+' tugas menunggu. Minta Muse mengambil tugas dengan perintah di atas.');await refresh();}catch(e){info(e.message);}finally{b.disabled=false;}});
})();
