'use strict';
(()=>{
 const $=k=>document.getElementById('af-'+k),fields=['textAlign','imageAlign','spacing','lineHeight'],flags=['responsiveImages','responsiveTables'];
 const target=()=>$('target').value?JSON.parse($('target').value):{};
 let seq=0,ready=false;
 function controls(b){ready=b;for(const k of [...fields,...flags,'save'])$(k).disabled=!b;$('inherit').disabled=!b||!$('target').value;}
 function show(r){for(const k of fields)$(k).value=r.format[k];for(const k of flags)$(k).checked=r.format[k];$('status').textContent=r.scope==='global'?'Format default global.':r.inherited?'Blog mengikuti default global.':'Format khusus blog.';controls(true);}
 async function load(){const n=++seq;controls(false);$('status').textContent='Memuat format…';try{const r=await api('studio/article-format?'+new URLSearchParams(target()));if(n===seq)show(r);}catch(e){if(n===seq)$('status').textContent=e.message;}}
 async function save(inherit){if(!ready)return;const n=++seq,scope=target(),format=Object.fromEntries([...fields.map(k=>[k,$(k).value]),...flags.map(k=>[k,$(k).checked])]);controls(false);try{const r=await api('studio/article-format',{method:'POST',body:JSON.stringify({...scope,...(inherit?{inherit:true}:{format})})});if(n===seq){show(r);$('status').textContent+=' Tersimpan; artikel lama tidak berubah otomatis.';}}catch(e){if(n===seq){controls(true);$('status').textContent=e.message;}}}
 function fill(accounts){const sel=$('target'),old=sel.value;sel.replaceChildren(new Option('Semua blog (global)',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:b.blogId})))));if([...sel.options].some(o=>o.value===old))sel.value=old;else{controls(false);if(!$('form').closest('.view').hidden)load();}}
 $('target').onchange=load;$('reload').onclick=load;$('form').onsubmit=e=>{e.preventDefault();save(false);};$('inherit').onclick=()=>save(true);
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);document.addEventListener('studio:view',e=>{if(e.detail==='settings')load();});controls(false);
})();
