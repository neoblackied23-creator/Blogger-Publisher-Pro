'use strict';
(()=>{
 const msg=t=>$('np-message').textContent=t;
 let accounts=[];
 async function refresh(){
  const [r,a]=await Promise.all([api('studio/native-publish'),api('studio/articles')]);
  const sel=$('np-article'),current=sel.value;
  sel.replaceChildren(new Option('Pilih artikel',''),...a.articles.filter(x=>x.remoteStatus==='published'&&x.remoteUrl).map(x=>new Option(x.title,x.id)));
  if([...sel.options].some(x=>x.value===current))sel.value=current;
  const rows=r.history.map(x=>{const tr=node('tr');tr.append(node('td',x.title),node('td',x.accountName+' · '+x.platform),node('td',x.status==='published'?'Terbit · ID diterima':'Tidak pasti · periksa akun'),node('td',x.remoteId||'—'));return tr;});
  $('np-history').replaceChildren(...rows);if(!rows.length)emptyTable($('np-history'),4,'Belum ada publikasi.');
  await preview();
 }
 async function preview(){
  const sel=$('np-account'),current=sel.value,id=$('np-article').value;
  accounts=[];sel.replaceChildren(new Option('Pilih akun',''));fill();
  if(!id)return;
  const r=await api('studio/native-publish/preview?articleId='+encodeURIComponent(id));
  if($('np-article').value!==id)return;
  accounts=r.accounts.filter(a=>a.access==='publish-enabled'&&!a.expired);
  sel.replaceChildren(new Option('Pilih akun',''),...accounts.map(x=>new Option(x.name+' · '+x.platform,x.id)));
  if(accounts.some(x=>x.id===current))sel.value=current;fill();
 }
 function fill(){
  const c=accounts.find(x=>x.id===$('np-account').value);
  $('np-caption').value=c?.caption||'';$('np-image').value=c?.imageUrl||'';$('np-image-label').hidden=!c?.requiresImage;$('np-image').required=!!c?.requiresImage;
 }
 const handle=fn=>async e=>{e?.preventDefault();try{await fn();}catch(e){msg(e.message);}};
 $('np-account').addEventListener('change',fill);
 $('np-article').addEventListener('change',handle(preview));
 $('np-refresh').addEventListener('click',handle(refresh));
 document.addEventListener('studio:view',e=>{if(e.detail==='social')refresh().catch(e=>msg(e.message));});
 $('np-form').addEventListener('submit',handle(async()=>{
  const account=accounts.find(x=>x.id===$('np-account').value);
  if(!account)throw Error('Pilih akun dengan izin publikasi.');
  if(!confirm('Publikasikan sekarang ke '+account.name+' ('+account.platform+')?'))return;
  $('np-send').disabled=true;
  try{const r=await api('studio/native-publish',{method:'POST',body:JSON.stringify({articleId:$('np-article').value,accountId:account.id,caption:$('np-caption').value,imageUrl:$('np-image').value,confirm:true})});msg('Provider menerima publikasi: '+r.remoteId);}
  finally{$('np-send').disabled=false;await refresh();}
 }));
})();
