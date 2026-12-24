'use strict';
(()=>{
 const op='studio/social-calendar',msg=t=>$('cal-message').textContent=t;
 const wib=7*3600000,localIso=value=>new Date(new Date(value).getTime()+wib).toISOString(),today=()=>localIso(Date.now()).slice(0,10);
 let month=today().slice(0,7),day='',entries=[],accounts=[],epoch=0,previewEpoch=0;
 const fmt=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
 const statuses={scheduled:'Terjadwal',sending:'Mengirim',published:'Terbit · ID diterima',uncertain:'Hasil belum pasti',failed:'Validasi gagal',missed:'Terlewat',cancelled:'Dibatalkan','remote-scheduled':'Terjadwal di Postiz',ready:'Siap berbagi manual','reported-shared':'Dilaporkan dibagikan'};
 const dateKey=t=>localIso(t).slice(0,10);
 const post=(suffix,body)=>api(op+suffix,{method:'POST',body:JSON.stringify(body)});
 function render(){
  const [y,m]=month.split('-').map(Number),first=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(y,m,0)).getUTCDate();
  $('cal-month').textContent=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(y,m-1,1)));
  const grid=$('cal-grid');grid.replaceChildren(...['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(t=>node('div',t,'calendar-label')));
  for(let i=0;i<first;i++)grid.append(node('div',undefined,'calendar-blank'));
  for(let d=1;d<=days;d++){
   const key=month+'-'+String(d).padStart(2,'0'),count=entries.filter(x=>dateKey(x.scheduledAt)===key).length;
   const btn=node('button',undefined,'calendar-day'+(key===day?' selected':'')+(key===today()?' today':''));btn.type='button';btn.append(node('strong',d));if(count)btn.append(node('small',count+' jadwal'));
   btn.setAttribute('aria-label',key+', '+count+' jadwal');btn.setAttribute('aria-pressed',String(key===day));
   btn.addEventListener('click',()=>{day=key;const t=key+'T09:00';$('cal-time').value=t;render();});grid.append(btn);
  }
  $('cal-day-title').textContent=day?'Jadwal '+day:'Jadwal bulan ini';
  const rows=entries.filter(x=>!day||dateKey(x.scheduledAt)===day).map(x=>{
   const tr=node('tr'),detail=node('td'),status=node('td'),action=node('td');
   detail.append(node('strong',x.title),node('p',x.accountName+' · '+x.platform));
   status.append(node('strong',statuses[x.status]||x.status));if(x.reason)status.append(node('p',x.reason));if(x.remoteId)status.append(node('small','ID: '+x.remoteId));
   if(x.source==='manual'&&x.status==='scheduled')status.replaceChildren(node('strong','Terjadwal manual'));
   if(x.canChange){const cancel=node('button','Batalkan','secondary');cancel.type='button';cancel.addEventListener('click',handle(async()=>{if(!confirm('Batalkan jadwal ini?'))return;await post('/'+x.id+'/change',{action:'cancel',confirm:true});await load();}));const move=node('button','Jadwal ulang','secondary');move.type='button';move.addEventListener('click',handle(async()=>{const value=prompt('Waktu baru WIB (YYYY-MM-DDTHH:mm)',localIso(x.scheduledAt).slice(0,16));if(value===null)return;await post('/'+x.id+'/change',{action:'reschedule',scheduledAt:toUTC(value),confirm:true});await load();}));action.append(move,cancel);}
   else if(x.source!=='native')action.append(node('span',x.source==='postiz'?'Kelola di Postiz':'Kelola di Social Publisher'));
   tr.append(node('td',fmt.format(new Date(x.scheduledAt))),detail,status,action);return tr;
  });$('cal-entries').replaceChildren(...rows);if(!rows.length)emptyTable($('cal-entries'),4,'Tidak ada jadwal.');
 }
 function toUTC(value){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw Error('Waktu WIB tidak valid.');const t=new Date(value+'+07:00');if(!Number.isFinite(t.getTime())||localIso(t).slice(0,16)!==value)throw Error('Waktu WIB tidak valid.');return t.toISOString();}
 async function load(){
  const ticket=++epoch,r=await api(op+'?month='+encodeURIComponent(month));if(ticket!==epoch)return;
  entries=r.entries;render();
 }
 async function articles(){
  const r=await api('studio/articles'),sel=$('cal-article'),old=sel.value;
  sel.replaceChildren(new Option('Pilih artikel',''),...r.articles.filter(x=>x.remoteStatus==='published'&&x.remoteUrl&&x.status!=='uncertain').map(x=>new Option(x.title+' · '+x.accountId+' / '+x.blogId,x.id)));
  if([...sel.options].some(x=>x.value===old))sel.value=old;else await preview();
 }
 async function preview(){
  const id=$('cal-article').value,sel=$('cal-account'),old=sel.value,ticket=++previewEpoch;accounts=[];sel.replaceChildren(new Option('Pilih akun',''));fill();
  if(!id)return;const r=await api('studio/native-publish/preview?articleId='+encodeURIComponent(id));if(ticket!==previewEpoch||$('cal-article').value!==id)return;
  accounts=r.accounts.filter(a=>a.access==='publish-enabled'&&!a.expired);sel.replaceChildren(new Option('Pilih akun',''),...accounts.map(a=>new Option(a.name+' · '+a.platform,a.id)));if(accounts.some(a=>a.id===old))sel.value=old;fill();
 }
 function fill(){const a=accounts.find(x=>x.id===$('cal-account').value);$('cal-caption').value=a?.caption||'';$('cal-image').value=a?.imageUrl||'';$('cal-image-label').hidden=!a?.requiresImage;$('cal-image').required=!!a?.requiresImage;}
 function move(delta){const [y,m]=month.split('-').map(Number);month=new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);day='';return load();}
 const handle=fn=>async e=>{e?.preventDefault();try{await fn();}catch(e){msg(e.message);}};
 $('cal-prev').addEventListener('click',handle(()=>move(-1)));$('cal-next').addEventListener('click',handle(()=>move(1)));
 $('cal-today').addEventListener('click',handle(()=>{month=today().slice(0,7);day='';return load();}));$('cal-all').addEventListener('click',()=>{day='';render();});
 $('cal-refresh').addEventListener('click',handle(async()=>{await Promise.all([load(),articles()]);}));
 $('cal-article').addEventListener('change',handle(preview));$('cal-account').addEventListener('change',fill);
 document.addEventListener('studio:view',e=>{if(e.detail==='calendar')Promise.all([load(),articles()]).catch(e=>msg(e.message));});
 $('cal-form').addEventListener('submit',handle(async()=>{
  const a=accounts.find(x=>x.id===$('cal-account').value);if(!a)throw Error('Pilih akun dengan izin publikasi.');
  const scheduledAt=toUTC($('cal-time').value);
  if(!confirm('Jadwalkan publikasi ke '+a.name+' pada '+fmt.format(new Date(scheduledAt))+' WIB?'))return;
  const btn=$('cal-send');btn.disabled=true;
  try{await post('',{articleId:$('cal-article').value,accountId:a.id,caption:$('cal-caption').value,imageUrl:$('cal-image').value,scheduledAt,confirm:true});month=dateKey(scheduledAt).slice(0,7);day=dateKey(scheduledAt);await load();msg('Jadwal native tersimpan.');}
  finally{btn.disabled=false;}
 }));
 setInterval(()=>{if(!$('workspace').hidden&&!$('view-calendar').hidden)load().catch(()=>{});},30000);
})();
