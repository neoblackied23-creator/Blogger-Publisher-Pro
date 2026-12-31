'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-rc89-'));process.env.HOME=home;process.env.USERPROFILE=home;
const cfg=require('../lib/multiconfig'),s=require('../lib/dashboard/studio'),index=require('../lib/dashboard/remote-link-index'),il=require('../lib/dashboard/internal-links'),seo=require('../lib/dashboard/seo');
const scope={accountId:'owner',blogId:'1'};
cfg.saveAccountCredentials('owner',{tokens:{refresh_token:'fixture'},selectedBlogIds:['1']});
cfg.saveAccountBlogs('owner',[{blogId:'1',name:'News',url:'https://example.com/'}]);
after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('RC89 BYD fixture excludes incidental news matches and shares canonical recommendations',async()=>{
 const titles=['After Havana strikes, what comes next for United States policy','Major US Citizenship Fee Change After Legal Pressure','Weather conditions lead to power outages in March','Wall Street faces credit pressure','Electric vehicle fast charging advances','BYD charging technology expands','How to lower monthly utility bills'];
 const posts=titles.map((title,i)=>({id:'p'+i,status:'LIVE',title,url:'https://example.com/p'+i,labels:['United States','World','News']}));
 await index.sync(scope,()=>({posts:{list:async()=>({data:{items:posts}})}}));
 const input={...scope,title:'BYD fast charging meets US tariff wall',body:'Electric vehicle fast charging advances are attracting attention. BYD faces a tariff wall.\n\nAfter policy changes, United States credit pressure and legal fees can affect consumers. March weather can lead to power outages.\n\nMonthly utility bills also vary. [Existing reference](https://example.com/p6)',newsArticle:true};
 const a=s.saveArticle(input),r=il.suggest({...scope,id:a.id}),audit=seo.audit(a);
 assert.deepEqual(r.suggestions.map(x=>x.title),audit.links.map(x=>x.title));
 assert.ok(r.suggestions.some(x=>x.title===titles[4]&&x.anchor==='Electric vehicle fast charging advances'));
 assert.ok(r.suggestions.some(x=>x.title===titles[5]&&!x.anchor));
 assert.ok(r.suggestions.every(x=>[titles[4],titles[5]].includes(x.title)));
 assert.equal(audit.markdown,'');
 const body=il.augmentDraft(input);assert.match(body,/\[Electric vehicle fast charging advances\]\(https:\/\/example.com\/p4\)/);assert.doesNotMatch(body,/Baca juga|example.com\/p5/);
 assert.equal(s.getArticle(a.id).body,input.body);
});
test('RC89 no forced related block for generic articles; markup anchors never modified',()=>{
 const input={...scope,title:'BYD charging technology outlook',body:'BYD develops new technology for charging.\n\n\`BYD charging technology expands\`\n\n[BYD charging technology expands](https://other.example/a)'};
 assert.equal(il.augmentDraft(input),input.body);
 assert.equal(seo.audit(input).markdown,'');
});
