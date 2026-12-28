'use strict';
(()=>{
const $=k=>document.getElementById('mr-'+k),v=k=>$(k).value,set=(k,x)=>$(k).value=x??'',msg=x=>$('message').textContent=x,qs=x=>new URLSearchParams(x),get=(p,q={})=>api('studio/market/'+p+'?'+qs(q)),post=(p,b)=>api('studio/market/'+p,{method:'POST',body:JSON.stringify(b)});
let current=null,busy=false;
const fields=['name','type','language','region','niche','audience','goal','gaps'];
const defs={ideas:['keyword','topic','intent','angle','audience','priority'],comparables:['title','url','observedOn','notes'],observations:['subject','metric','value','source','sourceUrl','region','segment','start','end','currency','notes']};
const encode=arr=>arr.map(x=>String(x??'').replace(/[\\|]/g,m=>'\\'+m).replace(/[\r\n]+/g,' ')).join(' | ');
function split(line){const out=[''];for(let i=0;i<line.length;i++){const c=line[i];if(c==='\\'&&['\\','|'].includes(line[i+1]))out[out.length-1]+=line[++i];else if(c==='|')out.push('');else out[out.length-1]+=c;}return out.map(x=>x.trim());}
function rows(kind){const keys=defs[kind];return v(kind).split(/\r?\n/).filter(x=>x.trim()).map((line,i)=>{const a=split(line);if(a.length>keys.length)throw Error(kind+': kolom berlebih pada baris '+(i+1));const r=Object.fromEntries(keys.map((k,j)=>[k,a[j]??'']));if(kind==='ideas'){r.topic=r.topic||r.keyword;r.intent=r.intent||'unknown';r.priority=r.priority||'medium';}if(kind==='observations'){if(!r.value||!Number.isFinite(Number(r.value)))throw Error('Nilai observasi harus angka. Kosongkan baris untuk data yang tidak tersedia.');r.value=Number(r.value);}return r;});}
function render(d){current=d;for(const k of fields)set(k,d?.[k]??(k==='type'?'article':k==='language'?(window.contentLanguage?.defaultCode||'en'):''));for(const [k,keys] of Object.entries(defs))set(k,(d?.[k]||[]).map(r=>encode(keys.map(x=>r[x]))).join('\n'));$('idea').replaceChildren(new Option('Pilih ide',''),...(d?.ideas||[]).map(x=>new Option(x.topic,x.keyword)));$('output').value='';$('result').textContent='';$('delete').disabled=!d;}
async function load(id){if(!id){render(null);return;}const d=await get('detail',{id});render(d);}
async function refresh(id=v('select')){const list=await get('list');$('select').replaceChildren(new Option('Riset baru',''),...list.map(x=>new Option(x.name+' · '+x.type+' · '+x.ideaCount+' ide',x.id)));const valid=list.some(x=>x.id===id)?id:'';set('select',valid);await load(valid);}
const scope=()=>{if(!current)throw Error('Simpan atau pilih riset dahulu.');return{id:current.id,revision:current.revision};};
const choice=()=>{if(!v('idea'))throw Error('Pilih ide.');return{...scope(),keyword:v('idea')};};
const blog=()=>{if(!v('target'))throw Error('Pilih blog.');return JSON.parse(v('target'));};
const run=fn=>async()=>{if(busy)return;busy=true;const buttons=[...document.querySelectorAll('#view-market-research button')];buttons.forEach(b=>b.disabled=true);$('select').disabled=true;try{await fn();}catch(e){msg(e.message);}finally{busy=false;buttons.forEach(b=>b.disabled=false);$('delete').disabled=!current;$('select').disabled=false;}};
function output(x){$('result').textContent=JSON.stringify(x,null,2);}
$('select').onchange=run(()=>load(v('select')));$('refresh').onclick=run(()=>refresh());
$('save').onclick=run(async()=>{const values=Object.fromEntries(fields.map(k=>[k,v(k)]));const d=await post('save',{...values,...(current?scope():{}),...Object.fromEntries(Object.keys(defs).map(k=>[k,rows(k)]))});await refresh(d.id);msg('Riset tersimpan.');});
$('delete').onclick=run(async()=>{if(!confirm('Hapus riset ini? Proyek / artikel yang dibuat tetap ada.'))return;await post('delete',scope());await refresh('');msg('Riset dihapus.');});
$('prompt').onclick=run(async()=>{const r=await get('prompt',scope());set('output',r.prompt);msg('Salin prompt untuk Muse. Simpan observasi hanya jika sumber tersedia.');});
$('report').onclick=run(async()=>{set('output',JSON.stringify(await get('report',scope()),null,2));msg('Laporan berdasarkan observasi tersimpan, bukan riset live.');});
$('brief').onclick=run(async()=>output(await post('brief',choice())));
$('project').onclick=run(async()=>{const a=choice();if(!confirm('Buat proyek buku/novel baru dari ide ini? Tidak memanggil AI.'))return;const r=await post('project',{...a,author:v('author'),confirm:true});output({projectId:r.id,title:r.title,type:r.type,language:r.language});msg('Proyek baru tersedia di '+(r.type==='book'?'Book':'Novel')+' Studio.');});
$('bank').onclick=run(async()=>{const a=scope(),t=blog();if(!confirm('Buat bank keyword baru di blog terpilih? Semua ide tersimpan akan disalin.'))return;const r=await post('bank',{...a,...t,confirm:true});output({bankId:r.id,name:r.name,count:r.rows.length});msg('Bank tersedia di Keyword Research.');});
$('dossier').onclick=run(async()=>{const a=choice(),t=blog();if(!confirm('Buat dossier artikel baru? Tidak memanggil AI.'))return;const r=await post('dossier',{...a,...t,confirm:true});output({id:r.id,topic:r.topic,keywords:r.keywords});msg('Dossier tersedia di SEO & Riset dan AI Writer.');});
function fill(accounts){const old=v('target');$('target').replaceChildren(new Option('Pilih blog',''),...accounts.filter(a=>a.authorized).flatMap(a=>a.blogs.map(b=>new Option(a.accountId+' / '+b.name,JSON.stringify({accountId:a.accountId,blogId:String(b.blogId)})))));if([...$('target').options].some(o=>o.value===old))set('target',old);}
document.addEventListener('studio:accounts',e=>fill(e.detail));if(data?.accounts)fill(data.accounts);document.addEventListener('studio:view',e=>{if(e.detail==='market-research')run(()=>refresh())();});document.addEventListener('content:language',()=>{if(!current)set('language',window.contentLanguage?.defaultCode||'en');});render(null);
})();
