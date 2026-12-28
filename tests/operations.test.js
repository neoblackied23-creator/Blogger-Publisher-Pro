'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-ops-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),ops=require('../lib/dashboard/operations'),q=require('../lib/dashboard/queue-safety'),seo=require('../lib/dashboard/advanced-seo'),r=require('../lib/dashboard/operations-report'),b=require('../scripts/private-backup.cjs');
cfg.saveAccountCredentials('alpha',{tokens:{refresh_token:'private-token'}});cfg.saveAccountBlogs('alpha',[{blogId:'1',name:'Alpha'}]);
const a=s.saveArticle({accountId:'alpha',blogId:'1',title:'Solar power basics',body:'Example [link](https://example.org) ![](https://example.org/photo.jpg)'});
const input={accountId:'alpha',blogId:'1',articleId:a.id};
after(()=>{s.stopJobs();fs.rmSync(home,{recursive:true,force:true});});
test('operations diagnostics mask credentials and dry run never writes',async()=>{
 const h=ops.deepHealth();assert.equal(h.authorizedBloggerAccounts,1);assert.equal(h.readyToPublish,false);assert.equal(h.storageWritable,true);assert.doesNotMatch(JSON.stringify(h),/private-token/);
 const t=ops.tokenStatus(input);assert.equal(t.refreshTokenPresent,true);assert.doesNotMatch(JSON.stringify(t),/private-token/);
 const before=JSON.stringify(s.getArticle(a.id));assert.equal(ops.dryRun(input).remoteWrite,false);assert.equal(JSON.stringify(s.getArticle(a.id)),before);
 assert.equal((await ops.testBlogger(input,()=>({blogs:{get:async()=>({data:{id:'1'}})}}))).authorized,true);
 assert.throws(()=>ops.dryRun({...input,blogId:'2'}));
});
test('persisted safe backoff and held ambiguous failures',()=>{
 const now=Date.now();s.queueArticle(a.id);assert.equal(q.record(a,{beforeProviderWrite:true,status:503},now).state,'retry-wait');assert.equal(q.eligible(a,now),false);assert.equal(q.eligible(a,now+60001),true);
 assert.equal(q.record(a,{response:{status:503}},now).state,'held');assert.equal(q.eligible(a,now+9999999),false);assert.throws(()=>q.release(input));assert.equal(q.release({...input,confirm:true}).released,true);assert.equal(q.eligible(a),true);
});
test('SEO audit finds lexical overlap and absent alt, no remote checks',()=>{
 s.saveArticle({...input,title:'Solar power guide',body:'Another article'});const x=seo.audit(input);assert.equal(x.keywordOverlap.length,1);assert.equal(x.linkSummary.unverified,1);assert.equal(x.missingAlt,1);
});
test('local CSV and opted-in Telegram count alert, deduplicated',async()=>{
 process.env.BP_TELEGRAM_BOT_TOKEN='123:fixture';process.env.BP_TELEGRAM_CHAT_ID='123';let sends=0;
 const send=async(url,init)=>{sends++;assert.match(url,/api.telegram.org/);assert.doesNotMatch(init.body,/private-token/);return{ok:true};};assert.equal((await r.alerts(send)).status,'baseline');
 s.log('publish','failed',{...input,tool:'=formula'});assert.equal((await r.alerts(send)).status,'accepted');assert.equal((await r.alerts(send)).status,'deduplicated');assert.equal(sends,1);assert.match(r.csv({days:7}),/'=formula/);assert.equal(r.report({days:7}).counts.failed,1);
});
test('private encrypted snapshot detects tampering and stages only to a new folder',()=>{
 const v=b.snapshot(cfg.BASE_DIR),password='fixture passphrase 123',cipher=b.encrypt(v,password);assert.equal(cipher.includes(Buffer.from('private-token')),false);assert.throws(()=>b.decrypt(cipher,'wrong passphrase 123'));const corrupt=Buffer.from(cipher);corrupt[corrupt.length-1]^=1;assert.throws(()=>b.decrypt(corrupt,password));const decoded=b.decrypt(cipher,password);assert.ok(b.validate(decoded).files);const dest=path.join(home,'restored');b.restore(decoded,dest);assert.ok(fs.existsSync(path.join(dest,'private-data')));assert.throws(()=>b.restore(decoded,dest));
});
