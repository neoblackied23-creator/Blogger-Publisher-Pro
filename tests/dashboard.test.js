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
const admin=require('../lib/dashboard/admin');
const credentials={username:'admin-test',password:'fixture-pass-12345'};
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
test('session TTL, remember, logout, and credential rotation',()=>{
 let time=0, revision='initial';const s=createSessions({getRevision:()=>revision,now:()=>time,ttl:10,rememberTtl:100});
 const normal=s.issue(),remember=s.issue(true);assert.equal(normal.maxAge,10);assert.equal(remember.maxAge,100);time=11;assert.equal(s.valid(normal.token),false);assert.equal(s.valid(remember.token),true);revision='new';assert.equal(s.valid(remember.token),false);const third=s.issue();s.logout(third.token);assert.equal(s.valid(third.token),false);
});
test('dashboard HTML and static assets load with CSP',async()=>{
  const r=await fetch(base);assert.equal(r.status,200);const html=await r.text();assert.match(html,/Blogger Publisher Pro/);assert.match(html,/data-view="social"/);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(r.headers.get('cache-control'),'no-store');
  for(const asset of ['app.js','style.css','social.js','native-social.js','facebook-personal.js','native-publish.js','repurpose.js','social-calendar.js','muse-social.js','monitoring.js'])assert.equal((await fetch(base+'/dashboard/assets/'+asset)).status,200);
});
test('existing API is still protected and functional',async()=>{
  const status=await fetch(base+'/api/status');assert.equal(status.status,200);assert.equal(status.headers.get('cache-control'),'no-store');assert.equal((await status.json()).port,server.address().port);assert.equal((await fetch(base+'/api/accounts')).status,401);
  const r=await fetch(base+'/api/accounts',{headers:{'X-API-Key':key}});assert.equal(r.status,200);assert.equal((await r.json()).accounts.length,2);
  assert.equal((await fetch(base+'/api/accounts/_callback?code=invalid&state=first')).status,400);
  assert.equal((await fetch(base+'/api/accounts/_callbackanything')).status,401);
});
test('dashboard rejects unauthenticated and cross-origin requests',async()=>{
  assert.equal((await fetch(base+'/dashboard/api/overview')).status,401);
  assert.equal((await fetch(base+'/dashboard/api/studio/social')).status,401);
  assert.equal((await post('/dashboard/api/studio/social/dispatch',{})).status,401);
  assert.equal((await fetch(base+'/dashboard/api/studio/repurpose?articleId=demo')).status,401);
  assert.equal((await post('/dashboard/api/studio/repurpose/generate',{})).status,401);
  assert.equal((await post('/dashboard/api/studio/repurpose/save',{})).status,401);
  assert.equal((await fetch(base+'/dashboard/api/studio/social-calendar')).status,401);
  assert.equal((await fetch(base+'/dashboard/api/studio/monitoring')).status,401);
  assert.equal((await post('/dashboard/api/studio/social-calendar',{})).status,401);
  assert.equal((await post('/dashboard/api/studio/social-calendar/fixture/change',{})).status,401);
  assert.equal((await fetch(base+'/dashboard/api/native-social')).status,401);
  assert.equal((await post('/dashboard/api/native-social/google/connect',{})).status,401);
  assert.equal((await fetch(base+'/dashboard/oauth/google/callback?state=bad&code=fake')).status,403);
  assert.equal((await post('/dashboard/api/login',{key})).status,409);
  admin.setAdmin(credentials.username,credentials.password);
  assert.equal((await post('/dashboard/api/login',{key})).status,401);
  assert.equal((await post('/dashboard/api/login',{...credentials,password:'incorrect-password'})).status,401);
  assert.equal((await post('/dashboard/api/login',credentials,{Origin:'https://evil.example'})).status,403);
  assert.equal((await post('/dashboard/api/accounts/first/connect',{})).status,401);
});
test('login uses HttpOnly strict cookie; overview isolates accounts and redacts tokens',async()=>{
  const login=await post('/dashboard/api/login',credentials);
  assert.equal(login.status,200);const full=login.headers.get('set-cookie');assert.match(full,/HttpOnly/);assert.match(full,/SameSite=Strict/);assert.match(full,/Path=\/dashboard/);cookie=full.split(';')[0];
  const r=await fetch(base+'/dashboard/api/overview',{headers:{Cookie:cookie}});assert.equal(r.status,200);const raw=await r.text();const data=JSON.parse(raw);
  assert.equal(data.accounts.length,2);assert.deepEqual(data.accounts.map(x=>[x.accountId,x.blogs[0].blogId]),[['first','123'],['second','456']]);assert.equal(data.schedules.length,1);assert.equal(data.version,require('../package.json').version);assert.doesNotMatch(raw,/fixture-first|fixture-second|private\/path|refresh_token/);
  assert.equal((await fetch(base+'/api/accounts',{headers:{Cookie:cookie}})).status,401);
  assert.equal((await fetch(base+'/dashboard/api/studio/social',{headers:{Cookie:cookie}})).status,200);
  const cal=await fetch(base+'/dashboard/api/studio/social-calendar?month=2027-01',{headers:{Cookie:cookie}});assert.equal(cal.status,200);assert.equal((await cal.json()).timezone,'Asia/Jakarta');
  const mon=await fetch(base+'/dashboard/api/studio/monitoring?days=7',{headers:{Cookie:cookie}});assert.equal(mon.status,200);assert.equal((await mon.json()).trend.length,7);
});
test('authenticated repurpose HTTP workflow saves only local drafts',async()=>{
 const s=require('../lib/dashboard/studio');
 s.write('articles',[{id:'demo',accountId:'first',blogId:'123',title:'Demo',description:'Article fixture',remoteStatus:'published',remoteUrl:'https://example.test/demo'}]);
 const headers={Cookie:cookie};
 const res=await post('/dashboard/api/studio/repurpose/generate',{articleId:'demo',hashtags:['Blog']},headers);assert.equal(res.status,200);
 const r=await res.json();assert.equal(r.variants.length,13);
 assert.equal((await post('/dashboard/api/studio/repurpose/save',{articleId:'demo',variants:r.variants},{...headers,Origin:'https://evil.example'})).status,403);
 assert.equal((await post('/dashboard/api/studio/repurpose/save',{articleId:'demo',variants:r.variants},headers)).status,200);
 const saved=await fetch(base+'/dashboard/api/studio/repurpose?articleId=demo',{headers});assert.equal(saved.status,200);assert.equal((await saved.json()).draft.variants.length,13);
 assert.deepEqual(s.read('native-publications',[]),[]);assert.deepEqual(s.read('social-dispatch',[]),[]);
});
test('account connect starts OAuth with distinct random state, local callback, no real Google call',async()=>{
  const headers={Cookie:cookie};const r1=await post('/dashboard/api/accounts/newone/connect',{},headers);assert.equal(r1.status,200);const a=new URL((await r1.json()).authUrl);
  const r2=await post('/dashboard/api/accounts/newtwo/connect',{},headers);assert.equal(r2.status,200);const b=new URL((await r2.json()).authUrl);
  assert.equal(a.hostname,'accounts.google.com');assert.match(a.searchParams.get('state'),/^[a-f0-9]{64}$/);assert.notEqual(a.searchParams.get('state'),b.searchParams.get('state'));assert.equal(a.searchParams.get('redirect_uri'),'http://localhost:'+server.address().port+'/api/accounts/_callback');
  assert.deepEqual(cfg.getAccountCredentials('newone'),{status:'pending_auth'});
  assert.equal((await post('/dashboard/api/accounts/no-such/refresh',{},headers)).status,404);
});
test('RC74 News Discovery HTTP routes require auth and provide Muse-only brief without YouTube credentials',async()=>{
 const scope={accountId:'first',blogId:'123'},url='/dashboard/api/studio/news/profile?'+new URLSearchParams(scope),headers={Cookie:cookie};
 assert.equal((await fetch(base+url)).status,401);
 const result=await fetch(base+url,{headers});assert.equal(result.status,200);assert.equal((await result.json()).region,'US');
 const brief=await post('/dashboard/api/studio/news/brief',{...scope,topic:'News fixture'},headers);assert.equal(brief.status,200);assert.equal((await brief.json()).sources.length,3);
 assert.equal((await post('/dashboard/api/studio/news/profile',{...scope,region:'GB'},{...headers,Origin:'https://evil.example'})).status,403);
});
test('RC75 YouTube key dashboard routes are session protected and write-only',async()=>{
 const url='/dashboard/api/studio/news/youtube-settings',headers={Cookie:cookie},key='fixture-secret-youtube-key';
 assert.equal((await fetch(base+url)).status,401);assert.equal((await post(url,{key})).status,401);
 assert.equal((await post(url,{key},{...headers,Origin:'https://evil.example'})).status,403);
 const saved=await post(url,{key},headers);assert.equal(saved.status,200);assert.ok(!(await saved.text()).includes(key));
 const status=await fetch(base+url,{headers});assert.equal(status.status,200);const data=await status.json();assert.equal(data.source,'dashboard');assert.ok(!JSON.stringify(data).includes(key));
 const profile=await fetch(base+'/dashboard/api/studio/news/profile?accountId=first&blogId=123',{headers});assert.equal((await profile.json()).youtubeKeyConfigured,true);
 assert.equal((await post(url,{clear:true},headers)).status,200);
});
test('logout revokes session',async()=>{
  assert.equal((await post('/dashboard/api/logout',{},{Cookie:cookie})).status,200);assert.equal((await fetch(base+'/dashboard/api/overview',{headers:{Cookie:cookie}})).status,401);
});

test('admin change requires old password, invalidates every session and preserves API key',async()=>{
 const login=await post('/dashboard/api/login',{...credentials,remember:true});assert.equal(login.status,200);
 assert.match(login.headers.get('set-cookie'),/Max-Age=2592000/);const c=login.headers.get('set-cookie').split(';')[0];
 assert.equal((await post('/dashboard/api/admin',{username:'renamed',currentPassword:'incorrect-password',newPassword:'new-fixture-pass-123'},{Cookie:c})).status,401);
 const updated=await post('/dashboard/api/admin',{username:'renamed',currentPassword:credentials.password,newPassword:'new-fixture-pass-123'},{Cookie:c});assert.equal(updated.status,200);
 assert.equal((await fetch(base+'/dashboard/api/overview',{headers:{Cookie:c}})).status,401);
 assert.equal((await post('/dashboard/api/login',credentials)).status,401);
 assert.equal((await post('/dashboard/api/login',{username:'renamed',password:'new-fixture-pass-123'})).status,200);
 assert.equal(cfg.getOrCreateApiKey(),key);assert.equal(cfg.listAccounts().length,4);
 const raw=fs.readFileSync(path.join(cfg.BASE_DIR,'dashboard-admin.json'),'utf8');assert.doesNotMatch(raw,/new-fixture-pass-123|fixture-pass-12345/);
});
test('RC50 all dashboard navigation and declared static assets are compatible',async()=>{
 const html=await(await fetch(base)).text(),ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'duplicate DOM IDs');
 const nav=[...new Set([...html.matchAll(/\bdata-view="([^"]+)"/g)].map(m=>m[1]))];
 for(const view of nav)assert.ok(ids.includes('view-'+view),'missing view: '+view);
 const files=[...new Set([...html.matchAll(/(?:src|href)="\/dashboard\/assets\/([a-z0-9.-]+)"/g)].map(m=>m[1]))];
 for(const f of files){const r=await fetch(base+'/dashboard/assets/'+f);assert.equal(r.status,200,f);const contents=await r.text();if(f.endsWith('.js'))assert.doesNotThrow(()=>new (require('node:vm').Script)(contents,{filename:f}));}
});
