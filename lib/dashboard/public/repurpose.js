'use strict';
(()=>{
 const op='studio/repurpose',msg=t=>$('rp-message').textContent=t;
 const modes={'native/postiz':'Native / Postiz','postiz':'Postiz','native-image':'Native · gambar','manual':'Manual'};
 let draft=null,epoch=0;
 const request=(path,body)=>api(op+path,{method:'POST',body:JSON.stringify(body)});
 function reset(){draft=null;$('rp-variants').replaceChildren();$('rp-save').disabled=true;}
 function options(){return {articleId:$('rp-article').value,style:$('rp-style').value,language:$('rp-language').value,cta:$('rp-cta').value,hashtags:$('rp-tags').value.split(/\s+/).filter(Boolean)};}
 function render(r){
  draft=r;$('rp-variants').replaceChildren();
  for(const v of r.variants){
   const block=node('div',undefined,'panel'),head=node('h3',v.label+' · '+modes[v.route]),area=node('textarea'),counter=node('p',undefined,'hint');
   area.rows=5;area.value=v.caption;area.setAttribute('aria-label','Caption '+v.label);
   const update=()=>{const count=Array.from(area.value).length;counter.textContent=count+' / '+v.limit+' karakter'+(count>v.limit?' · terlalu panjang':'');};
   area.addEventListener('input',update);update();
   const copy=node('button','Salin caption','secondary');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(area.value);msg('Caption disalin.');}catch{prompt('Salin caption:',area.value);}});
   block.append(head,area,counter);
   if(v.requiresImage){
    const label=node('label','URL gambar HTTPS'),img=node('input');img.type='url';img.value=v.imageUrl||'';img.maxLength=2048;label.append(img);block.append(label);v.image=img;
   }
   block.append(copy);$('rp-variants').append(block);v.area=area;
  }
  $('rp-save').disabled=false;
 }
 async function articles(){
  const sel=$('rp-article'),old=sel.value,r=await api('studio/articles');
  sel.replaceChildren(new Option('Pilih artikel',''),...r.articles.filter(x=>x.remoteStatus==='published'&&x.remoteUrl&&x.status!=='uncertain').map(x=>new Option(x.title+' · '+x.accountId+' / '+x.blogId,x.id)));
  if([...sel.options].some(x=>x.value===old))sel.value=old;else if(old){epoch++;reset();}
 }
 async function load(show=true){
  const id=$('rp-article').value,ticket=++epoch;reset();$('rp-image').value='';
  if(!id)return;
  const r=await api(op+'?articleId='+encodeURIComponent(id));
  if(ticket!==epoch||$('rp-article').value!==id)return;
  $('rp-image').value=r.suggestedImage||'';
  if(r.draft){
   const o=r.draft.options;$('rp-style').value=o.style;$('rp-language').value=o.language;$('rp-cta').value=o.cta;$('rp-tags').value=o.tags.join(' ');
   render(r.draft);if(show)msg('Draft tersimpan dimuat. Edit sebelum digunakan.');
  }else if(show)msg('Belum ada draft. Buat variasi caption.');
 }
 const handle=fn=>async e=>{e?.preventDefault();try{await fn();}catch(e){msg(e.message);}};
 $('rp-article').addEventListener('change',handle(()=>load()));
 $('rp-refresh').addEventListener('click',handle(articles));
 $('rp-load').addEventListener('click',handle(async()=>{if(draft&&!confirm('Muat ulang dan abaikan edit yang belum disimpan?'))return;await load();}));
 document.addEventListener('studio:view',e=>{if(e.detail==='social')articles().catch(e=>msg(e.message));});
 $('rp-form').addEventListener('submit',handle(async()=>{
  if(draft&&!confirm('Buat variasi baru dan ganti editor saat ini?'))return;
  const opts=options(),ticket=++epoch;reset();$('rp-generate').disabled=true;
  try{const r=await request('/generate',{...opts,imageUrl:$('rp-image').value});if(ticket!==epoch||$('rp-article').value!==opts.articleId)return;render(r);msg('Variasi siap. Review caption sebelum menyimpan.');}
  finally{$('rp-generate').disabled=false;}
 }));
 $('rp-save').addEventListener('click',handle(async()=>{
  if(!draft||draft.articleId!==$('rp-article').value)throw Error('Pilih artikel dan buat caption.');
  const id=draft.articleId,opts=options(),btn=$('rp-save');btn.disabled=true;
  try{
   const r=await request('/save',{...opts,variants:draft.variants.map(v=>({platform:v.platform,caption:v.area.value,imageUrl:v.image?.value||''}))});
   if($('rp-article').value===id){msg('Draft disimpan. Pilih ulang artikel di publisher untuk memakai caption ini.');}
  }finally{btn.disabled=!draft;}
 }));
})();
