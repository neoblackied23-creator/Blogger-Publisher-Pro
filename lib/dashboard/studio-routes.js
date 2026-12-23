'use strict';
const s=require('./studio'), p=require('./providers');
function registerStudio(router,auth,local){
 const endpoint=(fn)=>async(req,res)=>{try{res.json(await fn(req));}catch(e){res.status(e.status&&Number.isInteger(e.status)&&e.status>=400&&e.status<600?e.status:502).json({error:e.status&&Number.isInteger(e.status)?e.message:'Operasi gagal. Periksa akun Google, konfigurasi, dan log server.'});}};
 const localOnly=(req,res,next)=>local(req)?next():res.status(403).json({error:'Pengaturan kredensial hanya dari browser lokal pada komputer server.'});
 router.get('/api/studio/articles',auth,endpoint(()=>({articles:s.listArticles()})));
 router.post('/api/studio/articles',auth,endpoint(req=>s.saveArticle(req.body)));
 router.post('/api/studio/articles/:id/save',auth,endpoint(req=>s.saveArticle(req.body,req.params.id)));
 router.post('/api/studio/articles/:id/queue',auth,endpoint(req=>{if(typeof req.body.queued!=='boolean')s.fail('Status antrean harus boolean.');return s.queueArticle(req.params.id,req.body.queued);}));
 router.post('/api/studio/articles/:id/publish',auth,endpoint(req=>{if(req.body.mode==='published'&&req.body.confirm!==true)s.fail('Konfirmasi publikasi diperlukan.');return s.publishArticle(req.params.id,req.body.mode||'draft');}));
 router.get('/api/studio/remote-posts',auth,endpoint(req=>s.remotePosts(req.query.accountId,req.query.blogId,req.query.pageToken)));
 router.get('/api/studio/jobs',auth,endpoint(()=>({jobs:s.listJobs()})));
 router.post('/api/studio/jobs',auth,endpoint(req=>s.createJob(req.body)));
 router.post('/api/studio/jobs/:id/toggle',auth,endpoint(req=>s.changeJob(req.params.id,req.body.enabled)));
 router.get('/api/studio/metrics',auth,endpoint(()=>s.metrics()));
 router.get('/api/studio/pageviews',auth,endpoint(async req=>{const c=s.blogger(req.query.accountId,req.query.blogId);const r=await c.pageViews.get({blogId:req.query.blogId});return{counts:r.data.counts||[]};}));
 router.get('/api/studio/ai',auth,endpoint(()=>p.aiSettings()));
 router.post('/api/studio/ai',auth,localOnly,endpoint(req=>p.saveAi(req.body)));
 router.post('/api/studio/ai/generate',auth,endpoint(req=>p.generate(req.body)));
 router.get('/api/studio/cdn',auth,endpoint(()=>p.cdnSettings()));
 router.post('/api/studio/cdn',auth,localOnly,endpoint(req=>p.saveCdn(req.body)));
 router.post('/api/cdn/upload',auth,endpoint(req=>p.upload(req.body)));
}
module.exports={registerStudio};
