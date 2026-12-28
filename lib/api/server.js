'use strict';

const express = require('express');
const { getOrCreateApiKey } = require('../multiconfig');
const { apiKeyAuth } = require('./middleware/auth');
const accountsRouter = require('./routes/accounts');
const publishRouter = require('./routes/publish');
const { router: schedulesRouter, restoreSchedules } = require('./routes/schedules');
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
  app.use(express.json({ limit:'512kb' }));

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
      port,
      docs: `http://localhost:${port}/api/status`,
    });
  });

  // ── Protected routes (API key required) ────────────────────────────────────
  app.use('/api/accounts', apiKeyAuth, accountsRouter);
  app.use('/api/publish', apiKeyAuth, publishRouter);
  app.use('/api/schedules', apiKeyAuth, schedulesRouter);

  mountDashboard(app);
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
    console.error('[API Error]', err.message);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  });

  return app;
}

function startApiServer(port = DEFAULT_PORT) {
  const app = createApiServer();
  getOrCreateApiKey();

  // Bind to localhost only — not accessible from external network
  const server = app.listen(port, '127.0.0.1', (error) => {
    if (error) { console.error('Server failed to listen: ' + error.message); process.exitCode = 1; return; }
    // Restore jobs only after successfully binding the listening socket.
    restoreSchedules();
    restoreJobs();
    require('../dashboard/operations-report').start();
    automation.restore();
    socialCalendar.start();
    yieldStudio.start();
    wordpress.start();
    indexMonitor.start();
    longformBatch.start();
    longformDirector.start();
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
    stopJobs();
    require('../dashboard/operations-report').stop();
    automation.stop();
    socialCalendar.stop();
    yieldStudio.stop();
    wordpress.stop();
    indexMonitor.stop();
    longformBatch.stop();
    longformDirector.stop();
    server.close(() => process.exit(0));
    
    // Force shutdown if connections (like SSE) keep it alive too long
    setTimeout(() => {
      console.error('Force shutdown after timeout.');
      process.exit(1);
    }, 5000).unref();
  };
  process.once('SIGINT',shutdown);
  process.once('SIGTERM',shutdown);

  return server;
}

module.exports = { createApiServer, startApiServer, DEFAULT_PORT };
