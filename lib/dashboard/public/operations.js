'use strict';
(()=>{
 const el=id=>document.getElementById('ops-'+id), op='studio/operations/';
 let accounts=[];
 const output=x=>el('output').textContent=typeof x==='string'?x:JSON.stringify(x,null,2);
 function blogs(){const a=accounts.find(x=>x.accountId===el('account').value);el('blog').replaceChildren(new Option('Pilih blog',''),...(a?.blogs||[]).map(b=>new Option(b.name,String(b.blogId))));}
 function fill(a){accounts=a;const old=el('account').value;el('account').replaceChildren(new Option('Pilih akun',''),...a.map(x=>new Option(x.accountId,x.accountId)));if(a.some(x=>x.accountId===old))el('account').value=old;blogs();}
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 el('account').addEventListener('change',blogs);
 const target=()=>({accountId:el('account').value,blogId:el('blog').value,articleId:el('article').value.trim()});
 const post=(p,body)=>api(op+p,{method:'POST',body:JSON.stringify(body)});
 const run=(id,fn)=>el(id).addEventListener('click',async()=>{el(id).disabled=true;output('Memeriksa…');try{output(await fn());}catch(e){output(e.message);}finally{el(id).disabled=false;}});
 run('health',()=>api(op+'health'));run('integrity',()=>api(op+'storage-integrity'));run('report',()=>api(op+'report?days='+el('days').value));
 run('connect',()=>post('connection',target()));run('dry',()=>post('dry-run',{...target(),mode:'published'}));run('seo',()=>post('seo',target()));
 run('queue',()=>api(op+'queue-recovery?'+new URLSearchParams(target())));
 run('release',()=>confirm('Lepas artikel ini dari antrean tertahan? Jadwal aktif dapat menerbitkan artikel ini.')?post('release',{...target(),confirm:true}):'Dibatalkan.');
 el('export').addEventListener('click',()=>{location.href='/dashboard/api/'+op+'report.csv?days='+el('days').value;});
})();
