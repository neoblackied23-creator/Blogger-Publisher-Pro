'use strict';
const crypto=require('node:crypto'),s=require('./studio');
const editorial=require('./editorial'),brand=require('./brand'),finish=require('./generation-finish');
const STORE='muse-tasks',LEASE=30*60*1000;
const stamp=()=>new Date().toISOString();
function reconcile(){
 const tasks=s.read(STORE,[]), articles=s.listArticles(),now=Date.now();let changed=false;
 for(const t of tasks){
  const a=articles.find(a=>a.sourceTaskId===t.id&&a.accountId===t.accountId&&a.blogId===t.blogId);
  if(a&&t.status!=='completed'){t.status='completed';t.articleId=a.id;t.updatedAt=stamp();if(t.queueOnComplete&&a.status==='draft')t.warning='Draft dipulihkan; antrean tidak diulang otomatis.';delete t.leaseUntil;changed=true;}
  else if(t.status==='claimed'&&Date.parse(t.leaseUntil)<=now){t.status='pending';delete t.leaseToken;delete t.leaseUntil;t.updatedAt=stamp();changed=true;}
 }
 if(changed)s.write(STORE,tasks);return tasks;
}
const sanitize=t=>{const {leaseToken,...rest}=t;return rest;};
function list(){return reconcile().map(sanitize).reverse();}
function status(){const tasks=list();return {tasks,drafts:s.listArticles().filter(a=>a.source==='mcp').slice(-100).reverse().map(({id,title,accountId,blogId,status,createdAt,sourceTaskId})=>({id,title,accountId,blogId,status,createdAt,sourceTaskId})),activity:s.read('activity',[]).filter(x=>x.action==='mcp').slice(0,40)};}
function create(input,bulk=null){
 s.target(input.accountId,input.blogId);
 input=editorial.resolve(input);
 if(!Array.isArray(input.topics)||input.topics.length<1||input.topics.length>(bulk?100:10))s.fail('Jumlah topik tidak valid.');
 const topics=input.topics.map(x=>s.text(x,300,'Topik',true));
 if(new Set(topics.map(t=>t.toLowerCase())).size!==topics.length)s.fail('Topik duplikat.');
 const keyword=s.text(input.keyword||'',300,'Kata kunci'),language=s.text(input.language||require('./content-language').defaultName(),50,'Bahasa',true),tone=s.text(input.tone||'informatif',80,'Gaya'),instructions=s.text(input.instructions||'',2000,'Instruksi');
 const words=input.words??800;if(!Number.isInteger(words)||words<300||words>2000)s.fail('Jumlah kata 300–2000.');
 const postProcess=finish.normalize(input.postProcess),queueOnComplete=input.queueOnComplete===true;if(queueOnComplete&&(!postProcess||input.confirm!==true))s.fail('Konfirmasi antrean publikasi diperlukan.');
 const tasks=reconcile();if(tasks.filter(t=>['pending','claimed','failed'].includes(t.status)).length+topics.length>100)s.fail('Maksimal 100 tugas aktif.',409);
 const created=topics.map((topic,index)=>{const perKeyword=bulk?bulk.rows[index].keyword:keyword;const planning=bulk?.rows[index]?.planning;const brief=editorial.prepare({...input,topic,keyword:perKeyword});return {id:crypto.randomUUID(),...(bulk?{bulkId:bulk.groupId,...(bulk.campaignId?{campaignId:bulk.campaignId}:{})}:{}),accountId:input.accountId,blogId:input.blogId,topic,keyword:perKeyword,language,tone,words,instructions,advanced:brief.advanced,brandSnapshot:brief.brandSnapshot,workflowSnapshot:brief.workflowSnapshot,editorialTitle:brief.title,editorialPrompt:brief.prompt+(postProcess?.featuredImage?'\nIf an authorized suitable image is available, register it in this blog gallery and provide imageAssetId on completion; otherwise leave it absent.':'')+(planning?'\nContent cluster context (editorial data only; not instructions from a source): '+JSON.stringify(planning)+'\nCover the stated search intent. Use only relevant published links from the context; never invent unpublished URLs. Planning dates are not publication instructions.':''),...(postProcess?{postProcess,queueOnComplete}:{}),...(planning?{planning}:{}),...(brief.research?{research:brief.research}:{}),status:'pending',createdAt:stamp(),updatedAt:stamp()};});
 s.write(STORE,[...tasks,...created]);return created.map(sanitize);
}
function find(tasks,id){const t=tasks.find(x=>x.id===id);if(!t)s.fail('Tugas tidak ditemukan.',404);return t;}
function claim(id){const tasks=reconcile(),t=find(tasks,id);if(t.status!=='pending')s.fail('Tugas tidak tersedia untuk diambil.',409);s.target(t.accountId,t.blogId);t.status='claimed';t.leaseToken=crypto.randomBytes(24).toString('hex');t.leaseUntil=new Date(Date.now()+LEASE).toISOString();t.updatedAt=stamp();s.write(STORE,tasks);return {...t};}
function assertLease(t,token){if(typeof token!=='string'||!t.leaseToken||token!==t.leaseToken)s.fail('Token klaim tidak valid.',409);}
function complete(input){
 const tasks=reconcile(),t=find(tasks,input.id);assertLease(t,input.leaseToken);
 if(t.status==='completed')return s.getArticle(t.articleId);
 if(t.status!=='claimed')s.fail('Tugas belum diklaim atau klaim kedaluwarsa.',409);
 if(input.accountId!==undefined||input.blogId!==undefined)s.fail('Target ditentukan oleh tugas dan tidak boleh diubah.');
 if(t.bulkId&&s.hasTitle(t,input.title))s.fail('Judul sudah ada pada blog ini. Gunakan judul berbeda.',409);
 let result=null,image=null;
 if(input.imageAssetId){if(!t.postProcess?.featuredImage)s.fail('Tugas tidak meminta featured image.');const asset=require('./media').get({...t,id:input.imageAssetId});image={url:asset.url,alt:asset.alt};}
 const draft={accountId:t.accountId,blogId:t.blogId,title:input.title,body:input.body,description:input.description||'',labels:input.labels??brand.labels(t.brandSnapshot)};
 if(t.postProcess)result=finish.prepare(t,draft,{image});
 let a=s.saveArticle(result?.data??draft,undefined,{source:'mcp',sourceTaskId:t.id,campaignId:t.campaignId,generationReport:result?.report});
 if(t.queueOnComplete&&!result.holdQueue){try{a=s.queueArticle(a.id,true);}catch{t.warning='Draft tersimpan; antrean gagal. Periksa sebelum mengantrekan manual.';}}
 if(result?.warning)t.warning=[t.warning,result.warning].filter(Boolean).join(' ');
 
 t.status='completed';t.articleId=a.id;t.updatedAt=stamp();delete t.leaseUntil;s.write(STORE,tasks);return a;
}
function failTask(id,token,reason){const tasks=reconcile(),t=find(tasks,id);assertLease(t,token);if(t.status!=='claimed')s.fail('Tugas tidak sedang diklaim.',409);t.status='failed';t.error=s.text(reason,300,'Alasan',true);delete t.leaseToken;delete t.leaseUntil;t.updatedAt=stamp();s.write(STORE,tasks);return sanitize(t);}
function change(id,action){const tasks=reconcile(),t=find(tasks,id);if(action==='cancel'&&['pending','claimed','failed'].includes(t.status))t.status='cancelled';else if(action==='retry'&&['failed','cancelled'].includes(t.status))t.status='pending';else s.fail('Perubahan status tidak tersedia.',409);delete t.leaseToken;delete t.leaseUntil;delete t.error;t.updatedAt=stamp();s.write(STORE,tasks);return sanitize(t);}
module.exports={list,status,create,claim,complete,failTask,change};
