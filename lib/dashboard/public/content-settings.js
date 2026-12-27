'use strict';
(()=>{
 const $=id=>document.getElementById(id),v=id=>$(id).value,set=(id,value)=>$(id).value=value??'',post=(path,data)=>api('studio/'+path,{method:'POST',body:JSON.stringify(data)});
 let profiles=[],loaded=false;
 function fill(result){const changed=!loaded||window.contentLanguage?.defaultCode!==result.defaultCode;window.contentLanguage=result;loaded=true;set('global-content-language',result.defaultCode);$('content-language-options').replaceChildren(...result.choices.map(x=>{const o=new Option(x.label,x.code);o.label=x.label;return o;}));
 if(changed){for(const id of ['cw-language','rp-language','kw-language','lf-novel-disclaimerLanguage','lf-book-disclaimerLanguage'])if($(id))set(id,result.defaultCode.split('-')[0]==='id'?'id':'en');document.dispatchEvent(new Event('content:language'));}
 for(const id of ['ai-language','auto-language','muse-language','cb-language'])if($(id))$(id).placeholder='Ikuti preset / profil / '+(result.choices.find(x=>x.code===result.defaultCode)?.label||result.defaultCode);
 }
 function options(preferred=v('wf-select')){for(const [id,scope] of [['wf-select','any'],['ai-workflow','article'],['lf-book-workflow','book'],['lf-novel-workflow','novel']]){const el=$(id),old=id==='wf-select'?preferred:el.value;const xs=profiles.filter(p=>id==='wf-select'||p.scope==='any'||p.scope===scope);el.replaceChildren(new Option(id==='wf-select'?'Profil baru':'Tanpa profil',''),...xs.map(p=>new Option(p.name+' · '+p.kind,p.id)));if(xs.some(p=>p.id===old))el.value=old;} }
 function editor(){const x=profiles.find(p=>p.id===v('wf-select'));for(const k of ['name','role','instructions'])set('wf-'+k,x?.[k]||'');for(const k of ['language','tone','words'])set('wf-'+k,x?.settings?.[k]||'');set('wf-kind',x?.kind||'prompt');set('wf-scope',x?.scope||'any');$('wf-delete').disabled=!x;}
 async function refresh(){const [l,w]=await Promise.all([api('studio/content-language'),api('studio/ai-workflows')]);fill(l);profiles=w.profiles;options();editor();}
 const run=(status,fn)=>async()=>{try{await fn();}catch(e){$(status).textContent=e.message;}};
 $('global-language-save').onclick=run('global-language-status',async()=>{fill(await post('content-language',{defaultCode:v('global-content-language')}));$('global-language-status').textContent='Bahasa default tersimpan.';});
 $('wf-select').onchange=editor;
 $('wf-save').onclick=run('wf-status',async()=>{const old=profiles.find(p=>p.id===v('wf-select')),data=Object.fromEntries(['name','kind','scope','role','instructions','language','tone'].map(k=>[k,v('wf-'+k)]));if(v('wf-words'))data.words=Number(v('wf-words'));const p=await post('ai-workflows',{...data,...(old?{id:old.id,revision:old.revision}:{})});await refresh();options(p.id);editor();$('wf-status').textContent='Profil tersimpan.';});
 $('wf-delete').onclick=run('wf-status',async()=>{const old=profiles.find(p=>p.id===v('wf-select'));if(!old||!confirm('Hapus profil? Snapshot proyek dan tugas tetap ada.'))return;await post('ai-workflows/delete',{id:old.id,revision:old.revision});await refresh();$('wf-status').textContent='Profil dihapus.';});
 document.addEventListener('studio:view',e=>{if(!loaded||['settings','ai','novel-studio','book-studio'].includes(e.detail))refresh().catch(()=>{});});refresh().catch(()=>{});
})();
