'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc91-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),standard=require('../lib/dashboard/news-writing-standard'),news=require('../lib/dashboard/news-editorial'),muse=require('../lib/dashboard/muse'),discovery=require('../lib/dashboard/news-discovery'),rewrite=require('../lib/dashboard/rewrite');
const scope={accountId:'owner',blogId:'1'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1']});cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://example.com/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC91 international checklist examines headline and lead, not an image, heading or developing-story note',()=>{
 const r=standard.inspect({title:'Local Transit Authority Opens New Rail Service for Commuters',body:'![Train](https://example.org/train.jpg)\n\n*Developing story: Updated today.*\n\n## New transport service\n\nThe local transit authority opened its new rail service on Monday, according to the city.\n\nMore details.'});
 assert.equal(r.headline.withinSuggestedRange,true);assert.match(r.lead.preview,/^The local transit/);assert.equal(r.lead.fiveWOneH,'manual-review');
 assert.ok(standard.inspect({title:'The Best Ever',body:'## Heading'}).recommendations.length>=2);
});
test('RC91 standard flows into news briefs, saved task, legacy claim, and news rewrites without affecting generic writing',()=>{
 const b=discovery.brief({...scope,topic:'Rail infrastructure',region:'US',language:'en'});assert.match(b.editorialStandard,/inverted pyramid/);
 const t=discovery.createTask({...scope,topic:'Rail infrastructure',region:'US',language:'en'});assert.match(t.editorialPrompt,/inverted pyramid/);
 s.mutate('muse-tasks',[],rows=>rows.map(x=>x.id===t.id?{...x,editorialPrompt:'Legacy prompt'}:x));
 assert.match(muse.claim(t.id).editorialPrompt,/inverted pyramid/);
 const generic=muse.create({...scope,topics:['A general craft article']})[0];assert.doesNotMatch(generic.editorialPrompt,/International news editorial guide/);
 const a=s.saveArticle({...scope,newsArticle:true,title:'Local Rail Authority Expands Service Across City',body:'A rail route opened. [Source](https://other.example/report)'});
 assert.match(rewrite.create({...scope,mode:'rewrite',articleId:a.id}).prompt,/inverted pyramid/);
 assert.equal(news.auditArticle(a).editorialStandard.lead.found,true);
 assert.equal(news.auditArticle({...a,id:'generic',newsArticle:false,newsEditorial:undefined,labels:[]}).editorialStandard,null);
});
