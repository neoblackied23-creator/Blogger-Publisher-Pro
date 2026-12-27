'use strict';
(()=>{
 const $=id=>document.getElementById(id),v=id=>$(id).value,set=(id,value)=>$(id).value=value??'';
 const get=p=>api('studio/'+p),post=(p,b)=>api('studio/'+p,{method:'POST',body:JSON.stringify(b)});
 const message=t=>$('research-message').textContent=t;
 const target=id=>{try{return JSON.parse(v(id));}catch{throw Error('Pilih akun dan blog terlebih dahulu.');}};
 const run=fn=>async e=>{e?.preventDefault();const b=e?.submitter||e?.currentTarget;if(b?.tagName==='BUTTON')b.disabled=true;try{await fn(e);}catch(err){message(err.message);}finally{if(b?.tagName==='BUTTON')b.disabled=false;}};
 let currentId=null,revision=0;const optionRevision={};
 function clear(){currentId=null;set('research-list','');for(const k of ['topic','keywords','outline','notes'])set('research-'+k,'');$('research-sources').replaceChildren();$('research-use').disabled=true;}
 function addSource(src={}){
  const root=$('research-sources');if(root.children.length>=20)throw Error('Maksimal 20 sumber.');
  const row=node('div',undefined,'research-source studio-form'),controls={};
  for(const [k,label,type,max] of [['url','URL sumber','url',2000],['title','Judul sumber','text',250],['type','Kategori','select'],['notes','Catatan','textarea',2000]]){
   const l=node('label',label),c=node(type==='select'?'select':type==='textarea'?'textarea':'input');if(c.tagName==='INPUT')c.type=type;if(max)c.maxLength=max;
   if(k==='type'){for(const [value,label] of [['mixed','Campuran'],['authority','Situs otoritas'],['news','Berita'],['academic','Akademik'],['government','Pemerintah'],['wiki','Wiki'],['other','Lainnya']])c.add(new Option(label,value));}
   c.value=src[k]??(k==='type'?'mixed':'');c.dataset.field=k;if(k==='url')c.required=true;l.append(c);row.append(l);controls[k]=c;
  }
  const label=node('label',undefined,'checkline'),checked=node('input');checked.type='checkbox';checked.checked=src.reviewedBySubmitter===true;checked.dataset.field='reviewed';label.append(checked,node('span','Saya/Muse telah memeriksa sumber (laporan sendiri)'));row.append(label);
  const remove=node('button','Hapus sumber','secondary');remove.type='button';remove.addEventListener('click',()=>row.remove());row.append(remove);root.append(row);
 }
 const targetScope=id=>v(id)?target(id):null;
 async function loadOptions(selectId,targetId){const stamp=optionRevision[selectId]=(optionRevision[selectId]||0)+1,select=$(selectId),old=select.value,scope=targetScope(targetId),selection=v(targetId);select.replaceChildren(new Option(selectId==='research-list'?'Riset baru':'Tanpa riset',''));if(!scope)return;
 const {dossiers}=await get('research?'+new URLSearchParams(scope));if(v(targetId)!==selection||stamp!==optionRevision[selectId])return;
 select.replaceChildren(new Option(selectId==='research-list'?'Riset baru':'Tanpa riset',''),...dossiers.map(d=>new Option(d.topic+' ('+d.sourceCount+' sumber)',d.id)));if(dossiers.some(d=>d.id===old))select.value=old;
 }
 function fill(accounts){const select=$('research-target'),old=select.value;select.replaceChildren(new Option('Pilih akun / blog',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:b.blogId})))));if([...select.options].some(o=>o.value===old))select.value=old;else if(old){revision++;clear();}}
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 $('research-search').addEventListener('click',run(async()=>{const scope=target('research-target'),q=v('research-query'),{dossiers}=await get('research-search?'+new URLSearchParams({...scope,query:q}));clear();$('research-list').replaceChildren(new Option('Riset baru',''),...dossiers.map(d=>new Option(d.topic+' ('+d.sourceCount+' sumber)',d.id)));message(dossiers.length+' dokumen ditemukan.');}));
 $('research-target').addEventListener('change',run(async()=>{revision++;clear();await loadOptions('research-list','research-target');}));
 $('research-list').addEventListener('change',run(async()=>{const id=v('research-list'),stamp=++revision;if(!id){clear();return;}const d=await get('research/'+encodeURIComponent(id)+'?'+new URLSearchParams(target('research-target')));if(stamp!==revision)return;currentId=d.id;set('research-topic',d.topic);set('research-keywords',d.keywords.join('\n'));set('research-outline',d.outline);set('research-notes',d.notes);$('research-sources').replaceChildren();d.sources.forEach(addSource);$('research-use').disabled=false;message('Dokumen riset dimuat.');}));
 $('research-new').addEventListener('click',()=>{revision++;clear();message('Riset baru.');});
 $('research-add').addEventListener('click',run(()=>addSource()));
 $('research-form').addEventListener('submit',run(async()=>{const scope=target('research-target'),stamp=++revision,sources=[...$('research-sources').children].map(row=>Object.fromEntries([...row.querySelectorAll('[data-field]')].map(c=>[c.dataset.field,c.type==='checkbox'?c.checked:c.value])));const d=await post('research',{...scope,...(currentId?{id:currentId}:{}),topic:v('research-topic'),keywords:v('research-keywords').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),outline:v('research-outline'),notes:v('research-notes'),sources});if(stamp!==revision)return;currentId=d.id;await loadOptions('research-list','research-target');if(stamp!==revision)return;set('research-list',d.id);$('research-use').disabled=false;message('Riset disimpan.');}));
 $('research-delete').addEventListener('click',run(async()=>{if(!currentId)throw Error('Pilih riset tersimpan.');if(!confirm('Hapus riset ini? Snapshot tugas Muse tetap tersimpan.'))return;const stamp=++revision;await post('research/delete',{...target('research-target'),id:currentId});if(stamp!==revision)return;clear();await loadOptions('research-list','research-target');message('Riset dihapus.');}));
 $('research-use').addEventListener('click',run(async()=>{if(!currentId)throw Error('Simpan riset terlebih dahulu.');const id=currentId,t=target('research-target'),d=await get('research/'+encodeURIComponent(id)+'?'+new URLSearchParams(t));set('ai-target',JSON.stringify(t));$('ai-target').dispatchEvent(new Event('change'));selectView('writer');set('ai-topic',d.topic);set('ai-keyword',d.keywords[0]||'');set('ai-secondaryKeywords',d.keywords.slice(1).join(', '));set('ai-outline',d.outline);await loadOptions('ai-research','ai-target');set('ai-research',id);}));
 $('ai-target').addEventListener('change',()=>loadOptions('ai-research','ai-target').catch(e=>$('ai-message').textContent=e.message));
 $('article-target').addEventListener('change',()=>loadOptions('seo-research','article-target').catch(e=>$('seo-result').textContent=e.message));
 document.addEventListener('studio:view',e=>{if(e.detail==='research')run(()=>loadOptions('research-list','research-target'))();if(e.detail==='writer')loadOptions('ai-research','ai-target').catch(err=>$('ai-message').textContent=err.message);if(e.detail==='articles')loadOptions('seo-research','article-target').catch(err=>$('seo-result').textContent=err.message);});
 clear();
})();
