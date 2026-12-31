'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc90-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),rw=require('../lib/dashboard/rewrite'),f=require('../lib/dashboard/numeric-facts'),news=require('../lib/dashboard/news-editorial');
const scope={accountId:'owner',blogId:'1'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1']});cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://example.com/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC90 compare currency, scale, percent, units, sign, dates and ranges without confusing identical digits',()=>{
 const before='USD 25 million; 25%; 50 kWh; -5; 28 December 2026; 10–15 km; 12:30 UTC.';
 const edited='EUR 25 billion; 25 percentage points; 50 kW; 5; 29 December 2026; 10–16 km; 12:30 GMT.';
 const r=f.compare(before,edited);
 assert.equal(r.removed.length,7);assert.equal(r.added.length,7);assert.equal(r.requiresReview,true);
 assert.equal(f.compare('25 percent; 20 kilograms; 28 December 2026; Rp 100 juta','25 persen; 20 kg; 28 Desember 2026; IDR 100 million').requiresReview,false);
 assert.equal(f.compare('25%','25').requiresReview,true);
 assert.equal(f.compare('20 kg','20kg').requiresReview,false);
 assert.equal(f.compare('1,200','1.200').requiresReview,true);
});
test('RC90 ignores URL path digits, image alt, HTML attributes, code and list markers, preserves inline markup numbers',()=>{
 const source='1. Growth **25**% [Source](https://news.example/2026/999)\n\n![Photo 500](https://image.example/600.png)\n\n<span title="500">USD 20 million.</span> `12345`\n\nhttps://example.org/67890';
 const values=[...f.scan(f.visible(source)).values.values()];
 assert.deepEqual(values,['25%','USD 20 million']);
 assert.deepEqual(f.compare('25\nkg of material','25').removed,[]);
 assert.equal(f.scan(Array.from({length:501},(_,i)=>String(i)).join('\n')).truncated,true);
});
test('RC90 rewritten news with changed numeric expressions requires specific preview acknowledgment; save and legacy generic flow remain usable',()=>{
 const a=s.saveArticle({...scope,newsArticle:true,title:'Charging rises 25%',body:'The equipment costs USD 30 million. [Source](https://news.example/report)'});
 const x=rw.create({...scope,mode:'rewrite',articleId:a.id}),ctx={...scope,id:x.id};
 assert.match(x.prompt,/percentages versus percentage points/);
 const v=rw.save({...ctx,origin:'muse',title:'Charging rises 25',body:'The equipment costs EUR 30 million. [Source](https://news.example/report)'}),args={...ctx,versionId:v.id};
 const c=rw.compare(args);assert.equal(c.numericFacts.confirmationRequired,true);assert.deepEqual(c.numericFacts.title.removed,['25%']);assert.deepEqual(c.numericFacts.body.added,['EUR 30 million']);
 assert.throws(()=>rw.apply({...args,action:'new-draft'}),/acknowledgeNumericChanges/);
 assert.throws(()=>rw.apply({...args,action:'new-draft',confirm:true,previewToken:'bad',acknowledgeNumericChanges:true}),/preview/);
 assert.throws(()=>rw.apply({...args,action:'new-draft',confirm:true,previewToken:c.previewToken}),/acknowledgeNumericChanges/);
 const applied=rw.apply({...args,action:'new-draft',confirm:true,previewToken:c.previewToken,acknowledgeNumericChanges:true});
 assert.equal(applied.status,'draft');assert.equal(s.getArticle(a.id).body,a.body);assert.ok(news.metadata(s.getArticle(applied.articleId)));
 assert.equal(rw.apply({...args,action:'new-draft'}).articleId,applied.articleId);
 const same=rw.save({...ctx,body:'Equipment costs USD 30 million. [Source](https://news.example/report)'});
 assert.equal(rw.compare({...ctx,versionId:same.id}).numericFacts.confirmationRequired,false);
});
test('RC90 news audit includes typed source-note discrepancies, without treating incomplete notes as error',()=>{
 const a=s.saveArticle({...scope,title:'New report 25%',body:'The figure is USD 30 million. [Source](https://news.example/report)'},undefined,{newsEditorial:{sourceHints:[{notes:'25 percent and EUR 30 million'}]}});
 const r=news.auditArticle(a),n=r.factHints.numericExpressions;assert.deepEqual(n.notInNotes,['USD 30 million']);assert.deepEqual(n.notInArticle,['EUR 30 million']);assert.equal(r.policyVerified,false);
});
