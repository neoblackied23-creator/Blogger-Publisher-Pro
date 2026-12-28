'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-google-connect-'));process.env.HOME=home;process.env.USERPROFILE=home;
const g=require('../lib/dashboard/blogger-connect'),cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),{buildAuthClient}=require('../lib/api/helpers/auth-client');
const origin='https://blogger.example.test',c={origin,clientId:'fixture-web.apps.googleusercontent.com',clientSecret:'secret-fixture'};
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('Google connect validates configuration and masks client secret',()=>{
 assert.throws(()=>g.configure({...c,origin:'http://evil.example'}));assert.throws(()=>g.configure({...c,origin:origin+'/path'}));
 assert.equal(g.configure(c).redirectUri,origin+g.CALLBACK);assert.doesNotMatch(JSON.stringify(g.status()),/secret-fixture/);
 assert.equal(g.configure({...c,clientSecret:''}).configured,true);
});
test('browser-bound OAuth stages verified account, imports only chosen blogs and preserves selection on reconnect',async()=>{
 let valid=true,time=0;const flow=g.createFlow({validSession:t=>valid&&['a','b'].includes(t),now:()=>time,discoverer:async(c,code,verifier,nonce)=>{assert.equal(code,'demo');assert.ok(verifier&&nonce);return{sub:'fixture-sub',email:'fixture@example.test',tokens:{refresh_token:'private-token'},blogs:[{id:'1',name:'Blog 1',url:'https://one.example.test'},{id:'2',name:'Blog 2',url:'https://two.example.test'}]};}});
 assert.throws(()=>flow.start('bad',origin));assert.throws(()=>flow.start('a','https://wrong.test'));
 async function connect(){const r=flow.start('a',origin),url=new URL(r.authUrl),query={state:url.searchParams.get('state'),code:'demo'};assert.equal(url.searchParams.get('redirect_uri'),origin+g.CALLBACK);assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.ok(url.searchParams.get('nonce'));await assert.rejects(()=>flow.complete(query,'wrong',origin));await flow.complete(query,r.binding,origin);await assert.rejects(()=>flow.complete(query,r.binding,origin));}
 await connect();assert.equal(cfg.listAccounts().length,0);assert.equal(flow.preview('b').pending,false);assert.doesNotMatch(JSON.stringify(flow.preview('a')),/private-token|secret-fixture/);
 assert.throws(()=>flow.save('a',['3']));const x=flow.save('a',['1']);assert.deepEqual(cfg.getAccountBlogs(x.accountId).map(b=>b.blogId),['1']);
 assert.throws(()=>s.target(x.accountId,'2'));assert.equal(cfg.getAccountCredentials(x.accountId).oauthClient.clientId,c.clientId);
 const client=buildAuthClient(x.accountId,cfg.getAccountCredentials(x.accountId));client.emit('tokens',{access_token:'fixture-access'});assert.deepEqual(cfg.getAccountCredentials(x.accountId).selectedBlogIds,['1']);
 await connect();assert.equal(flow.preview('a').blogs[0].selected,true);flow.save('a',['2']);assert.equal(cfg.getAccountBlogs(x.accountId).length,2);
 await connect();time=600001;assert.equal(flow.preview('a').pending,false);assert.throws(()=>flow.save('a',['1']));
 valid=false;assert.throws(()=>flow.start('a',origin));
});
test('dashboard OAuth remote callback is browser-bound and selection is protected by admin session',async()=>{
 const express=require('express'),admin=require('../lib/dashboard/admin');admin.setAdmin('fixture-admin','fixture-password-1234');
 const app=express();app.use(express.json());require('../lib/dashboard/routes').mountDashboard(app,{bloggerDiscover:async()=>({sub:'http-fixture',email:'http@example.test',tokens:{refresh_token:'never-return'},blogs:[{id:'3',name:'Site A'},{id:'4',name:'Site B'}]})});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const req=(p,body,cookie)=>new Promise((resolve,reject)=>{const r=require('node:http').request(base+p,{method:body===undefined?'GET':'POST',headers:{Host:'blogger.example.test','X-Forwarded-Proto':'https','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})}},res=>{const parts=[];res.on('data',x=>parts.push(x));res.on('end',()=>resolve(new Response(Buffer.concat(parts),{status:res.statusCode,headers:res.headers})));});r.on('error',reject);r.end(body===undefined?undefined:JSON.stringify(body));});
 try{
 const prefix='/dashboard/api/blogger-connect/';
 assert.equal((await req(prefix+'start',{})).status,401);
 const login=await req('/dashboard/api/login',{username:'fixture-admin',password:'fixture-password-1234'});assert.equal(login.status,200);const sess=login.headers.get('set-cookie').split(';')[0];
 const start=await req(prefix+'start',{},sess);assert.equal(start.status,200,await start.clone().text());const cookie=start.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Lax/);assert.match(cookie,/Secure/);
 const url=new URL((await start.json()).authUrl);const cb=g.CALLBACK+'?code=fake&state='+encodeURIComponent(url.searchParams.get('state'));
 assert.equal((await req(cb)).status,403);assert.equal((await req(cb,undefined,cookie.split(';')[0])).status,303);
 assert.equal((await req(prefix+'preview')).status,401);const preview=await (await req(prefix+'preview',undefined,sess)).json();assert.equal(preview.blogs.length,2);
 const result=await req(prefix+'save',{blogIds:['4']},sess);assert.equal(result.status,200);const j=await result.json();assert.deepEqual(j.blogs.map(x=>x.blogId),['4']);assert.doesNotMatch(JSON.stringify(j),/never-return/);
 }finally{await new Promise(r=>server.close(r));}
});
