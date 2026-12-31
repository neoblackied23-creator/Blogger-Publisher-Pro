'use strict';

const express = require('express');
const { getOrCreateApiKey } = require('../multiconfig');
const { apiKeyAuth } = require('./middleware/auth');
const accountsRouter = require('./routes/accounts');
const publishRouter = require('./routes/publish');
const { router: schedulesRouter, restoreSchedules, stopSchedules } = require('./routes/schedules');
const pkg = require('../../package.json');
const { mountDashboard } = require('../dashboard/routes');

const { restoreJobs, stopJobs } = require('../dashboard/studio');
const automation = require('../dashboard/automation');
const socialCalendar = require('../dashboard/social-calendar');
const yieldStudio=require('../dashboard/yield-studio');
const wordpress=require('../dashboard/wordpress');
const indexMonitor=require('../dashboard/index-monitor');
const longformBatch=require('../dashboard/longform-batch'),longformDirector=require('../dashboard/longform-director');
const { mountRemoteMcp } = require('../mcp/pro-server');
const DEFAULT_PORT = 1826;

function createApiServer() {
  const app = express();
  const migration=require('../dashboard/migration'),migrationMode=migration.locked();
  app.locals.migrationMode=migrationMode;
  if(migrationMode)app.use((req,res,next)=>{
    const p=req.path,m=req.method;
    const allowed=m==='GET'&&(p==='/'||p==='/api/status'||p.startsWith('/dashboard/assets/')||['/dashboard/api/session','/dashboard/api/overview','/dashboard/api/admin','/dashboard/api/migration/status'].includes(p))||
      m==='POST'&&['/dashboard/api/login','/dashboard/api/logout','/dashboard/api/migration/export','/dashboard/api/migration/verify','/dashboard/api/migration/drive'].includes(p);
    if(allowed)return next();return res.status(423).json({error:'Migration mode: worker, publishing dan perubahan data diblokir.'});
  });

  // ── Middleware ──────────────────────────────────────────────────────────────
  app.use('/dashboard/api/studio/media/inspect', express.json({ limit:'8mb' }));
  app.use('/dashboard/api/studio/media/optimize', express.json({ limit:'8mb' }));
  app.use('/dashboard/api/studio/media/upload', express.json({ limit:'8mb' }));
  app.use('/dashboard/api/studio/longform/import-preview',express.json({limit:'6mb'}));
  app.use('/dashboard/api/studio/longform/import-commit',express.json({limit:'6mb'}));
  app.use('/dashboard/api/studio/longform/illustration-save', express.json({limit:'8mb'}));
  app.use('/dashboard/api/studio/longform/cover-save', express.json({limit:'8mb'}));
  app.use('/dashboard/api/cdn/upload', express.json({ limit:'8mb' }));
  app.use('/dashboard/api/studio/restore', express.json({limit:'16mb'}));
  const json=express.json({limit:'512kb'});
  app.use((req,res,next)=>req.path==='/dashboard/api/migration/verify'?next():json(req,res,next));

  // CORS: localhost only — only set header if origin is local
  app.use((req, res, next) => {
    const origin = req.headers.origin || '';
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // ── Public routes (no auth required) ───────────────────────────────────────
  app.get('/api/status', (req, res) => {
    const port = req.socket.localPort || DEFAULT_PORT;
    res.set('Cache-Control', 'no-store');
    res.json({
      name: 'blogger-publisher Local API',
      version: pkg.version,
      status: 'running',
      migrationMode,
      port,
      docs: `http://localhost:${port}/api/status`,
    });
  });

  // ── Protected routes (API key required) ────────────────────────────────────
  app.use('/api/accounts', apiKeyAuth, accountsRouter);
  app.use('/api/publish', apiKeyAuth, publishRouter);
  app.use('/api/schedules', apiKeyAuth, schedulesRouter);

  mountDashboard(app,{migrationMode});
  mountRemoteMcp(app);

  // ── 404 handler ────────────────────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
  });

  // ── Global error handler ───────────────────────────────────────────────────
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (req.path === '/mcp') {
      const status=err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:500;
      return res.status(status).json({jsonrpc:'2.0',error:{code:status===400?-32700:-32603,message:status===413?'MCP request too large.':status===400?'Invalid MCP JSON.':'Internal MCP error.'},id:null});
    }
    if(req.path==='/dashboard/api/migration/verify')return res.status(err.type==='entity.too.large'?413:400).json({error:'Invalid or oversized archive request.'});
    console.error('[API Error]', err.message);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  });

  return app;
}

function startApiServer(port = DEFAULT_PORT) {
  const lockPath=require('node:path').join(require('../multiconfig').BASE_DIR,'server-worker.lock');
  const release=require('../sdk/process-lock').acquire(lockPath);
  process.once('exit',release);
  let app;try{app=createApiServer();getOrCreateApiKey();}catch(e){release();process.removeListener('exit',release);throw e;}


  // Bind to localhost only — not accessible from external network
  const server = app.listen(port, '127.0.0.1', (error) => {
    if (error) { release();process.removeListener('exit',release);console.error('Server failed to listen: ' + error.message); process.exitCode = 1; return; }
    // Restore jobs only after successfully binding the listening socket.
    const integrity=require('../dashboard/storage-integrity').inspect();
    if(!app.locals.migrationMode&&integrity.status!=='review-required'){
    restoreSchedules();
    restoreJobs();
    require('../dashboard/operations-report').start();
    automation.restore();
    socialCalendar.start();
    yieldStudio.start();
    wordpress.start();
    indexMonitor.start();
    require('../dashboard/blogger-sync').start();
    require('../dashboard/blog-domain').start();
    require('../dashboard/news-automation').start();
    require('../dashboard/news-media-schedule').start();
    longformBatch.start();
    longformDirector.start();
    require('../dashboard/migration').startAuto();
    }else console.warn('Migration mode or storage integrity issue: background jobs disabled; inspect storage before restarting.');
    const line = (text) => `│ ${text.padEnd(49)} │`;
    console.log('');
    console.log('┌───────────────────────────────────────────────────┐');
    console.log('│    🚀  Blogger Publisher — Local API Server        │');
    console.log('├───────────────────────────────────────────────────┤');
    console.log(line(`  URL     : http://localhost:${port}`));
    console.log(line(`  Version : v${pkg.version}`));
    console.log('├───────────────────────────────────────────────────┤');
    console.log(line('  Dashboard login: username and password'));
    console.log(line(`  Reset admin: Reset-Admin.cmd`));
    console.log('└───────────────────────────────────────────────────┘');
    console.log('');
    console.log(`  GET  http://localhost:${port}/api/status`);
    console.log(`  GET  http://localhost:${port}/api/accounts`);
    console.log(`  POST http://localhost:${port}/api/publish`);
    console.log(`  GET  http://localhost:${port}/api/schedules`);
    console.log('');
    console.log('  Press Ctrl+C to stop.');
    console.log('');
  });

  // Graceful shutdown
  const shutdown=() => {
    console.log('\n\n⏹️  Shutting down API server...');
    require('../dashboard/migration').stopAuto();
    stopSchedules();
    stopJobs();
    require('../dashboard/operations-report').stop();
    automation.stop();
    socialCalendar.stop();
    yieldStudio.stop();
    wordpress.stop();
    indexMonitor.stop();
    require('../dashboard/blogger-sync').stop();
    require('../dashboard/blog-domain').stop();
    require('../dashboard/news-automation').stop();
    require('../dashboard/news-media-schedule').stop();
    longformBatch.stop();
    longformDirector.stop();
    server.close(() => process.exit(0));
    
    // Force shutdown if connections (like SSE) keep it alive too long
    setTimeout(() => {
      console.error('Force shutdown after timeout.');
      process.exit(1);
    }, 5000).unref();
  };
  server.once('error',()=>{release();process.removeListener('exit',release);});
  process.once('SIGINT',shutdown);
  process.once('SIGTERM',shutdown);

  return server;
}

module.exports = { createApiServer, startApiServer, DEFAULT_PORT };
