'use strict';
const express = require('express');
const path = require('node:path');
const { listAccounts, getAccountCredentials, getAccountBlogs, loadSchedules } = require('../multiconfig');
const { createSessions } = require('./session');
const admin = require('./admin');
const pkg = require('../../package.json');
const { startAccountAuth, refreshAccountBlogs } = require('../api/routes/accounts');
const { registerStudio } = require('./studio-routes');
const COOKIE = 'bp_dashboard_session';
const PUBLIC = path.join(__dirname, 'public');
function token(req) {
  return (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
}
function tls(req) { return req.secure || (req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::ffff:127.0.0.1') && req.headers['x-forwarded-proto'] === 'https'; }
function local(req) { return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host || ''); }
function sameSite(req) {
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return false;
  if (!req.headers.origin) return true;
  try { const origin = new URL(req.headers.origin); return origin.host === req.headers.host && origin.protocol === (tls(req) ? 'https:' : 'http:'); } catch { return false; }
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
  app.get('/', headers, (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));
  router.use(headers);
  router.get('/assets/app.js', (req,res) => res.sendFile(path.join(PUBLIC,'app.js')));
  router.get('/assets/automation.js', (req,res) => res.sendFile(path.join(PUBLIC,'automation.js')));
  router.get('/assets/social.js', (req,res) => res.sendFile(path.join(PUBLIC,'social.js')));
  router.get('/assets/muse.js', (req,res) => res.sendFile(path.join(PUBLIC,'muse.js')));
  router.get('/assets/studio.js', (req,res) => res.sendFile(path.join(PUBLIC,'studio.js')));
  router.get('/assets/style.css', (req,res) => res.sendFile(path.join(PUBLIC,'style.css')));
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
      const accounts = (deps.listAccounts || listAccounts)().map(accountId => ({accountId, authorized:!!(deps.getAccountCredentials || getAccountCredentials)(accountId)?.tokens?.refresh_token, blogs:(deps.getAccountBlogs || getAccountBlogs)(accountId).map(b=>({blogId:String(b.blogId),name:String(b.name || b.blogId),url:String(b.url || '')}))}));
      const schedules = (deps.loadSchedules || loadSchedules)().map(s=>({id:s.id, accountId:s.accountId,blogId:s.blogId,cron:s.cron,label:s.label || '',createdAt:s.createdAt || ''}));
      res.json({ version:pkg.version, accounts, schedules, server:{status:'running',port:req.socket.localPort,uptime:Math.floor(process.uptime())} });
    } catch { res.status(500).json({error:'Data workspace tidak dapat dibaca.'}); }
  });
  registerStudio(router, requireSession, local);
  app.use('/dashboard', router);
}
module.exports = { mountDashboard };
