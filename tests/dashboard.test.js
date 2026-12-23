'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'bp-dashboard-test-'));
process.env.HOME = tmp;
process.env.USERPROFILE = tmp;
process.env.CLIENT_ID = 'fixture-client.apps.googleusercontent.com';
process.env.CLIENT_SECRET = 'fixture-secret';
const { createApiServer } = require('../lib/api/server');
const { createSessions } = require('../lib/dashboard/session');
const cfg = require('../lib/multiconfig');
let server, base, key, cookie;
before(async () => {
  key=cfg.getOrCreateApiKey();
  for(const id of ['first','second']) {
    cfg.saveAccountCredentials(id,{tokens:{refresh_token:'fixture-'+id}});
    cfg.saveAccountBlogs(id,[{blogId:id==='first'?'123':'456',name:'Blog '+id,url:'https://'+id+'.blogspot.com'}]);
  }
  cfg.saveSchedules([{id:'fixture',accountId:'second',blogId:'456',cron:'0 8 * * *',label:'Test',filePath:'private/path'}]);
  const app=createApiServer();
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
  base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true});});
async function post(route,body,headers={}){return fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});}
test('session TTL, logout, invalidation on API key rotation',()=>{
  let time=0;let secret='correct';const s=createSessions({getKey:()=>secret,now:()=>time,ttl:10});
  assert.equal(s.login('bad'),null);const token=s.login(secret);assert.ok(s.valid(token));time=11;assert.equal(s.valid(token),false);const token2=s.login(secret);secret='new';assert.equal(s.valid(token2),false);const token3=s.login(secret);s.logout(token3);assert.equal(s.valid(token3),false);
});
test('dashboard HTML and static assets load with CSP',async()=>{
  const r=await fetch(base);assert.equal(r.status,200);assert.match(await r.text(),/Blogger Publisher Pro/);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  for(const asset of ['app.js','style.css'])assert.equal((await fetch(base+'/dashboard/assets/'+asset)).status,200);
});
test('existing API is still protected and functional',async()=>{
  assert.equal((await fetch(base+'/api/status')).status,200);assert.equal((await fetch(base+'/api/accounts')).status,401);
  const r=await fetch(base+'/api/accounts',{headers:{'X-API-Key':key}});assert.equal(r.status,200);assert.equal((await r.json()).accounts.length,2);
  assert.equal((await fetch(base+'/api/accounts/_callback?code=invalid&state=first')).status,400);
  assert.equal((await fetch(base+'/api/accounts/_callbackanything')).status,401);
});
test('dashboard rejects unauthenticated and cross-origin requests',async()=>{
  assert.equal((await fetch(base+'/dashboard/api/overview')).status,401);
  assert.equal((await post('/dashboard/api/login',{key:'wrong'})).status,401);
  assert.equal((await post('/dashboard/api/login',{key},{Origin:'https://evil.example'})).status,403);
  assert.equal((await post('/dashboard/api/accounts/first/connect',{})).status,401);
});
test('login uses HttpOnly strict cookie; overview isolates accounts and redacts tokens',async()=>{
  const login=await post('/dashboard/api/login',{key});
  assert.equal(login.status,200);const full=login.headers.get('set-cookie');assert.match(full,/HttpOnly/);assert.match(full,/SameSite=Strict/);assert.match(full,/Path=\/dashboard/);cookie=full.split(';')[0];
  const r=await fetch(base+'/dashboard/api/overview',{headers:{Cookie:cookie}});assert.equal(r.status,200);const raw=await r.text();const data=JSON.parse(raw);
  assert.equal(data.accounts.length,2);assert.deepEqual(data.accounts.map(x=>[x.accountId,x.blogs[0].blogId]),[['first','123'],['second','456']]);assert.equal(data.schedules.length,1);assert.equal(data.version,'1.6.0-beta.1');assert.doesNotMatch(raw,/fixture-first|fixture-second|private\/path|refresh_token/);
  assert.equal((await fetch(base+'/api/accounts',{headers:{Cookie:cookie}})).status,401);
});
test('account connect starts OAuth with distinct random state, local callback, no real Google call',async()=>{
  const headers={Cookie:cookie};const r1=await post('/dashboard/api/accounts/newone/connect',{},headers);assert.equal(r1.status,200);const a=new URL((await r1.json()).authUrl);
  const r2=await post('/dashboard/api/accounts/newtwo/connect',{},headers);assert.equal(r2.status,200);const b=new URL((await r2.json()).authUrl);
  assert.equal(a.hostname,'accounts.google.com');assert.match(a.searchParams.get('state'),/^[a-f0-9]{64}$/);assert.notEqual(a.searchParams.get('state'),b.searchParams.get('state'));assert.equal(a.searchParams.get('redirect_uri'),'http://localhost:'+server.address().port+'/api/accounts/_callback');
  assert.deepEqual(cfg.getAccountCredentials('newone'),{status:'pending_auth'});
  assert.equal((await post('/dashboard/api/accounts/no-such/refresh',{},headers)).status,404);
});
test('logout revokes session',async()=>{
  assert.equal((await post('/dashboard/api/logout',{},{Cookie:cookie})).status,200);assert.equal((await fetch(base+'/dashboard/api/overview',{headers:{Cookie:cookie}})).status,401);
});
