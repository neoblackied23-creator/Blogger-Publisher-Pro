'use strict';
(()=>{
 const op='studio/monitoring',msg=t=>$('mon-message').textContent=t;
 const fmt=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
 const name={scheduled:'Terjadwal native',sending:'Mengirim',published:'Terbit · ID API',uncertain:'Hasil belum pasti',failed:'Gagal validasi',missed:'Terlewat',cancelled:'Dibatalkan','remote-scheduled':'Diterima Postiz (jadwal)','remote-draft':'Diterima Postiz (draft)','manual-scheduled':'Jadwal manual','manual-ready':'Siap dibagikan','manual-shared':'Dilaporkan dibagikan','manual-cancelled':'Manual dibatalkan'};
 let accounts=[],epoch=0;
 function fillBlogs(){const sel=$('mon-blog'),old=sel.value,a=accounts.find(x=>x.accountId===$('mon-account').value);sel.replaceChildren(new Option('Semua blog',''),...(a?.blogs||[]).map(b=>new Option(b.name,String(b.blogId))));if([...sel.options].some(o=>o.value===old))sel.value=old;sel.disabled=!a;}
 function fill(a){accounts=a;const sel=$('mon-account'),old=sel.value;sel.replaceChildren(new Option('Semua akun',''),...a.map(x=>new Option(x.accountId,x.accountId)));if([...sel.options].some(o=>o.value===old))sel.value=old;fillBlogs();}
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 function when(t){return t&&Number.isFinite(Date.parse(t))?fmt.format(new Date(t)):'—';}
 function table(id,rows,n){const body=$(id);body.replaceChildren();if(!rows.length){emptyTable(body,n,'Belum ada data.');return;}for(const cells of rows){const tr=node('tr');for(const v of cells){const td=node('td');if(v instanceof HTMLElement)td.append(v);else td.textContent=v??'—';tr.append(td);}body.append(tr);}}
 const target=r=>r.title+' · '+r.destination+' ('+r.platform+')';
 function reschedule(r){
  const b=node('button','Jadwal ulang','secondary');b.type='button';b.addEventListener('click',async()=>{
   const value=prompt('Masukkan waktu baru WIB (YYYY-MM-DDTHH:mm)',new Date(Date.now()+7*3600000+10*60000).toISOString().slice(0,16));if(value===null)return;
   if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)){msg('Waktu WIB tidak valid.');return;}
   const t=new Date(value+'+07:00');if(!Number.isFinite(t.getTime())||new Date(t.getTime()+7*3600000).toISOString().slice(0,16)!==value){msg('Waktu WIB tidak valid.');return;}
   if(!confirm('Jadwalkan ulang '+r.title+' ke '+r.destination+'?'))return;
   b.disabled=true;try{await api('studio/social-calendar/'+encodeURIComponent(r.id)+'/change',{method:'POST',body:JSON.stringify({action:'reschedule',scheduledAt:t.toISOString(),confirm:true})});msg('Jadwal diperbarui.');await refresh();}catch(e){msg(e.message);}finally{b.disabled=false;}
  });return b;
 }
 function plot(trend){
  const root=$('mon-trend');root.replaceChildren();
  const max=Math.max(1,...trend.map(x=>x.published+x.remoteAccepted+x.manualShared+x.attention));
  for(const d of trend){
   const row=node('div',undefined,'monitoring-day'),label=node('span',d.day.slice(5)),bars=node('div',undefined,'monitoring-bars');
   for(const [key,cls,title] of [['published','native','Native'],['remoteAccepted','remote','Postiz'],['manualShared','manual','Manual'],['attention','attention','Perhatian']]){
    const bar=node('progress',undefined,cls);bar.max=max;bar.value=d[key];bar.setAttribute('aria-label',title+' '+d.day+': '+d[key]);bar.title=title+': '+d[key];bars.append(bar);
   }
   row.append(label,bars,node('span',String(d.published+d.remoteAccepted+d.manualShared+d.attention)));root.append(row);
  }
 }
 async function refresh(){
  const query=new URLSearchParams({days:$('mon-days').value,accountId:$('mon-account').value,blogId:$('mon-blog').value}),ticket=++epoch;
  const r=await api(op+'?'+query);if(ticket!==epoch)return;
  const c=r.counts;$('mon-published').textContent=c.published;$('mon-scheduled').textContent=c.scheduled+c.sending;$('mon-remote').textContent=c['remote-scheduled']+c['remote-draft'];$('mon-attention').textContent=c.uncertain+c.failed+c.missed+c['manual-ready'];
  $('mon-summary').textContent='Ringkasan seluruh catatan pada filter akun/blog. Artikel: '+r.articles.total+' · Terbit Blogger: '+r.articles.published+' · Draft: '+r.articles.draft+' · Manual dilaporkan: '+c['manual-shared']+' · Usulan pending: '+r.proposals.pending+' · Usulan perlu review: '+r.proposals.review;
  $('mon-worker').textContent=r.worker.enabled?'Worker aktif'+(r.worker.busy?' · mengirim':'')+' · tick '+when(r.worker.lastTickAt)+(r.worker.lastErrorAt?' · kesalahan terakhir '+when(r.worker.lastErrorAt):''):'Worker tidak aktif';
  $('mon-mcp').textContent='MCP '+r.filter.days+' hari: '+r.mcp.calls+' · Gagal '+r.mcp.failed;
  $('mon-postiz').textContent=r.postizConfigured?'Postiz dikonfigurasi (belum tes koneksi)':'Postiz belum dikonfigurasi';
  plot(r.trend);$('mon-history-count').textContent='Menampilkan '+r.history.length+' dari '+r.historyTotal+' catatan pada periode; ringkasan dan antrean tidak terbatas periode.';
  table('mon-issues',r.attention.map(x=>[when(x.at),target(x),(name[x.status]||x.status)+(x.reason?' · '+x.reason:''),x.canReschedule?reschedule(x):'Periksa platform / kalender']),4);
  table('mon-upcoming',r.upcoming.map(x=>[when(x.scheduledAt),target(x),name[x.status]||x.status]),3);
  table('mon-history',r.history.map(x=>[when(x.at),target(x),name[x.status]||x.status,x.remoteId||'—']),4);
  table('mon-destinations',r.destinations.map(x=>[x.destination+' · '+x.source,x.total,x.published,x.scheduled,x.attention]),5);
  table('mon-connections',r.connections.map(x=>[x.name,x.platform,x.access,x.expired?'Kedaluwarsa':x.expiresAt?'Kedaluwarsa '+when(new Date(x.expiresAt).toISOString()):'Masa berlaku tidak tercatat']),4);
  table('mon-events',r.events.map(x=>[when(x.at),x.tool||x.action,(x.accountId||'—')+' / '+(x.blogId||'—'),x.status]),4);
 }
 const safe=()=>refresh().catch(e=>msg(e.message));
 $('mon-refresh').addEventListener('click',safe);$('mon-account').addEventListener('change',()=>{fillBlogs();safe();});$('mon-blog').addEventListener('change',safe);$('mon-days').addEventListener('change',safe);
 document.addEventListener('studio:view',e=>{if(e.detail==='analytics')safe();});
 setInterval(()=>{if(!$('workspace').hidden&&!$('view-analytics').hidden)safe();},30000);
})();
