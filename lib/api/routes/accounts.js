'use strict';

const express = require('express');
const crypto = require('node:crypto');
const { google } = require('googleapis');
const {
  listAccounts,
  getAccountCredentials,
  saveAccountCredentials,
  updateAccountCredentials,
  deleteAccount,
  getAccountBlogs,
  saveAccountBlogs,
  accountExists,
} = require('../../multiconfig');
const { buildAuthClient, getCachedConfig } = require('../helpers/auth-client');

const router = express.Router();
const {local}=require('../helpers/request-security');

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Redirect URI yang HARUS didaftarkan di Google Cloud Console:
// http://localhost:1826/api/accounts/_callback
const pendingAuth = new Map();
const redirectUri = req => `http://localhost:${req.socket.localPort}/api/accounts/_callback`;

/**
 * Build an authenticated OAuth2 client for a given account.
 * Auto-saves new tokens when access token is refreshed.
 */

// GET /api/accounts — list all registered accounts
router.get('/', (req, res) => {
  const accounts = listAccounts().map(id => ({
    accountId: id,
    ...(getAccountCredentials(id)?.email?{email:getAccountCredentials(id).email}:{}),
    authorized: (() => {
      const c = getAccountCredentials(id);
      return !!(c && c.tokens && c.tokens.refresh_token);
    })(),
    blogs: getAccountBlogs(id),
  }));
  res.json({ accounts });
});

// POST /api/accounts/:accountId/auth — create account slot AND start OAuth in one step
function startAccountAuth(req, res) {
  const { accountId } = req.params;
  if (accountId === '_callback' || /^google-[a-f0-9]{40}$/.test(accountId)) return res.status(400).json({ error: 'Use the Google dashboard connection for this account ID.' });

  if (!accountId || accountId.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(accountId)) {
    return res.status(400).json({ error: 'accountId must be alphanumeric (a-z, 0-9, _, -).' });
  }

  const config = getCachedConfig();
  if (!config.clientId || !config.clientSecret) {
    return res.status(500).json({
      error: 'CLIENT_ID and CLIENT_SECRET not configured.',
      hint: 'Run "blogger-publisher auth" first to set up global credentials.',
    });
  }

  const oauth2Client = new google.auth.OAuth2(
    config.clientId,
    config.clientSecret,
    redirectUri(req)
  );

  const now = Date.now();
  for (const [state, entry] of pendingAuth) if (entry.expires <= now) pendingAuth.delete(state);
  if (pendingAuth.size >= 100) return res.status(429).json({error:'Too many pending OAuth requests.'});
  const state = crypto.randomBytes(32).toString('hex');
  const verifier=crypto.randomBytes(32).toString('base64url');
  pendingAuth.set(state, { accountId, verifier, expires: now + 10 * 60 * 1000 });
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: [
      'https://www.googleapis.com/auth/blogger',
      'https://www.googleapis.com/auth/drive.file',
    ],
    prompt: 'consent',
    state,
    code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method:'S256',
  });

  // Pre-create the account slot
  if (!accountExists(accountId)) {
    saveAccountCredentials(accountId, { status: 'pending_auth' });
  }

  res.json({
    accountId,
    status: 'pending_auth',
    authUrl,
    instructions: [
      '1. Make sure this URL is in your Google Cloud Console authorized redirect URIs:',
      `   ${redirectUri(req)}`,
      '2. Open authUrl in your browser.',
      '3. Log in with the Google account you want to authorize.',
      '4. The callback will automatically save credentials.',
    ],
  });
}
router.post('/:accountId/auth', startAccountAuth);

// POST /api/accounts — kept for backward compat, redirects to /:id/auth pattern
router.post('/', (req, res) => {
  const { accountId } = req.body;
  if (!accountId) return res.status(400).json({ error: 'accountId is required.' });
  res.json({
    message: `Use POST /api/accounts/${accountId}/auth to authorize this account.`,
    hint: 'Account creation and auth are combined into a single step.',
  });
});

// GET /api/accounts/_callback — OAuth2 callback handler
router.get('/_callback', async (req, res) => {
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  if(!local(req))return res.status(403).type('text').send('Callback OAuth legacy harus dari browser lokal.');
  const { code, state } = req.query;
  const indexMonitor=require('../../dashboard/index-monitor');
  if(indexMonitor.isPending(state)){
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    if(!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||''))return res.status(403).send('Callback Index Monitor harus dari browser lokal.');
    try{await indexMonitor.finishOAuth(state,code,redirectUri(req));return res.type('text').send('Index Monitor terhubung. Kredensial Blogger dan Search Console lama tidak diubah. Kembali ke dashboard.');}
    catch(e){return res.status(e.studioError?e.status:502).type('text').send(e.studioError?e.message:'Otorisasi Index Monitor gagal.');}
  }
  const searchConsole=require('../../dashboard/search-console');
  if(searchConsole.isPending(state)){
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
    if(!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||''))return res.status(403).send('Callback Search Console harus diterima dari browser lokal.');
    try{await searchConsole.finishOAuth(state,code,redirectUri(req));return res.type('text').send('Search Console terhubung. Kredensial Blogger tidak berubah. Kembali ke dashboard dan muat ulang.');}
    catch(e){return res.status(e.studioError?e.status:502).type('text').send(e.studioError?e.message:'Otorisasi Search Console gagal.');}
  }
  const entry = typeof state === 'string' ? pendingAuth.get(state) : null;
  if (!entry || entry.expires <= Date.now() || typeof code !== 'string' || !code) {
    return res.status(400).send('Invalid or expired OAuth state. Start authorization again.');
  }
  pendingAuth.delete(state);
  const { accountId } = entry;

  const config = getCachedConfig();
  const oauth2Client = new google.auth.OAuth2(
    config.clientId,
    config.clientSecret,
    redirectUri(req)
  );

  try {
    const { tokens } = await oauth2Client.getToken({code,codeVerifier:entry.verifier});
    oauth2Client.setCredentials(tokens);

    // Save credentials FIRST, so auth succeeds even if blog fetch fails
    if(!tokens.refresh_token)throw Error('Refresh token missing.');
    updateAccountCredentials(accountId,old=>({...old,tokens,oauthClient:{clientId:config.clientId,clientSecret:config.clientSecret,redirectUri:redirectUri(req)}}));

    // Fetch and cache all blogs for this account
    const blogger = google.blogger({ version: 'v3', auth: oauth2Client });
    const blogsRes = await blogger.blogs.listByUser({ userId: 'self' });
    const blogs = (blogsRes.data.items || []).map(b => ({
      blogId: b.id,
      name: b.name,
      url: b.url,
    }));

    const selected=getAccountCredentials(accountId)?.selectedBlogIds;
    saveAccountBlogs(accountId, Array.isArray(selected)?blogs.filter(b=>selected.includes(String(b.blogId))):blogs);

    res.send(`
      <html><body style="font-family:sans-serif;text-align:center;padding:40px">
        <h2>✅ Account "${escHtml(accountId)}" authorized!</h2>
        <p>Found <strong>${blogs.length}</strong> blog(s):</p>
        <ul style="text-align:left;display:inline-block">
          ${blogs.map(b => `<li><strong>${escHtml(b.name)}</strong> — <a href="${escHtml(b.url)}">${escHtml(b.url)}</a></li>`).join('')}
        </ul>
        <p style="color:green">Credentials saved. You can close this tab.</p>
      </body></html>
    `);
  } catch (err) {
    res.status(500).send(`<html><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>❌ OAuth Error</h2><p>Otorisasi gagal. Ulangi koneksi dari aplikasi.</p></body></html>`);
  }
});

// DELETE /api/accounts/:accountId — remove an account and all its data
router.delete('/:accountId', (req, res) => {
  const { accountId } = req.params;
  if (accountId === '_callback') return res.status(400).json({ error: 'Invalid accountId.' });
  const deleted = deleteAccount(accountId);
  if (!deleted) return res.status(404).json({ error: `Account "${accountId}" not found.` });
  res.json({ accountId, status: 'deleted' });
});

// GET /api/accounts/:accountId/blogs — return cached blog list
router.get('/:accountId/blogs', (req, res) => {
  const { accountId } = req.params;
  if (accountId === '_callback') return res.status(400).json({ error: 'Invalid accountId.' });
  if (!accountExists(accountId)) return res.status(404).json({ error: `Account "${accountId}" not found.` });

  const creds = getAccountCredentials(accountId);
  if (!creds || !creds.tokens) {
    return res.status(401).json({
      error: `Account "${accountId}" not authorized yet.`,
      hint: `Call POST /api/accounts/${accountId}/auth to start the OAuth flow.`
    });
  }

  const blogs = getAccountBlogs(accountId);
  res.json({ accountId, blogs });
});

// POST /api/accounts/:accountId/blogs/refresh — re-fetch blog list from Google
async function refreshAccountBlogs(req, res) {
  const { accountId } = req.params;
  if (accountId === '_callback') return res.status(400).json({ error: 'Invalid accountId.' });
  if (!accountExists(accountId)) return res.status(404).json({ error: `Account "${accountId}" not found.` });

  const creds = getAccountCredentials(accountId);
  if (!creds || !creds.tokens) {
    return res.status(401).json({ error: `Account "${accountId}" not authorized.` });
  }

  try {
    const authClient = buildAuthClient(accountId, creds);
    const blogger = google.blogger({ version: 'v3', auth: authClient });
    const blogsRes = await blogger.blogs.listByUser({ userId: 'self' });
    const blogs = (blogsRes.data.items || []).filter(b=>!Array.isArray(creds.selectedBlogIds)||creds.selectedBlogIds.includes(b.id)).map(b => ({
      blogId: b.id, name: b.name, url: b.url,
    }));
    const previous=require("../../multiconfig").getAccountBlogs(accountId);
    require("../../dashboard/blog-domain").observeAccountRefresh(accountId,previous,blogs);
    saveAccountBlogs(accountId, blogs);
    res.json({ accountId, blogs, refreshed: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
router.post('/:accountId/blogs/refresh', refreshAccountBlogs);
module.exports = router;
module.exports.startAccountAuth = startAccountAuth;
module.exports.refreshAccountBlogs = refreshAccountBlogs;
