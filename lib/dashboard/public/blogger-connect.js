'use strict';
(()=>{
 const el=id=>document.getElementById('google-blog-'+id),base='blogger-connect/';
 const post=(p,v)=>api(base+p,{method:'POST',body:JSON.stringify(v)});
 const say=x=>el('message').textContent=x;
 const options=()=>[...el('options').querySelectorAll('input[type=checkbox]')];
 async function settings(){
  const c=await api(base+'config');el('origin').value=c.origin||location.origin;el('client').value=c.clientId||'';el('secret').value='';updateUri();el('config').hidden=false;
 }
 function updateUri(){el('redirect').textContent=el('origin').value.replace(/\/$/,'')+'/dashboard/oauth/blogger/callback';}
 async function preview(){
  const x=await api(base+'preview');el('preview').hidden=!x.pending;if(!x.pending)return;
  el('email').textContent=x.email;el('options').replaceChildren();
  for(const blog of x.blogs){const l=document.createElement('label');l.className='checkline';const c=document.createElement('input');c.type='checkbox';c.value=blog.blogId;c.checked=blog.selected;c.disabled=blog.selected;l.append(c,document.createTextNode(blog.name+' — '+blog.url+(blog.selected?' (sudah ditambahkan)':'')));el('options').append(l);}
  if(!x.blogs.length)say('Akun ini tidak memiliki blog yang dapat dikelola.');
  else say('Pilih blog yang ingin dimasukkan ke aplikasi. Blog lama tetap terdaftar.');
  el('save').disabled=!x.blogs.length;
 }
 const action=(id,fn)=>el(id).addEventListener('click',async()=>{try{await fn();}catch(e){say(e.message);}});
 action('settings',settings);el('origin').addEventListener('input',updateUri);
 el('config-form').addEventListener('submit',async e=>{e.preventDefault();try{await post('config',{origin:el('origin').value,clientId:el('client').value,clientSecret:el('secret').value});el('secret').value='';say('Pengaturan tersimpan. Pastikan redirect URI sama di Google Cloud.');el('config').hidden=true;}catch(e){say(e.message);}});
 action('start',async()=>{const c=await api(base+'config');if(!c.configured||c.origin!==location.origin){await settings();say('Konfigurasikan Google OAuth Web untuk origin dashboard ini dulu.');return;}const r=await post('start',{}),url=new URL(r.authUrl);if(url.origin!=='https://accounts.google.com')throw Error('URL Google tidak valid.');location.assign(url.href);});
 action('all',()=>{options().forEach(x=>x.checked=true);});
 action('save',async()=>{const blogIds=options().filter(x=>x.checked).map(x=>x.value);if(!blogIds.length){say('Pilih minimal satu blog.');return;}el('save').disabled=true;try{const r=await post('save',{blogIds});el('preview').hidden=true;el('options').replaceChildren();await refresh();say(r.blogs.length+' blog terhubung untuk '+r.email+'.');}finally{el('save').disabled=false;}});
 action('cancel',async()=>{await post('cancel',{});el('preview').hidden=true;el('options').replaceChildren();say('Pemilihan dibatalkan.');});
 document.addEventListener('studio:view',e=>{if(e.detail==='blogs')preview().catch(e=>say(e.message));});
 let resumed=false;document.addEventListener('studio:accounts',()=>{if(!resumed&&new URLSearchParams(location.search).get('blogger')==='select'){resumed=true;history.replaceState(null,'',location.pathname);selectView('blogs');preview().catch(e=>say(e.message));}});
})();
