'use strict';
(()=>{
 const $=id=>document.getElementById(id),v=id=>$(id).value,set=(id,x)=>$(id).value=x??'',msg=t=>$('sp-msg').textContent=t;
 const get=p=>api('studio/super-pages'+p),post=(p,b)=>api('studio/super-pages/'+p,{method:'POST',body:JSON.stringify(b)});
 const target=()=>{try{return JSON.parse(v('sp-target'));}catch{throw Error('Pilih akun / blog terlebih dahulu.');}};
 const names={text:'Teks',product:'Produk',cta:'Tombol CTA',link:'Tautan',image:'Gambar',faq:'FAQ'};
 let current=null,blocks=[],assets=[],revision=0,request=0,dirty=false;
 const run=fn=>async e=>{e?.preventDefault();const b=e?.submitter||e?.currentTarget;if(b?.tagName==='BUTTON')b.disabled=true;try{await fn(e);}catch(err){msg(err.message);}finally{if(b?.tagName==='BUTTON')b.disabled=false;buttons();}};
 function buttons(){$('sp-delete').disabled=!current||current.status==='uncertain';$('sp-copy').disabled=!current;$('sp-publish').disabled=!current||dirty||current.status==='uncertain'||current.remoteStatus==='DRAFT';$('sp-sync').disabled=!current||dirty||!(current.remoteId||current.status==='uncertain');$('sp-remote').disabled=!!current?.remoteId;}
 function changed(){dirty=true;revision++;buttons();}
 function assetOptions(sel,id,required=false){sel.replaceChildren(new Option(required?'Pilih gambar':'Tanpa gambar',''),...assets.map(a=>new Option(a.title,a.id)));if(id&&![...sel.options].some(o=>o.value===id))sel.append(new Option('Aset tersimpan (snapshot)',id));sel.value=id||'';}
 function fill(accounts){const sel=$('sp-target'),old=sel.value;sel.replaceChildren(new Option('Pilih akun / blog',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:b.blogId})))));if([...sel.options].some(o=>o.value===old))sel.value=old;else if(old){assets=[];reset();$('sp-select').replaceChildren(new Option('Halaman baru',''));}}
 document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);
 function field(box,b,key,label,{type='text',max,required=false}={}){
  const l=node('label',label),el=node(type==='textarea'?'textarea':type==='asset'?'select':'input');
  if(type==='asset')assetOptions(el,b[key],required);else{if(type!=='textarea')el.type=type;else el.rows=3;if(max)el.maxLength=max;el.value=b[key]??'';}
  el.required=required;el.addEventListener('input',()=>{b[key]=el.value;changed();});el.addEventListener('change',()=>{b[key]=el.value;});l.append(el);box.append(l);return el;
 }
 function action(label,fn,disabled=false){const b=node('button',label,'secondary');b.type='button';b.disabled=disabled;b.addEventListener('click',fn);return b;}
 function renderBlocks(){const list=$('sp-blocks');list.replaceChildren();
 if(!blocks.length){list.append(node('p','Tambahkan blok sesuai kebutuhan halaman.','hint'));return;}
 blocks.forEach((b,i)=>{const panel=node('div',undefined,'sp-block'),head=node('div',undefined,'panel-head'),actions=node('div',undefined,'studio-actions');head.append(node('strong',names[b.type]));
 const move=step=>{const j=i+step;[blocks[i],blocks[j]]=[blocks[j],blocks[i]];changed();renderBlocks();};
 actions.append(action('↑',()=>move(-1),i===0),action('↓',()=>move(1),i===blocks.length-1),action('Hapus',()=>{blocks.splice(i,1);changed();renderBlocks();}));head.append(actions);panel.append(head);
 const box=node('div',undefined,'studio-form');
 if(['text','faq','product','image'].includes(b.type))field(box,b,'heading',b.type==='faq'?'Pertanyaan':b.type==='product'?'Nama produk':'Judul bagian',{max:150,required:['faq','product'].includes(b.type)});
 if(['text','faq','product','image','cta','link'].includes(b.type))field(box,b,'text',b.type==='faq'?'Jawaban':b.type==='product'?'Deskripsi produk':b.type==='image'?'Caption':'Isi / keterangan',{type:'textarea',max:{text:4000,faq:2000,product:1000,image:500,cta:600,link:600}[b.type],required:['text','faq'].includes(b.type)});
 if(['product','image'].includes(b.type))field(box,b,'assetId','Gambar Media Hub',{type:'asset',required:b.type==='image'});
 if(b.type==='product')field(box,b,'price','Harga (opsional)',{max:80});
 if(['cta','link','product'].includes(b.type)){field(box,b,'label','Label tombol',{max:100,required:true});field(box,b,'url','URL tujuan HTTPS',{type:'url',max:2048,required:true});
 const l=node('label',undefined,'checkline'),c=node('input');c.type='checkbox';c.checked=b.affiliate===true;c.addEventListener('change',()=>{b.affiliate=c.checked;changed();});l.append(c,document.createTextNode('Tautan afiliasi'));box.append(l);}
 panel.append(box);list.append(panel);});
 }
 function newBlock(type){return{type,...(['product','cta','link'].includes(type)?{affiliate:type==='product',label:type==='product'?'Lihat produk':type==='cta'?'Baca selengkapnya':'Kunjungi tautan',url:''}:{} )};}
 function reset(){current=null;blocks=[];dirty=false;revision++;for(const k of ['title','headline','intro','brand','footer','select','remote'])set('sp-'+k,'');set('sp-layout','landing');set('sp-theme','clean');assetOptions($('sp-hero'),'');$('sp-show-images').checked=false;renderBlocks();renderStatus();showPreview();}
 function showPreview(){const frame=$('sp-preview');$('sp-html').hidden=true;if(!current){frame.removeAttribute('src');frame.hidden=true;return;}frame.hidden=false;frame.src='/dashboard/api/studio/super-pages/preview?'+new URLSearchParams({...target(),id:current.id,showImages:$('sp-show-images').checked?'1':'0',v:current.updatedAt});}
 function renderStatus(){const el=$('sp-status');el.replaceChildren(document.createTextNode(current?'Status lokal: '+current.status+(current.remoteStatus?' · Remote: '+current.remoteStatus:''):'Simpan draft untuk melanjutkan.'));
 if(current?.remoteUrl){const a=node('a','Buka halaman Blogger','sp-remote-link');a.href=current.remoteUrl;a.target='_blank';a.rel='noopener noreferrer';el.append(a);}set('sp-remote',current?.remoteId||'');buttons();}
 function populate(p){current=p;dirty=false;revision++;for(const k of ['title','headline','intro','brand','footer','layout','theme'])set('sp-'+k,p[k]);set('sp-select',p.id);assetOptions($('sp-hero'),p.hero?.assetId);blocks=p.blocks.map(b=>{const {image,...r}=b;return{...r,...(image?{assetId:image.assetId}:{})};});renderBlocks();renderStatus();showPreview();}
 async function load(id){const t=v('sp-target'),stamp=++request;if(!id){reset();return;}const p=await get('/detail?'+new URLSearchParams({...target(),id}));if(t===v('sp-target')&&stamp===request)populate(p);}
 async function list(preferred,reload=true){const t=v('sp-target'),stamp=++request;if(!t)return;const r=await get('?'+new URLSearchParams(target()));if(t!==v('sp-target')||stamp!==request)return;$('sp-select').replaceChildren(new Option('Halaman baru',''),...r.pages.map(p=>new Option(p.title+' · '+p.status,p.id)));if(r.pages.some(p=>p.id===preferred)){set('sp-select',preferred);if(reload)await load(preferred);}}
 async function gallery(){const t=v('sp-target');if(!t)return;const r=await api('studio/media?'+new URLSearchParams(target()));if(t!==v('sp-target'))return;assets=r.assets;assetOptions($('sp-hero'),v('sp-hero'));renderBlocks();}
 $('sp-target').addEventListener('change',run(async()=>{assets=[];reset();$('sp-select').replaceChildren(new Option('Halaman baru',''));await Promise.all([list(),gallery()]);}));
 $('sp-select').addEventListener('change',run(async()=>{const id=v('sp-select');if(dirty&&!confirm('Abaikan perubahan belum disimpan?')){set('sp-select',current?.id||'');return;}await load(id);}));
 $('sp-new').addEventListener('click',()=>{if(!dirty||confirm('Abaikan perubahan belum disimpan?'))reset();});
 $('sp-refresh').addEventListener('click',run(async()=>{if(dirty&&!confirm('Abaikan perubahan belum disimpan?'))return;if(!current)reset();await Promise.all([list(current?.id),gallery()]);}));
 for(const id of ['sp-title','sp-headline','sp-intro','sp-brand','sp-footer','sp-layout','sp-theme','sp-hero'])$(id).addEventListener('input',changed);
 $('sp-add').addEventListener('click',()=>{if(blocks.length>=50){msg('Maksimal 50 blok.');return;}blocks.push(newBlock(v('sp-block-type')));changed();renderBlocks();});
 $('sp-starter').addEventListener('click',()=>{if(blocks.length&&!confirm('Ganti semua blok di editor dengan template awal?'))return;blocks=(v('sp-layout')==='affiliate'?['text','product','product','faq']:v('sp-layout')==='links'?['link','link','link']:['text','cta','faq']).map(newBlock);changed();renderBlocks();msg('Isi blok dengan informasi dan tautan yang sebenarnya, lalu simpan.');});
 $('sp-form').addEventListener('submit',run(async()=>{const t=target(),stamp=++revision,content=blocks.map(b=>({...b})),p=await post('save',{...t,...(current?{id:current.id}:{}),title:v('sp-title'),headline:v('sp-headline')||v('sp-title'),intro:v('sp-intro'),brand:v('sp-brand'),footer:v('sp-footer'),layout:v('sp-layout'),theme:v('sp-theme'),heroAssetId:v('sp-hero'),blocks:content});if(stamp!==revision)return;populate(p);await list(p.id,false);msg('Draft lokal tersimpan.');}));
 $('sp-delete').addEventListener('click',run(async()=>{if(!current||!confirm('Hapus draft lokal saja? Halaman remote tidak dihapus.'))return;const stamp=++revision;await post('delete',{...target(),id:current.id});if(stamp!==revision)return;reset();await list();msg('Draft lokal dihapus.');}));
 $('sp-desktop').addEventListener('click',()=>$('sp-preview').classList.remove('mobile'));$('sp-mobile').addEventListener('click',()=>$('sp-preview').classList.add('mobile'));$('sp-show-images').addEventListener('change',showPreview);
 $('sp-copy').addEventListener('click',run(async()=>{if(!current)throw Error('Simpan draft.');const stamp=revision,r=await get('/html?'+new URLSearchParams({...target(),id:current.id}));if(stamp!==revision)return;set('sp-html',r.html);try{await navigator.clipboard.writeText(r.html);msg('HTML draft tersimpan disalin.');}catch{$('sp-html').hidden=false;$('sp-html').focus();$('sp-html').select();msg('Salin HTML terpilih secara manual.');}}));
 $('sp-publish').addEventListener('click',run(async()=>{if(!current||dirty)throw Error('Simpan draft terlebih dahulu.');if(!confirm('Publikasikan halaman Blogger? Jika sudah memiliki ID, halaman yang sama diperbarui.'))return;const id=current.id,stamp=++revision;try{const p=await post('publish',{...target(),id,confirm:true});if(stamp!==revision)return;populate(p);await list(p.id,false);msg('Hasil Blogger: '+p.status);}catch(e){if(stamp===revision)await load(id);throw e;}}));
 $('sp-sync').addEventListener('click',run(async()=>{if(!current||dirty)throw Error('Simpan draft terlebih dahulu.');const id=current.id,pageId=v('sp-remote'),recover=!current.remoteId;if(recover&&(!pageId||!confirm('Hubungkan ID halaman yang sudah Anda periksa di Blogger?')))return;const stamp=++revision,p=await post('sync',{...target(),id,pageId,confirm:recover});if(stamp!==revision)return;populate(p);await list(p.id,false);msg('Status Blogger disinkronkan: '+p.status);}));
 document.addEventListener('studio:view',e=>{if(e.detail==='super-page'&&v('sp-target')&&!dirty)run(()=>list(current?.id))();});reset();
})();
