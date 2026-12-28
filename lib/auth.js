const { google } = require('googleapis');
const express = require('express');
const { loadConfig } = require('./config');
const { saveAccountCredentials, getAccountCredentials, listAccounts, saveAccountBlogs } = require('./multiconfig');
const crypto = require('node:crypto');
const pc = require('picocolors');

const SCOPES = [
  'https://www.googleapis.com/auth/blogger',
  'https://www.googleapis.com/auth/drive.file'
];

function getOAuthClient() {
  const config = loadConfig();
  const { clientId, clientSecret } = config;
  
  if (!clientId || !clientSecret) {
    console.error(pc.red("❌ ERROR: Pastikan CLIENT_ID dan CLIENT_SECRET sudah diset di config/env!"));
    process.exit(1);
  }

  return new google.auth.OAuth2(
    clientId,
    clientSecret,
    'http://localhost:3030/oauth2callback'
  );
}

function runAuthFlow(accountId) {
  if (!accountId || !/^[a-zA-Z0-9_-]{1,64}$/.test(accountId) || /^google-[a-f0-9]{40}$/.test(accountId)) {
    console.error(pc.red("❌ ERROR: Account ID harus dispesifikasikan (contoh: blogger-publisher auth my-account)"));
    process.exit(1);
  }

  const app = express();
  const port = 3030;
  const oauth2Client = getOAuthClient();

  const state=crypto.randomBytes(32).toString('hex');
  let used=false;
  const authUrl = oauth2Client.generateAuthUrl({
    state,
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES
  });

  console.log(pc.cyan("\n========================================="));
  console.log(pc.white(`🔒 Buka URL ini di browser Anda untuk login akun: ${pc.bold(accountId)}`));
  console.log(pc.green(authUrl));
  console.log(pc.cyan("=========================================\n"));

  app.get('/oauth2callback', async (req, res) => {
    const code = req.query.code;
    if (code && req.query.state===state && !used) {
      used=true;
      try {
        const { tokens } = await oauth2Client.getToken(code);
        
        const credentials = {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            scope: tokens.scope,
            token_type: tokens.token_type,
            expiry_date: tokens.expiry_date
        };

        const old=getAccountCredentials(accountId)?.tokens||{};
        saveAccountCredentials(accountId,{tokens:{...old,...Object.fromEntries(Object.entries(credentials).filter(([,v])=>v!==undefined))}});
        oauth2Client.setCredentials({...old,...tokens});
        try {const r=await google.blogger({version:'v3',auth:oauth2Client}).blogs.listByUser({userId:'self'});saveAccountBlogs(accountId,(r.data.items||[]).map(b=>({blogId:b.id,name:b.name,url:b.url})));}catch{}
        
        console.log(pc.green(`\n✅ SUKSES! Anda berhasil mendapatkan token.`));
        console.log(pc.green(`✅ Kredensial berhasil disimpan untuk akun: ${accountId}`));
        
        res.send(`
          <div style="font-family: sans-serif; padding: 2rem;">
            <h1 style="color: green;">Login Sukses!</h1>
            <p>Kredensial telah disimpan dengan aman untuk akun: <b>${accountId}</b>.</p>
            <p>Anda bisa menutup tab ini dan kembali ke terminal.</p>
          </div>
        `);
        
        setTimeout(() => {
          process.exit(0);
        }, 1000);
      } catch (error) {
        console.error(pc.red("❌ Error mendapatkan token:"), error.message);
        res.status(500).send('Error mendapatkan token.');
        setTimeout(() => process.exit(1), 1000);
      }
    } else {
      res.send('Tidak ada code oauth2.');
    }
  });

  app.listen(port, '127.0.0.1', () => {
    console.log(pc.dim(`Menunggu otentikasi di http://localhost:${port}...`));
  });
}

function getAuthenticatedClient(){
  const id=process.env.BLOGGER_ACCOUNT_ID;
  const accounts=listAccounts().filter(a=>getAccountCredentials(a)?.tokens?.refresh_token);
  if(id||accounts.length===1) {const account=id||accounts[0], creds=getAccountCredentials(account);if(!creds?.tokens?.refresh_token)throw Error('Selected account is not authorized.');return require('./api/helpers/auth-client').buildAuthClient(account,creds);}
  const config=loadConfig();
  if(!accounts.length&&config.refreshToken&&config.clientId&&config.clientSecret){const client=new google.auth.OAuth2(config.clientId,config.clientSecret);client.setCredentials({refresh_token:config.refreshToken});return client;}
  throw Error('Set BLOGGER_ACCOUNT_ID for legacy MCP tools when multiple accounts are configured. Use /mcp for explicit multi-account Studio tools.');
}
module.exports = { runAuthFlow, getAuthenticatedClient };
