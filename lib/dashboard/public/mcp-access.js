'use strict';
(()=>{
 const el=id=>document.getElementById('mcp-access-'+id);
 let accounts=[],legacy=true;
 const msg=x=>el('status').textContent=x;
 const clearSecret=()=>{el('secret').value='';el('secret-field').hidden=true;};
 function blogs(){const old=el('blog').value;el('blog').replaceChildren(new Option('Pilih blog',''),...(accounts.find(a=>a.accountId===el('account').value)?.blogs||[]).map(b=>new Option(b.name,String(b.blogId))));if([...el('blog').options].some(o=>o.value===old))el('blog').value=old;}
 document.addEventListener('studio:accounts',e=>{accounts=e.detail;const old=el('account').value;el('account').replaceChildren(new Option('Pilih akun',''),...accounts.map(a=>new Option(a.email||a.accountId,a.accountId)));if(accounts.some(a=>a.accountId===old))el('account').value=old;blogs();});
 el('account').addEventListener('change',blogs);
 el('profile').addEventListener('change',()=>{el('account-field').hidden=el('blog-field').hidden=!el('profile').value.startsWith('blog-');});
 async function refresh(){const d=await api('mcp-access');legacy=d.legacyEnabled;el('legacy').textContent=legacy?'Nonaktifkan key lama (MCP)':'Aktifkan key lama (MCP)';el('list').replaceChildren();for(const k of d.keys){const row=document.createElement('p');row.textContent=k.label+' · '+k.profile+(k.blogId?' · Blog '+k.blogId:'')+' · '+(k.active?'Aktif':'Tidak aktif')+(k.expiresAt?' · Hingga '+new Date(k.expiresAt).toLocaleDateString():'')+(k.lastUsedAt?' · Terakhir digunakan '+new Date(k.lastUsedAt).toLocaleString():'');if(k.active){const b=document.createElement('button');b.type='button';b.textContent='Cabut akses';b.addEventListener('click',()=>{if(confirm('Cabut akses '+k.label+'?'))change('revoke',{id:k.id});});row.append(' ',b);}el('list').append(row);}if(!d.keys.length)el('list').textContent='Belum ada key khusus.';}
 async function change(action,body){clearSecret();const password=el('password').value;el('password').value='';try{const result=await api('mcp-access/'+action,{method:'POST',body:JSON.stringify({...body,password})});if(result.key){el('secret').value=result.key;el('secret-field').hidden=false;el('secret').select();}msg('Pengaturan akses berhasil disimpan.');await refresh();}catch(e){msg(e.message);}}
 el('issue').addEventListener('click',()=>{const profile=el('profile').value,days=el('days').value;change('issue',{label:el('label').value,profile,...(profile.startsWith('blog-')?{accountId:el('account').value,blogId:el('blog').value}:{}),...(days?{days:Number(days)}:{})});});
 el('refresh').addEventListener('click',()=>{clearSecret();refresh().catch(e=>msg(e.message));});
 el('legacy').addEventListener('click',()=>{if(confirm(legacy?'Koneksi Muse/Codex yang memakai key lama akan berhenti untuk MCP. Lanjutkan?':'Aktifkan kembali key lama untuk MCP?'))change('legacy',{enabled:!legacy});});
 document.getElementById('logout').addEventListener('click',()=>{clearSecret();el('password').value='';});
 document.addEventListener('studio:view',e=>{clearSecret();el('password').value='';if(e.detail==='settings')refresh().catch(e=>msg(e.message));});
})();
