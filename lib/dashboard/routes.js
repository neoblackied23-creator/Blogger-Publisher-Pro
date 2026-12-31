'use strict';
const express = require('express');
const path = require('node:path');
const { listAccounts, getAccountCredentials, getAccountBlogs, loadSchedules } = require('../multiconfig');
const { createSessions } = require('./session');
const admin = require('./admin');
const pkg = require('../../package.json');
const { startAccountAuth, refreshAccountBlogs } = require('../api/routes/accounts');
const { registerStudio } = require('./studio-routes');
const nativeSocial=require('./native-social');
const COOKIE = 'bp_dashboard_session';
const PUBLIC = path.join(__dirname, 'public');
function token(req) {
  return (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
}
const {local,tls,sameOrigin}=require('../api/helpers/request-security');
function sameSite(req) {
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return false;
  if (!req.headers.origin) return true;
  return sameOrigin(req);
}
function headers(req, res, next) {
  res.set({ 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY', 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
  next();
}
function mountDashboard(app, deps = {}) {
  const sessions = createSessions({ getRevision:()=>admin.readAdmin()?.revision });
  const router = express.Router();
  let failed = 0; let windowStart = Date.now();
  const cookieOptions = req => ({ httpOnly:true, secure:!!tls(req), sameSite:'strict', path:'/dashboard' });
  app.get('/', headers, (req, res) => res.sendFile(path.join(PUBLIC, 'index.html'), {cacheControl:false}));
  router.use(headers);
  router.get('/assets/blogger-connect.js',(req,res)=>res.sendFile(path.join(PUBLIC,'blogger-connect.js'),{cacheControl:false}));
  router.get('/assets/migration.js',(req,res)=>res.sendFile(path.join(PUBLIC,'migration.js'),{cacheControl:false}));
  router.get('/assets/app.js', (req,res) => res.sendFile(path.join(PUBLIC,'app.js'), {cacheControl:false}));
  router.get('/assets/mcp-access.js',(req,res)=>res.sendFile(path.join(PUBLIC,'mcp-access.js'),{cacheControl:false}));
  router.get('/assets/operations.js', (req,res) => res.sendFile(path.join(PUBLIC,'operations.js'), {cacheControl:false}));
  router.get('/assets/media.js', (req,res) => res.sendFile(path.join(PUBLIC,'media.js'), {cacheControl:false}));
  router.get('/assets/longform.js', (req,res) => res.sendFile(path.join(PUBLIC,'longform.js'), {cacheControl:false}));
  router.get('/assets/index-monitor.js', (req,res) => res.sendFile(path.join(PUBLIC,'index-monitor.js'), {cacheControl:false}));
  router.get('/assets/wordpress.js', (req,res) => res.sendFile(path.join(PUBLIC,'wordpress.js'), {cacheControl:false}));
  router.get('/assets/yield-studio.js', (req,res) => res.sendFile(path.join(PUBLIC,'yield-studio.js'), {cacheControl:false}));
  router.get('/assets/search-console.js', (req,res) => res.sendFile(path.join(PUBLIC,'search-console.js'), {cacheControl:false}));
  router.get('/assets/quality.js', (req,res) => res.sendFile(path.join(PUBLIC,'quality.js'), {cacheControl:false}));
  router.get('/assets/internal-links.js', (req,res) => res.sendFile(path.join(PUBLIC,'internal-links.js'), {cacheControl:false}));
  router.get('/assets/book-publishing.js', (req,res) => res.sendFile(path.join(PUBLIC,'book-publishing.js'), {cacheControl:false}));
  router.get('/assets/series.js', (req,res) => res.sendFile(path.join(PUBLIC,'series.js'), {cacheControl:false}));
  router.get('/assets/market-research.js', (req,res) => res.sendFile(path.join(PUBLIC,'market-research.js'), {cacheControl:false}));
  router.get('/assets/keywords.js', (req,res) => res.sendFile(path.join(PUBLIC,'keywords.js'), {cacheControl:false}));
  router.get('/assets/rewrite.js', (req,res) => res.sendFile(path.join(PUBLIC,'rewrite.js'), {cacheControl:false}));
  router.get('/assets/news-discovery.js', (req,res) => res.sendFile(path.join(PUBLIC,'news-discovery.js'), {cacheControl:false}));
  router.get('/assets/research.js', (req,res) => res.sendFile(path.join(PUBLIC,'research.js'), {cacheControl:false}));
  router.get('/assets/article-format.js',(req,res)=>res.sendFile(path.join(PUBLIC,'article-format.js'),{cacheControl:false}));
  router.get('/assets/content-settings.js', (req,res) => res.sendFile(path.join(PUBLIC,'content-settings.js'), {cacheControl:false}));
  router.get('/assets/automation.js', (req,res) => res.sendFile(path.join(PUBLIC,'automation.js'), {cacheControl:false}));
  router.get('/assets/bulk.js', (req,res) => res.sendFile(path.join(PUBLIC,'bulk.js'), {cacheControl:false}));
  router.get('/assets/planner.js', (req,res) => res.sendFile(path.join(PUBLIC,'planner.js'), {cacheControl:false}));
  router.get('/assets/campaign.js', (req,res) => res.sendFile(path.join(PUBLIC,'campaign.js'), {cacheControl:false}));
  router.get('/assets/brand.js', (req,res) => res.sendFile(path.join(PUBLIC,'brand.js'), {cacheControl:false}));
  router.get('/assets/super-page.js', (req,res) => res.sendFile(path.join(PUBLIC,'super-page.js'), {cacheControl:false}));
  router.get('/assets/facebook-personal.js', (req,res) => res.sendFile(path.join(PUBLIC,'facebook-personal.js'), {cacheControl:false}));
  router.get('/assets/social-calendar.js', (req,res) => res.sendFile(path.join(PUBLIC,'social-calendar.js'), {cacheControl:false}));
  router.get('/assets/repurpose.js', (req,res) => res.sendFile(path.join(PUBLIC,'repurpose.js'), {cacheControl:false}));
  router.get('/assets/native-publish.js', (req,res) => res.sendFile(path.join(PUBLIC,'native-publish.js'), {cacheControl:false}));
  router.get('/assets/native-social.js', (req,res) => res.sendFile(path.join(PUBLIC,'native-social.js'), {cacheControl:false}));
  router.get('/assets/social.js', (req,res) => res.sendFile(path.join(PUBLIC,'social.js'), {cacheControl:false}));
  router.get('/assets/monitoring.js', (req,res) => res.sendFile(path.join(PUBLIC,'monitoring.js'), {cacheControl:false}));
  router.get('/assets/muse-social.js', (req,res) => res.sendFile(path.join(PUBLIC,'muse-social.js'), {cacheControl:false}));
  router.get('/assets/muse.js', (req,res) => res.sendFile(path.join(PUBLIC,'muse.js'), {cacheControl:false}));
  router.get('/assets/studio.js', (req,res) => res.sendFile(path.join(PUBLIC,'studio.js'), {cacheControl:false}));
  router.get('/assets/style.css', (req,res) => res.sendFile(path.join(PUBLIC,'style.css'), {cacheControl:false}));
  router.use('/api', (req,res,next) => {
    if (!sameSite(req)) return res.status(403).json({error:'Permintaan lintas situs ditolak.'});
    if (!local(req) && !tls(req)) return res.status(403).json({error:'Gunakan HTTPS untuk akses dashboard jarak jauh.'});
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({error:'JSON diperlukan.'});
    next();
  });
  function attempt(req,res,next){
    if(Date.now()-windowStart>5*60*1000){failed=0;windowStart=Date.now();}
    if(failed>=8)return res.status(429).json({error:'Terlalu banyak percobaan. Tunggu hingga 5 menit.'});
    next();
  }
  router.post('/api/login',attempt,(req,res)=>{
    if(!admin.readAdmin())return res.status(409).json({error:'Admin belum dibuat. Jalankan Reset-Admin.cmd pada komputer server.'});
    const {username,password,remember}=req.body||{};
    if(!admin.verify(username,password)){failed++;return res.status(401).json({error:'Username atau password tidak valid.'});}
    failed=0;const session=sessions.issue(remember===true);
    res.cookie(COOKIE,session.token,{...cookieOptions(req),...(remember===true?{maxAge:session.maxAge}:{})});
    res.json({authenticated:true});
  });
  router.post('/api/logout', (req,res) => {
    sessions.logout(token(req)); res.clearCookie(COOKIE,cookieOptions(req)); res.json({authenticated:false});
  });
  router.get('/api/session', (req,res) => res.json({authenticated:sessions.valid(token(req)),configured:!!admin.readAdmin()}));
  function requireSession(req,res,next) {
    if (!sessions.valid(token(req))) return res.status(401).json({error:'Sesi berakhir. Silakan masuk kembali.'});
    next();
  }
  const access=require('../mcp/access');
  router.get('/api/mcp-access',requireSession,(req,res)=>{try{res.json(access.status());}catch{res.status(503).json({error:'Konfigurasi akses tidak tersedia.'});}});
  function accessChange(fn){return (req,res)=>{try{if(!admin.verify(admin.readAdmin().username,req.body.password)){failed++;return res.status(401).json({error:'Password admin salah.'});}failed=0;res.json(fn(req.body));}catch(e){res.status(e.studioError?e.status:503).json({error:e.studioError?e.message:'Perubahan akses gagal.'});}};}
  router.post('/api/mcp-access/issue',requireSession,attempt,accessChange(access.issue));
  router.post('/api/mcp-access/revoke',requireSession,attempt,accessChange(a=>access.revoke(a.id)));
  router.post('/api/mcp-access/legacy',requireSession,attempt,accessChange(a=>access.legacy(a.enabled)));
  const oauth=nativeSocial.createFlow({validSession:t=>sessions.valid(t),fetcher:deps.nativeSocialFetch||fetch});
  const requestOrigin=req=>(tls(req)?'https://':'http://')+req.headers.host;
  const oauthCookie=p=>'bp_native_oauth_'+p;
  const oauthOptions=req=>({httpOnly:true,secure:!!tls(req),sameSite:'lax',path:'/dashboard/oauth'});
  function oauthError(res,e){return res.status(Number.isInteger(e.status)?e.status:502).json({error:Number.isInteger(e.status)?e.message:'Koneksi OAuth gagal.'});}
  const bloggerConnect=require('./blogger-connect'), bloggerFlow=bloggerConnect.createFlow({validSession:t=>sessions.valid(t),discoverer:deps.bloggerDiscover});
  const bindingCookie='bp_blogger_oauth';
  const bindingOptions=req=>({httpOnly:true,secure:!!tls(req),sameSite:'lax',path:'/dashboard/oauth/blogger'});
  const respond=fn=>(req,res)=>{try{res.json(fn(req,res));}catch(e){oauthError(res,e);}};
  router.get('/api/blogger-connect/config',requireSession,respond(()=>bloggerConnect.status()));
  router.post('/api/blogger-connect/config',requireSession,respond(req=>bloggerConnect.configure(req.body)));
  router.post('/api/blogger-connect/start',requireSession,respond((req,res)=>{const r=bloggerFlow.start(token(req),requestOrigin(req));res.cookie(bindingCookie,r.binding,{...bindingOptions(req),maxAge:600000});return{authUrl:r.authUrl};}));
  router.get('/oauth/blogger/callback',async(req,res)=>{try{const binding=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(bindingCookie+'='))?.slice(bindingCookie.length+1);await bloggerFlow.complete(req.query,binding,requestOrigin(req));res.clearCookie(bindingCookie,bindingOptions(req));res.redirect(303,'/?blogger=select');}catch(e){res.status(Number.isInteger(e.status)?e.status:502).type('text').send('Otorisasi Blogger tidak selesai. Kembali ke dashboard dan periksa konfigurasi atau ulangi koneksi.');}});
  router.get('/api/blogger-connect/preview',requireSession,respond(req=>bloggerFlow.preview(token(req))));
  router.post('/api/blogger-connect/save',requireSession,respond(req=>bloggerFlow.save(token(req),req.body.blogIds)));
  router.post('/api/blogger-connect/cancel',requireSession,respond(req=>bloggerFlow.cancel(token(req))));
  router.get('/api/native-social',requireSession,(req,res)=>{try{res.json(nativeSocial.status());}catch(e){oauthError(res,e);}});
  router.post('/api/native-social/:provider/connect',requireSession,(req,res)=>{
    try{const result=oauth.start(req.params.provider,token(req),requestOrigin(req),req.body.publish===true);res.cookie(oauthCookie(req.params.provider),result.binding,{...oauthOptions(req),maxAge:600000});res.json({authUrl:result.authUrl});}catch(e){oauthError(res,e);}
  });
  router.get('/oauth/:provider/callback',async(req,res)=>{
    const provider=req.params.provider;if(!['google','meta','threads'].includes(provider))return res.sendStatus(404);
    const binding=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(oauthCookie(provider)+'='))?.split('=')[1];
    try{await oauth.complete(provider,req.query,binding,requestOrigin(req));res.clearCookie(oauthCookie(provider),oauthOptions(req));res.redirect(303,'/?native-social=connected');}
    catch(e){res.status(Number.isInteger(e.status)?e.status:502).type('text').send('Otorisasi tidak selesai. Kembali ke dashboard dan ulangi koneksi.');}
  });
  router.post('/api/native-social/:id/disconnect',requireSession,(req,res)=>{try{if(req.body.confirm!==true)return res.status(400).json({error:'Konfirmasi diperlukan.'});res.json(nativeSocial.disconnect(req.params.id));}catch(e){oauthError(res,e);}});
  const migration=require('./migration');
  router.get('/api/migration/status',requireSession,(req,res)=>res.json({...migration.status(),startupMode:deps.migrationMode===true}));
  function migrationAuth(req,res,next){
    if(deps.migrationMode!==true||!migration.locked())return res.status(423).json({error:'Restart dashboard dalam mode migrasi dulu.'});
    if(!admin.verify(admin.readAdmin()?.username,req.body?.adminPassword)){failed++;return res.status(401).json({error:'Password administrator tidak valid.'});}
    if(typeof req.body?.passphrase!=='string'||req.body.passphrase.length<14||req.body.passphrase.length>256)return res.status(400).json({error:'Passphrase backup 14–256 karakter diperlukan.'});
    next();
  }
  router.post('/api/migration/export',requireSession,attempt,migrationAuth,(req,res)=>{
    try{const e=migration.snapshot(req.body.passphrase);res.set({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+e.name+'"'}).send(e.archive);}catch{res.status(400).json({error:'Backup gagal. Periksa ukuran, izin dan folder data.'});}
  });
  router.post('/api/migration/verify',requireSession,attempt,express.json({limit:'65mb'}),migrationAuth,(req,res)=>{
    try{const raw=req.body.archive;if(typeof raw!=='string'||raw.length>64*1024*1024)throw Error('Too large');const bytes=Buffer.from(raw,'base64');if(bytes.length>48*1024*1024)throw Error('Too large');res.json(migration.verify(bytes,req.body.passphrase));}catch{res.status(400).json({error:'Backup rusak, terlalu besar, atau passphrase salah.'});}
  });
  router.post('/api/migration/drive',requireSession,attempt,migrationAuth,async(req,res)=>{
    if(req.body.confirm!==true)return res.status(400).json({error:'Konfirmasi upload terenkripsi diperlukan.'});
    try{const e=migration.snapshot(req.body.passphrase);res.json(await migration.driveUpload(req.body.accountId,e));}catch{res.status(502).json({error:'Upload gagal atau tidak pasti. Periksa Google Drive sebelum mengulang.'});}
  });
  router.get('/api/admin',requireSession,(req,res)=>res.json({username:admin.readAdmin().username}));
  router.post('/api/admin',requireSession,attempt,(req,res)=>{
    const {username,currentPassword,newPassword}=req.body||{};
    if(!admin.verify(admin.readAdmin().username,currentPassword)){failed++;return res.status(401).json({error:'Password saat ini salah.'});}
    if(!admin.validUsername(username)||!admin.validPassword(newPassword))return res.status(400).json({error:'Username 3–64 karakter yang valid dan password 12–128 karakter diperlukan.'});
    admin.setAdmin(username,newPassword);failed=0;sessions.clear();
    res.clearCookie(COOKIE,cookieOptions(req));res.json({authenticated:false});
  });
  router.post('/api/accounts/:accountId/connect', requireSession, (req,res) => {
    if (!local(req)) return res.status(403).json({error:'Hubungkan akun dari browser lokal di komputer server agar callback Google dapat diterima.'});
    return startAccountAuth(req,res);
  });
  router.post('/api/accounts/:accountId/refresh', requireSession, refreshAccountBlogs);
  router.get('/api/overview', (req,res) => {
    if (!sessions.valid(token(req))) return res.status(401).json({error:'Sesi berakhir. Silakan masuk kembali.'});
    try {
      const accounts = (deps.listAccounts || listAccounts)().map(accountId => ({accountId, email:(deps.getAccountCredentials || getAccountCredentials)(accountId)?.email||null, authorized:!!(deps.getAccountCredentials || getAccountCredentials)(accountId)?.tokens?.refresh_token, blogs:(deps.getAccountBlogs || getAccountBlogs)(accountId).map(b=>({blogId:String(b.blogId),name:String(b.name || b.blogId),url:String(b.url || '')}))}));
      const schedules = (deps.loadSchedules || loadSchedules)().map(s=>({id:s.id, accountId:s.accountId,blogId:s.blogId,cron:s.cron,label:s.label || '',createdAt:s.createdAt || ''}));
      res.json({ version:pkg.version, accounts, schedules, server:{status:'running',port:req.socket.localPort,uptime:Math.floor(process.uptime())} });
    } catch { res.status(500).json({error:'Data workspace tidak dapat dibaca.'}); }
  });
  registerStudio(router, requireSession, local);
  app.use('/dashboard', router);
}
module.exports = { mountDashboard };
