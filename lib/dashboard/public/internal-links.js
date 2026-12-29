'use strict';
(()=>{
 const $=id=>document.getElementById('il-'+id),v=id=>$(id).value,msg=t=>$('message').textContent=t;
 const post=(path,body)=>api('studio/internal-links/'+path,{method:'POST',body:JSON.stringify(body)}),get=(path,args)=>api('studio/internal-links/'+path+'?'+new URLSearchParams(args));
 let busy=false,preview=null,offset=0,next=null;
 const scope=()=>{if(!v('target'))throw Error('Pilih akun / blog.');return JSON.parse(v('target'));};
 const source=()=>{const id=v('source');if(!id)throw Error('Pilih artikel sumber.');return {...scope(),id};};
 const run=fn=>async e=>{e?.preventDefault();if(busy)return;busy=true;for(const id of ['target','source','keyword','placement'])$(id).disabled=true;const b=e?.submitter||e?.currentTarget;if(b?.tagName==='BUTTON')b.disabled=true;try{await fn();}catch(err){msg(err.message);}finally{busy=false;for(const id of ['target','source','keyword','placement'])$(id).disabled=false;if(b?.tagName==='BUTTON'&&!['il-apply','il-prev','il-next'].includes(b.id))b.disabled=false;$('apply').disabled=!preview;$('prev').disabled=offset===0;$('next').disabled=next===null;}};
 function invalidate(){preview=null;$('apply').disabled=true;$('preview-panel').hidden=true;$('body').value='';}
 function clear(){invalidate();$('suggestions').replaceChildren();$('audit').replaceChildren();$('audit-summary').textContent='';}
 function clearGraph(){$('index-status').textContent='';offset=0;next=null;$('graph-rows').replaceChildren();$('graph-summary').textContent='';$('prev').disabled=true;$('next').disabled=true;}
 function fill(accounts){const old=v('target');$('target').replaceChildren(new Option('Pilih akun / blog',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:String(b.blogId)})))));if([...$('target').options].some(o=>o.value===old))$('target').value=old;else{clear();clearGraph();$('source').replaceChildren(new Option('Pilih artikel',''));}}
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 async function indexStatus(){const r=await get('index',scope());$('index-status').textContent=r.syncedAt?r.count+' artikel LIVE tersinkron · '+new Date(r.syncedAt).toLocaleString():'Indeks Blogger belum disinkronkan.';}
 $('sync').addEventListener('click',run(async()=>{clear();clearGraph();msg('Menyinkronkan metadata artikel LIVE…');const t=scope();let r;try{r=await post('sync',t);}catch(e){if(!/menyusut lebih dari 25%/.test(e.message)||!confirm(e.message+' Ganti indeks berdasarkan hasil terbaru?'))throw e;r=await post('sync',{...t,confirmShrink:true});}await indexStatus();msg(r.count+' artikel LIVE diperbarui di indeks lokal. Tidak ada publikasi.');}));
 async function loadArticles(){const t=scope(),key=v('target'),r=await api('studio/articles');if(key!==v('target'))return;const selected=v('source');$('source').replaceChildren(new Option('Pilih artikel',''),...r.articles.filter(a=>a.accountId===t.accountId&&a.blogId===t.blogId).map(a=>new Option(a.title+' · '+a.status,a.id)));if([...$('source').options].some(o=>o.value===selected))$('source').value=selected;}
 $('target').addEventListener('change',run(async()=>{clear();clearGraph();$('source').replaceChildren(new Option('Pilih artikel',''));if(v('target')){await loadArticles();await indexStatus();}}));
 $('source').addEventListener('change',clear);$('keyword').addEventListener('input',clear);$('placement').addEventListener('change',invalidate);
 function table(id,rows){const el=$(id);el.replaceChildren();for(const cells of rows){const tr=node('tr');for(const c of cells)tr.append(node('td',c??'—'));el.append(tr);}}
 async function analyze(){
  clear();const args=source(),[r,a]=await Promise.all([post('suggest',{...args,keyword:v('keyword')}),get('audit',args)]);if(args.id!==v('source'))return;
  for(const x of r.suggestions){const tr=node('tr'),td=node('td'),check=node('input');check.type='checkbox';check.value=x.id;check.setAttribute('aria-label',x.title);check.addEventListener('change',invalidate);td.append(check);tr.append(td,node('td',x.title+' · '+x.url),node('td',x.score+' · '+x.matchedTerms.join(', ')),node('td',x.anchor||'Tidak ada frasa natural'));$('suggestions').append(tr);}
  $('audit-summary').textContent=a.summary.total+' tautan · '+a.summary.internal+' internal · '+a.summary.duplicates+' duplikat · '+a.summary.unknown+' tidak dikenal · '+a.summary.self+' self-link · '+a.summary.unsupported+' tidak didukung. '+a.note;
  const kind={'known-article':'Artikel dikenal','sitemap-only':'Hanya sitemap','unknown-internal':'Internal belum dikenal',external:'Eksternal',self:'Artikel sendiri',fragment:'Anchor halaman',unsupported:'Tidak didukung','unresolved-relative':'Relatif belum dapat dipastikan'};
  table('audit',a.links.map(l=>[l.anchor,l.url||l.href,kind[l.kind]||l.kind,l.duplicate?'Ya':'Tidak']));msg(r.suggestions.length+' rekomendasi ditemukan.');
 }
 $('form').addEventListener('submit',run(analyze));
 $('open').addEventListener('click',run(()=>document.dispatchEvent(new CustomEvent('studio:edit-article',{detail:source().id}))));
 function selection(){const targetIds=[...$('suggestions').querySelectorAll('input:checked')].map(x=>x.value);if(!targetIds.length||targetIds.length>10)throw Error('Pilih 1–10 tujuan.');return {...source(),targetIds,placement:v('placement')};}
 $('preview').addEventListener('click',run(async()=>{invalidate();const args=selection(),r=await post('preview',args);if(JSON.stringify(args)!==JSON.stringify(selection()))throw Error('Pilihan berubah. Buat preview lagi.');$('preview-panel').hidden=false;$('body').value=r.body;$('preview-summary').textContent=r.added.length+' tautan ditambahkan · '+r.skipped.length+' dilewati'+(r.skipped.length?' ('+r.skipped.map(x=>x.reason).join(', ')+')':'');if(r.added.length)preview={...args,previewToken:r.previewToken};}));
 $('apply').addEventListener('click',run(async()=>{if(!preview)throw Error('Buat preview dahulu.');const args=preview;if(!confirm('Terapkan tautan ke artikel lokal? Tidak mempublikasikan perubahan ke Blogger.'))return;invalidate();const r=await post('apply',args);await analyze();msg(r.added.length+' tautan tersimpan pada artikel lokal ('+r.status+'). Tidak dipublikasikan.');}));
 async function loadGraph(at){const r=await get('graph',{...scope(),offset:at,limit:100});offset=at;next=r.nextOffset;table('graph-rows',r.articles.map(x=>[x.title,x.inbound,x.outbound,x.orphanCandidate?'Ya (snapshot)':'—']));$('graph-summary').textContent=r.scanned+' dari '+r.total+' artikel dipindai. '+r.note;}
 $('graph').addEventListener('click',run(()=>loadGraph(0)));$('prev').addEventListener('click',run(()=>loadGraph(Math.max(0,offset-100))));$('next').addEventListener('click',run(()=>{if(next!==null)return loadGraph(next);}));
 document.addEventListener('studio:view',e=>{if(e.detail==='links'&&v('target')&&!busy)run(async()=>{await loadArticles();await indexStatus();})();});
})();
