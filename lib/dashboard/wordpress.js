'use strict';
const crypto=require('node:crypto'),https=require('node:https'),dns=require('node:dns').promises,net=require('node:net');
const s=require('./studio'),p=require('./providers'),editorial=require('./editorial');
const SITES='wordpress-sites',WORK='wordpress-work',DAY=86400000,LEASE=30*60000,GRACE=15*60000;
const providers=['muse','gemini','openai','anthropic','custom'],modes=['local','draft','published'];
const stamp=(t=Date.now())=>new Date(t).toISOString(),uid=()=>crypto.randomUUID(),sites=()=>s.read(SITES,[]),all=()=>s.read(WORK,[]);
const positive=(v,label)=>{if(!Number.isSafeInteger(v)||v<1)s.fail(label+' tidak valid.');return v;};
const clip=(v,max=250)=>typeof v==='string'?v.slice(0,max):'';
const safeSite=({password,username,...x})=>({...x,hasPassword:!!password});
const safeJob=({leaseToken,prompt,body,...x})=>({...x,hasBody:!!body});
function normalizeSite(value){
 let u;try{u=new URL(s.text(value,1000,'URL website',true));}catch{s.fail('URL website tidak valid.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||net.isIP(u.hostname)||!u.hostname.includes('.')||/\.(localhost|local|internal|test|invalid)$/i.test(u.hostname)||!/^[a-z0-9.-]+$/i.test(u.hostname)||!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(u.pathname)||/\/(?:wp-json|wp-admin|wp-login\.php)(?:\/|$)/i.test(u.pathname))s.fail('Masukkan URL instalasi WordPress HTTPS publik, bukan wp-admin/wp-json.');
 return u.origin+u.pathname.replace(/\/+$/,'');
}
// Pin DNS to a public IPv4 address for the entire TLS request, never follow redirects.
const blocked=new net.BlockList();for(const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]])blocked.addSubnet(ip,bits);
const publicIPv4=ip=>net.isIP(ip)===4&&!blocked.check(ip,'ipv4');
async function transport(url,{method,headers,body}){
 const u=new URL(url),addresses=await dns.lookup(u.hostname,{all:true,family:4});
 if(!addresses.length||addresses.some(x=>!publicIPv4(x.address)))throw Error('Non-public address');
 const address=addresses[0].address;
 return new Promise((resolve,reject)=>{
  const req=https.request(u,{method,headers,agent:false,family:4,autoSelectFamily:false,lookup:(_h,opt,cb)=>opt.all?cb(null,[{address,family:4}]):cb(null,address,4)},res=>{
   let size=0;const chunks=[];res.on('data',b=>{size+=b.length;if(size>3*1024*1024){req.destroy(Error('Response too large'));return;}chunks.push(b);});res.on('error',reject);res.on('end',()=>resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:async()=>JSON.parse(Buffer.concat(chunks).toString('utf8')),headers:{get:n=>res.headers[n.toLowerCase()]}}));
  });const timer=setTimeout(()=>req.destroy(Error('Request timeout')),30000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end(body);
 });
}
function connection(id){const c=sites().find(x=>x.id===id);if(!c?.password)s.fail('Website WordPress belum terhubung.',404);return c;}
async function request(c,path,method='GET',body,fetcher=transport){
 const [route,query]=path.split('?'),params=new URLSearchParams(query||'');
 let url;if(c.plainPermalinks){params.set('rest_route','/wp/v2'+route);url=c.site+'/index.php?'+params;}else url=c.site+'/wp-json/wp/v2'+route+(params.size?'?'+params:'');
 const data=body===undefined?undefined:JSON.stringify(body);let r;
 try{r=await fetcher(url,{method,headers:{Authorization:'Basic '+Buffer.from(c.username+':'+c.password).toString('base64'),Accept:'application/json',...(data?{'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(data))}:{})},body:data,redirect:'error',signal:AbortSignal.timeout(30000)});}catch{s.fail('WordPress tidak dapat dihubungi. Hasil write belum pasti jika sudah dikirim.',502);}
 if(!r.ok){const e=new Error('WordPress HTTP '+r.status+'. Periksa URL instalasi, Application Password, izin user atau konfigurasi REST API.');e.status=[400,401,403,404,409,429].includes(r.status)?r.status:502;e.remoteStatus=r.status;e.studioError=true;throw e;}
 let j;try{j=await r.json();}catch{s.fail('Respons WordPress bukan JSON valid.',502);}if(!j||typeof j!=='object')s.fail('Respons WordPress tidak valid.',502);
 return {data:j,totalPages:Number(r.headers?.get?.('x-wp-totalpages'))||1};
}
async function identity(c,fetcher){
 const {data:u}=await request(c,'/users/me?context=edit','GET',undefined,fetcher);
 if(!Number.isSafeInteger(u.id)||u.id<1||c.userId!==undefined&&c.userId!==u.id)s.fail('Identitas user WordPress tidak cocok.',409);
 const caps=u.capabilities||{};return {userId:u.id,displayName:clip(u.name,100),canEdit:caps.edit_posts===true,canPublish:caps.publish_posts===true};
}
async function saveSite(input,fetcher=transport){
 const old=input.id?sites().find(x=>x.id===input.id):null;if(input.id&&!old)s.fail('Website tidak ditemukan.',404);
 const site=normalizeSite(input.site),username=s.text(input.username??old?.username,150,'Username WordPress',true);
 const plainPermalinks=input.plainPermalinks===true,password=input.password?s.text(input.password,128,'Application Password',true).replace(/\s/g,''):old?.password;
 if(username.includes(':')||!password||!/^[A-Za-z0-9]{24}$/.test(password))s.fail('Gunakan Application Password WordPress 24 karakter, bukan password login.');
 if(old&&(old.site!==site||old.username!==username||old.plainPermalinks!==plainPermalinks))s.fail('URL, user, atau mode REST berbeda. Tambahkan koneksi baru, jangan pindah target pekerjaan.');
 const c={id:old?.id||uid(),site,username,password,plainPermalinks,label:s.text(input.label,100,'Nama website',true),...(old?{userId:old.userId}:{})};
 const meta=await identity(c,fetcher);if(!meta.canEdit)s.fail('User WordPress tidak memiliki izin membuat/mengedit post.',403);
 if(old&&all().some(x=>x.siteId===old.id&&active.has(x.id)))s.fail('Pekerjaan sedang berjalan.',409);
 if(old&&sites().find(x=>x.id===old.id)?.updatedAt!==old.updatedAt)s.fail('Koneksi berubah, muat ulang.',409);
 if(sites().some(x=>x.id!==c.id&&x.site===site&&x.userId===meta.userId))s.fail('Website dan user ini sudah terdaftar.',409);
 Object.assign(c,meta,{updatedAt:stamp()});s.write(SITES,[...sites().filter(x=>x.id!==c.id),c]);return safeSite(c);
}
const listSites=()=>sites().map(safeSite);
async function status(input,fetcher=transport){const c=connection(input.siteId);return {...safeSite(c),...await identity(c,fetcher),authenticated:true};}
function disconnect(input){const c=connection(input.siteId);if(input.confirm!==true)s.fail('Konfirmasi diperlukan.');if(all().some(r=>r.siteId===c.id&&(['generating','sending'].includes(r.status)||active.has(r.id))))s.fail('Pekerjaan sedang berjalan.',409);s.write(SITES,sites().map(x=>x.id===c.id?{...x,password:null,updatedAt:stamp()}:x));return {disconnected:true};}
async function options(input,fetcher=transport){
 const c=connection(input.siteId);await identity(c,fetcher);const page=positive(input.page??1,'Halaman');
 const kinds=input.kind?[input.kind]:['categories','tags','media'];if(kinds.some(k=>!['categories','tags','media'].includes(k))||page>1&&!input.kind)s.fail('Pilih jenis kategori, tag atau media untuk pagination.');
 const results=await Promise.all(kinds.map(k=>request(c,'/'+k+'?per_page=50&page='+page+(k==='media'?'&media_type=image':''),'GET',undefined,fetcher)));
 return Object.fromEntries(kinds.map((k,i)=>{const r=results[i];if(!Array.isArray(r.data))s.fail('Daftar WordPress tidak valid.',502);return [k,{items:r.data.filter(x=>Number.isSafeInteger(x.id)&&x.id>0).map(x=>({id:x.id,name:clip(x.name??x.title?.rendered)})),totalPages:r.totalPages}];}));
}
function termIds(v,label){if(v===undefined)return [];if(!Array.isArray(v)||v.length>30)s.fail(label+' maksimal 30 ID.');return [...new Set(v.map(x=>positive(x,label)))];}
function content(input){return {title:s.text(input.title,250,'Judul',true),body:s.text(input.body,100000,'Markdown',true),description:s.text(input.description??'',160,'Excerpt')};}
function scheduleTime(value,now){if(value==null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value))||Date.parse(value)<now+60000||Date.parse(value)>now+366*DAY)s.fail('Jadwal ISO 8601, minimal 1 menit dan maksimal 1 tahun.');return stamp(Date.parse(value));}
function slugFor(title,id,slug){if(slug!==undefined){if(typeof slug!=='string'||slug.length>150||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))s.fail('Slug tidak valid.');return slug;}return (title.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,115).replace(/-$/,'')||'article')+'-'+id.slice(0,8);}
function find(input){const r=all().find(x=>x.siteId===input.siteId&&x.id===input.id);if(!r)s.fail('Pekerjaan tidak ditemukan pada website ini.',404);return r;}
function update(r,v){const x={...r,...v,revision:(r.revision||0)+1,updatedAt:stamp()};s.write(WORK,[...all().filter(y=>y.id!==r.id),x]);if(['sending','sent','uncertain','failed','missed'].includes(x.status))try{s.log('wordpress',x.status,{siteId:x.siteId,jobId:x.id,remoteId:x.remoteId??null,remoteStatus:x.remoteStatus??null,url:x.url??null});}catch{}return x;}
const active=new Set();
function checkDuplicate(r,rows=all()){if(rows.some(x=>x.id!==r.id&&x.site===r.site&&!['cancelled','failed'].includes(x.status)&&(x.slug===r.slug||s.contentKey(x.title)===s.contentKey(r.title))))s.fail('Judul/slug sudah ada untuk website ini.',409);}
async function create(input,fetcher=transport,now=Date.now()){
 const c=connection(input.siteId),provider=input.provider??'manual',mode=input.mode??'local';
 if(![...providers,'manual'].includes(provider)||!modes.includes(mode))s.fail('Provider atau mode tidak valid.');
 if((mode!=='local'||!['manual','muse'].includes(provider))&&input.confirm!==true)s.fail('Konfirmasi instruksi pengiriman atau biaya provider diperlukan.');
 if(!['manual','muse'].includes(provider)&&!p.aiSettings()[provider]?.model)s.fail('Provider AI belum dikonfigurasi.');
 const meta=await identity(c,fetcher);if(!meta.canEdit||mode==='published'&&!meta.canPublish)s.fail('Izin WordPress tidak mencukupi.',403);
 const starts=scheduleTime(input.scheduledAt,now),topics=provider==='manual'?[null]:input.topics??[input.topic];
 if(!Array.isArray(topics)||!topics.length||topics.length>100)s.fail('Masukkan 1–100 topik.');
 if(input.intervalMinutes!==undefined&&(!Number.isInteger(input.intervalMinutes)||input.intervalMinutes<1||input.intervalMinutes>43200))s.fail('Interval tidak valid.');
 if(topics.length>1&&(!starts||!Number.isInteger(input.intervalMinutes)||input.intervalMinutes<1||input.intervalMinutes>43200||input.slug!==undefined))s.fail('Batch perlu jadwal awal, interval 1–43200 menit, tanpa slug khusus.');
 const categories=termIds(input.categories,'Kategori'),tags=termIds(input.tags,'Tag'),featuredMedia=input.featuredMedia===undefined?null:positive(input.featuredMedia,'Media ID');
 const existing=all(),jobs=[];if(existing.length+topics.length>5000)s.fail('Batas 5000 pekerjaan.',409);
 for(const [i,topic] of topics.entries()){
  const b=provider==='manual'?null:editorial.prepare({topic,keyword:input.keyword,language:input.language,tone:input.tone,words:input.words,advanced:input.advanced,workflowId:input.workflowId}),a=provider==='manual'?content(input):null,id=uid(),title=s.text(b?.title??a.title,250,'Judul',true);
  const scheduledAt=starts?stamp(Date.parse(starts)+i*(input.intervalMinutes||0)*60000):null;if(scheduledAt&&Date.parse(scheduledAt)>now+366*DAY)s.fail('Jadwal batch melebihi satu tahun.');
  const r={id,siteId:c.id,site:c.site,userId:c.userId,provider,mode,topic:b?.topic??a.title,title,slug:slugFor(title,id,input.slug),customSlug:input.slug!==undefined,categories,tags,featuredMedia,prompt:b?.prompt??null,...(a||{}),scheduledAt,status:provider==='manual'?'ready':provider==='muse'?'pending-muse':'queued',createdAt:stamp(now),updatedAt:stamp(now),revision:0};
  checkDuplicate(r,[...existing,...jobs]);jobs.push(r);
 }
 s.write(WORK,[...existing,...jobs]);return {jobs:jobs.map(safeJob)};
}
async function fromBlogger(input,fetcher=transport,now=Date.now()){s.target(input.accountId,input.blogId);const a=s.getArticle(input.articleId);if(a.accountId!==input.accountId||a.blogId!==input.blogId)s.fail('Artikel sumber tidak cocok.',404);return create({...input,provider:'manual',title:a.title,body:a.body,description:a.description},fetcher,now);}
function reconcile(now=Date.now()){for(const r of all())if(r.status==='claimed'&&Date.parse(r.leaseUntil)<=now)update(r,{status:'pending-muse',leaseToken:null,leaseUntil:null});}
function list(input={}){reconcile();return {jobs:all().filter(x=>(!input.siteId||x.siteId===input.siteId)&&(!input.status||x.status===input.status)).slice().reverse().slice(0,200).map(safeJob),worker:{enabled:!!timer,busy:running}};}
function detail(input){const {leaseToken,...r}=find(input);return r;}
function claim(input,now=Date.now()){reconcile(now);const r=find(input);if(r.status!=='pending-muse')s.fail('Tugas tidak tersedia.',409);return update(r,{status:'claimed',leaseToken:crypto.randomBytes(24).toString('hex'),leaseUntil:stamp(now+LEASE)});}
function complete(input,now=Date.now()){reconcile(now);const r=find(input);if(!r.leaseToken||input.leaseToken!==r.leaseToken)s.fail('Token klaim tidak valid.',409);if(r.body&&['ready','sending','sent','uncertain'].includes(r.status))return safeJob(r);if(r.status!=='claimed')s.fail('Tugas tidak diklaim.',409);const a=content(input),v={...r,...a,slug:r.customSlug?r.slug:slugFor(a.title,r.id)};checkDuplicate(v);return safeJob(update(r,{...a,slug:v.slug,status:'ready',leaseUntil:null}));}
function edit(input){const r=find(input);if(r.status!=='ready'||r.mode!=='local'||r.remoteId||r.revision!==input.expectedRevision)s.fail('Draft lokal berubah atau tidak dapat diedit.',409);const a=content({...r,...Object.fromEntries(['title','body','description'].filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]))}),slug=r.customSlug?r.slug:slugFor(a.title,r.id);checkDuplicate({...r,...a,slug});return safeJob(update(r,{...a,slug}));}
function schedule(input,now=Date.now()){const r=find(input);if(input.confirm!==true||!['draft','published'].includes(input.mode)||!['ready','missed','failed'].includes(r.status)||r.remoteId||!r.body)s.fail('Pekerjaan tidak dapat dijadwalkan.',409);checkDuplicate(r);return safeJob(update(r,{mode:input.mode,scheduledAt:scheduleTime(input.scheduledAt,now),status:'ready',reason:null}));}
function cancel(input){const r=find(input);if(input.confirm!==true||!['pending-muse','claimed','queued','ready','failed','missed','generation-interrupted'].includes(r.status))s.fail('Pekerjaan tidak dapat dibatalkan.',409);return safeJob(update(r,{status:'cancelled',leaseToken:null,leaseUntil:null}));}
function observed(c,a){if(!Number.isSafeInteger(a?.id)||a.id<1||!['publish','draft','pending','future','private'].includes(a.status))s.fail('Respons post WordPress tidak terkonfirmasi.',502);let url=null;try{const u=new URL(a.link);if(u.protocol==='https:'&&u.origin===new URL(c.site).origin&&!u.username&&!u.password)url=u.href;}catch{}return {remoteId:a.id,remoteStatus:a.status,url,remoteSlug:clip(a.slug,200),remoteModified:clip(a.modified_gmt,50),outcome:a.status==='publish'?'published':a.status==='draft'?'remote-draft':a.status==='future'?'remote-scheduled':a.status};}
async function target(r,fetcher){const c=connection(r.siteId);if(c.site!==r.site||c.userId!==r.userId)s.fail('Target website berubah.',409);const meta=await identity(c,fetcher);if(!meta.canEdit||r.mode==='published'&&!meta.canPublish)s.fail('Izin WordPress tidak mencukupi.',403);return c;}
async function remotePost(c,id,fetcher){const {data:a}=await request(c,'/posts/'+positive(id,'Post ID')+'?context=edit','GET',undefined,fetcher);if(a.id!==id)s.fail('Post ID tidak cocok.',409);return a;}
async function sync(input,fetcher=transport){
 const r=find(input);if(!['sent','uncertain'].includes(r.status)||active.has(r.id))s.fail('Pekerjaan belum tersedia untuk sync.',409);
 const id=r.remoteId??positive(input.remoteId,'Post ID');if(input.remoteId!==undefined&&input.remoteId!==id)s.fail('Post ID tidak cocok.');
 const c=await target(r,fetcher),a=await remotePost(c,id,fetcher);
 if(!r.remoteId&&(a.slug!==r.slug||a.author!==r.userId||a.title?.raw!==r.title||a.content?.raw!==s.renderMarkdown(r.body)))s.fail('Post remote tidak cocok persis dengan slug, author, judul dan isi pekerjaan. Periksa manual.',409);
 if(find(r).revision!==r.revision||all().some(x=>x.id!==r.id&&x.site===r.site&&x.remoteId===id))s.fail('Pekerjaan atau ID remote sudah berubah.',409);
 return safeJob(update(r,{...observed(c,a),status:'sent',reason:null}));
}
async function promote(input,fetcher=transport){
 const r=find(input);if(input.confirm!==true||r.status!=='sent'||r.remoteStatus!=='draft'||!r.remoteId||active.has(r.id))s.fail('Pilih draft remote terverifikasi.',409);active.add(r.id);
 try{const c=await target({...r,mode:'published'},fetcher),a=await remotePost(c,r.remoteId,fetcher);if(a.status!=='draft'||find(r).revision!==r.revision)s.fail('Draft berubah, sync terlebih dahulu.',409);const job=update(r,{mode:'published',status:'sending'});
 try{const {data:x}=await request(c,'/posts/'+r.remoteId,'POST',{status:'publish'},fetcher);if(x.id!==r.remoteId)s.fail('Post ID tidak cocok.',502);return safeJob(update(job,{...observed(c,x),status:'sent',reason:null}));}catch{return safeJob(update(job,{status:'uncertain',reason:'Perubahan remote tidak terkonfirmasi. Sync sebelum mengulang.'}));}
 }finally{active.delete(r.id);}
}
async function remoteList(input,fetcher=transport){const c=connection(input.siteId);await identity(c,fetcher);const page=positive(input.page??1,'Halaman'),state=input.status??'publish';if(!['publish','draft','pending','future','private'].includes(state))s.fail('Status tidak valid.');const r=await request(c,'/posts?context=edit&per_page=30&page='+page+'&status='+state,'GET',undefined,fetcher);if(!Array.isArray(r.data))s.fail('Daftar post tidak valid.',502);return {posts:r.data.map(a=>({...observed(c,a),title:clip(a.title?.raw)})),page,totalPages:r.totalPages};}
let running=false,timer=null;
async function tick({now=Date.now(),fetcher=transport,generate=p.requestText}={}){
 if(running)return;running=true;
 try{reconcile(now);let r=all().filter(x=>['queued','ready'].includes(x.status)&&(x.status==='queued'||x.mode!=='local')&&(!x.scheduledAt||Date.parse(x.scheduledAt)<=now)).sort((a,b)=>String(a.scheduledAt||a.createdAt).localeCompare(String(b.scheduledAt||b.createdAt)))[0];if(!r)return;
 if(r.scheduledAt&&now-Date.parse(r.scheduledAt)>GRACE){update(r,{status:'missed',reason:'Jadwal terlewat lebih dari 15 menit.'});return;}
 active.add(r.id);try{
  let c=await target(r,fetcher);if(find(r).revision!==r.revision)return;
  if(r.status==='queued'){r=update(r,{status:'generating'});try{const a=content({title:r.title,body:await generate(r.provider,r.prompt)});r=update(r,{...a,status:'ready'});}catch{update(r,{status:'generation-interrupted',reason:'Generasi tidak terkonfirmasi.'});return;}}
  if(r.mode==='local')return;
  c=await target(r,fetcher);checkDuplicate(r);
  const {data:found}=await request(c,'/posts?context=edit&per_page=100&status=any&slug='+encodeURIComponent(r.slug),'GET',undefined,fetcher);
  if(!Array.isArray(found))s.fail('Pemeriksaan slug tidak valid.',502);if(found.some(x=>x.slug===r.slug))s.fail('Slug sudah ada di WordPress. Periksa daftar post.',409);
  for(const [kind,ids] of [['categories',r.categories],['tags',r.tags],['media',r.featuredMedia?[r.featuredMedia]:[]]])for(const id of ids){const {data:item}=await request(c,'/'+kind+'/'+id,'GET',undefined,fetcher);if(item.id!==id||kind==='media'&&item.media_type!=='image')s.fail('Kategori, tag atau media tidak cocok.',409);}
  if(find(r).revision!==r.revision)return;
  const html=s.renderMarkdown(r.body);if(!html.trim())s.fail('Isi artikel kosong.');const body={title:r.title,content:html,excerpt:r.description,slug:r.slug,status:r.mode==='published'?'publish':'draft',author:r.userId,...(r.categories.length?{categories:r.categories}:{}),...(r.tags.length?{tags:r.tags}:{}),...(r.featuredMedia?{featured_media:r.featuredMedia}:{})};
  r=update(r,{status:'sending'});
  try{const {data:a}=await request(c,'/posts','POST',body,fetcher);if(a.author!==r.userId||a.title?.raw!==r.title||all().some(x=>x.id!==r.id&&x.site===r.site&&x.remoteId===a.id))s.fail('Identitas post baru tidak terkonfirmasi.',502);update(r,{...observed(c,a),status:'sent',reason:null});}catch(e){update(r,{status:[400,401,403,422].includes(e.remoteStatus)?'failed':'uncertain',reason:'Pengiriman belum berhasil dikonfirmasi; periksa WordPress.'});}
 }catch(e){if(find(r).revision===r.revision)update(r,{status:'failed',reason:e.studioError?e.message:'Validasi WordPress gagal.'});}finally{active.delete(r.id);}
 }finally{running=false;}
}
function recover(){for(const r of all())if(r.status==='sending'||r.status==='generating')update(r,{status:r.status==='sending'?'uncertain':'generation-interrupted',reason:'Server berhenti ketika pekerjaan aktif; tidak diulang otomatis.'});}
function start(){if(timer)return;recover();const run=()=>tick().catch(()=>console.error('[WordPress] Worker gagal.'));timer=setInterval(run,15000);timer.unref();run();}
function stop(){if(timer)clearInterval(timer);timer=null;}
module.exports={providers,modes,normalizeSite,publicIPv4,listSites,saveSite,status,disconnect,options,create,fromBlogger,list,detail,claim,complete,edit,schedule,cancel,sync,promote,remoteList,tick,recover,start,stop};
