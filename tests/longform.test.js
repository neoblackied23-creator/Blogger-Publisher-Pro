'use strict';
const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'bp-longform-'));process.env.HOME=home;process.env.USERPROFILE=home;
const l=require('../lib/dashboard/longform'),ex=require('../lib/dashboard/longform-export');after(()=>fs.rmSync(home,{recursive:true,force:true}));
const scope=p=>({projectId:p.id,revision:p.revision});
function fixture(type='novel'){const p=l.create({title:'Original & story',author:'Author',type});return l.outline({...scope(p),chapters:[{title:'First',summary:'First premise'},{title:'Second',scenePlan:'Scene A'}]});}
test('independent projects, scoped chapters, revision protection and version restoration',()=>{let p=fixture();const other=fixture('book');assert.equal(l.list({type:'book'}).length,1);assert.throws(()=>l.writeChapter({...scope(p),chapterId:other.chapters[0].id,body:'wrong'}),/tidak ditemukan/);const c=p.chapters[0].id;p=l.writeChapter({...scope(p),chapterId:c,body:'Original prose'});assert.throws(()=>l.edit({...scope(p),revision:1,title:'stale'}),/berubah/);assert.throws(()=>l.outline({...scope(p),chapters:[{title:'Replacement'}]}),/tidak boleh dihapus/);p=l.writeChapter({...scope(p),chapterId:c,body:'Changed prose'});p=l.restore({...scope(p),chapterId:c,versionId:p.chapters[0].versions.at(-1).id});assert.equal(p.chapters[0].body,'Original prose');});
test('context excludes selected research and Muse lease does not overwrite until accepted',async()=>{let p=fixture();p=l.hub({...scope(p),characters:'Canon',research:'PRIVATE RESEARCH'});const c=p.chapters[0].id;const ctx=l.context({...scope(p),chapterId:c,excludeResearch:true});assert.match(ctx.text,/Canon/);assert.doesNotMatch(ctx.text,/PRIVATE RESEARCH/);const t=await l.createTask({...scope(p),chapterId:c,action:'draft',excludeResearch:true});assert.equal(t.status,'pending');const lease=l.claim({projectId:p.id,taskId:t.id});assert.throws(()=>l.complete({projectId:p.id,taskId:t.id,lease:'wrong',result:'New chapter'}),/Lease/);assert.equal(l.taskList({projectId:p.id})[0].lease,undefined);l.complete({projectId:p.id,taskId:t.id,lease:lease.lease,result:'New chapter'});assert.equal(l.get({projectId:p.id}).chapters[0].body,'');p=l.apply({projectId:p.id,taskId:t.id,accept:true});assert.equal(p.chapters[0].body,'New chapter');assert.equal(l.preflight({projectId:p.id}).aiGeneratedTextRecorded,true);assert.throws(()=>l.apply({projectId:p.id,taskId:t.id,accept:true}),/belum siap/);});
test('mock direct AI, stale suggestion and text-only package',async()=>{let p=fixture('book');const chapterId=p.chapters[0].id;const t=await l.createTask({...scope(p),chapterId,provider:'gemini',action:'draft'},async(provider,prompt)=>{assert.equal(provider,'gemini');assert.match(prompt,/original material/);return 'Hello & world';});p=l.writeChapter({...scope(p),chapterId,body:'## Heading\nHello & world'});assert.throws(()=>l.apply({projectId:p.id,taskId:t.id,accept:true}),/berubah/);for(const format of ['epub','docx','zip','md']){const f=ex.build({projectId:p.id,format});assert.ok(f.buffer.length>20);assert.equal(f.filename,p.id+'.'+format);if(format!=='md')assert.equal(f.buffer.readUInt32LE(0),0x04034b50);if(format==='epub'){assert.equal(f.buffer.subarray(30,38).toString(),'mimetype');assert.equal(f.buffer.readUInt16LE(8),0);assert.match(f.buffer.toString(),/Hello &amp; world/);}}p=l.publication({...scope(p),platform:'kdp',status:'published',url:'https://example.org/book'});assert.equal(p.publication.kdp.reportedByUser,true);});
test('scene drafts scoped, AI targets scene, assembly explicit and revisions preserved',async()=>{let p=fixture();const chapterId=p.chapters[0].id;const a=()=>({...scope(p),chapterId});p=l.saveScene({...a(),title:'Opening',pov:'A',goal:'Meet the reader'});const first=p.chapters[0].scenes[0].id;p=l.saveScene({...a(),title:'Ending'});const second=p.chapters[0].scenes[1].id;assert.throws(()=>l.saveScene({...a(),chapterId:p.chapters[1].id,sceneId:first,title:'Wrong'}),/tidak ditemukan/);p=l.writeScene({...a(),sceneId:first,body:'First scene'});const t=await l.createTask({...a(),sceneId:second,action:'draft',provider:'muse'});assert.match(t.prompt,/target only current-scene/);const claim=l.claim({projectId:p.id,taskId:t.id});l.complete({projectId:p.id,taskId:t.id,lease:claim.lease,result:'Second scene'});p=l.apply({projectId:p.id,taskId:t.id,accept:true});assert.equal(p.chapters[0].body,'');assert.equal(p.chapters[0].scenes[1].body,'Second scene');p=l.orderScenes({...a(),sceneIds:[second,first]});p=l.writeChapter({...a(),body:'Previous chapter'});assert.throws(()=>l.assemble({...a(),mode:'replace'}),/Konfirmasi/);p=l.assemble({...a(),mode:'replace',confirm:true});assert.equal(p.chapters[0].body,'Second scene\n\nFirst scene');assert.equal(p.chapters[0].origin,'ai-generated');assert.equal(p.chapters[0].versions.at(-1).body,'Previous chapter');assert.equal(l.preflight({projectId:p.id}).sceneCount,2);});

const architecturePlan=(title='Fresh chapter')=>({logline:'Original central idea',progression:'Escalate stakes',parts:[{title:'Part one',purpose:'Build curiosity',chapters:[{title,summary:'Introduce the conflict',scenes:[{title:'Opening',pov:'A',setting:'Town',goal:'Set up stakes'}]}]}]});
test('project-level architecture works without existing chapter; Muse result validated and applied only on request',async()=>{let p=l.create({type:'novel',title:'Novel',brief:'Original brief',targetWords:50000});p=l.hub({...scope(p),research:'PRIVATE NOTES',characters:'Hero A'});const input={...scope(p),structure:'three-act',chapterCount:1,scenesPerChapter:1,excludeResearch:true};const t=await l.createArchitectureTask(input);assert.equal(t.status,'pending');assert.equal(t.action,'architecture');assert.match(t.prompt,/three-act/);assert.doesNotMatch(t.prompt,/PRIVATE NOTES/);assert.match(t.prompt,/Hero A/);const claim=l.claim({projectId:p.id,taskId:t.id});assert.throws(()=>l.complete({projectId:p.id,taskId:t.id,lease:claim.lease,result:'not json'}),/JSON valid/);assert.equal(l.get({projectId:p.id}).chapters.length,0);const completed=l.complete({projectId:p.id,taskId:t.id,lease:claim.lease,result:JSON.stringify(architecturePlan())});assert.equal(completed.plan.parts.length,1);p=l.apply({projectId:p.id,taskId:t.id,accept:true});assert.equal(p.chapters.length,1);assert.equal(p.chapters[0].scenes[0].goal,'Set up stakes');assert.equal(p.architectures[0].parts[0].chapterIds[0],p.chapters[0].id);assert.equal(p.aiGenerated,false);assert.match(l.context({...scope(p),chapterId:p.chapters[0].id}).text,/story-architecture/);assert.throws(()=>l.apply({projectId:p.id,taskId:t.id,accept:true}),/belum siap/);});
test('architecture append is atomic, refuses duplicate names, wrong counts, stale proposal and type mismatch',async()=>{let p=fixture('book');const first=p.chapters[0].id;p=l.writeChapter({...scope(p),chapterId:first,body:'Keep this manuscript'});const input=()=>({...scope(p),structure:'how-to',chapterCount:1,scenesPerChapter:1});assert.throws(()=>l.saveArchitecture({...input(),structure:'three-act',plan:architecturePlan()}),/Struktur/);assert.throws(()=>l.saveArchitecture({...input(),plan:architecturePlan('First')}),/duplikat/);assert.throws(()=>l.saveArchitecture({...input(),chapterCount:2,plan:architecturePlan()}),/Jumlah bab/);assert.equal(l.get({projectId:p.id}).chapters.length,2);const t=await l.createArchitectureTask({...input(),provider:'gemini'},async()=>JSON.stringify(architecturePlan()));assert.equal(t.status,'ready');p=l.edit({...scope(p),title:'New metadata'});assert.throws(()=>l.apply({projectId:p.id,taskId:t.id,accept:true}),/berubah/);p=l.saveArchitecture({...input(),plan:architecturePlan()});assert.equal(p.chapters.length,3);assert.equal(p.chapters[0].id,first);assert.equal(p.chapters[0].body,'Keep this manuscript');const bad=await l.createArchitectureTask({...input(),provider:'gemini'},async()=>JSON.stringify(architecturePlan('Fresh chapter')));assert.equal(bad.status,'failed');assert.equal(l.get({projectId:p.id}).chapters.length,3);});
test('RC35 canon is project scoped, relationship validation, relevant context and archive',()=>{let p=fixture();const c=p.chapters[0].id;const save=a=>{p=l.saveCanon({...scope(p),...a});return p.canon.at(-1).id;};const a=save({kind:'character',title:'Aruna',aliases:'Aru',description:'Blue eyes'}),b=save({kind:'character',title:'Bima',aliases:'Aru',description:'Brother'});const rel=save({kind:'relationship',title:'Siblings',fromId:a,toId:b,description:'Family'});save({kind:'world',title:'Castle',pinned:true,description:'Magic disabled'});const other=fixture();assert.throws(()=>l.saveCanon({...scope(other),kind:'relationship',title:'Invalid',fromId:a,toId:b}),/tidak ditemukan/);assert.throws(()=>l.saveCanon({...scope(p),kind:'relationship',title:'Same',fromId:a,toId:a}),/dua karakter/);p=l.writeChapter({...scope(p),chapterId:c,body:'Aruna entered the castle.'});const ctx=l.context({...scope(p),chapterId:c});assert.match(ctx.text,/Blue eyes/);assert.match(ctx.text,/Siblings/);assert.match(ctx.text,/Magic disabled/);assert.ok(ctx.canonManifest.some(x=>x.id===rel));assert.ok(l.auditCanon({projectId:p.id}).warnings.some(x=>x.code==='ambiguous-alias'));p=l.archiveCanon({...scope(p),entryId:b,archived:true});assert.ok(l.auditCanon({projectId:p.id}).warnings.some(x=>x.code==='inactive-relationship-endpoint'));assert.doesNotMatch(l.context({...scope(p),chapterId:c}).text,/"description":"Brother"/);});
test('RC35 continuity reads selected bounded excerpts, excludes facts and sources and never changes manuscript',async()=>{let p=fixture('book');const first=p.chapters[0].id,second=p.chapters[1].id;p=l.writeChapter({...scope(p),chapterId:first,body:'Define calibration.'});p=l.saveCanon({...scope(p),kind:'fact',title:'Calibration',description:'PRIVATE claim',pinned:true});p=l.saveCanon({...scope(p),kind:'term',title:'Calibration term',description:'Consistent definition',pinned:true});assert.ok(l.auditCanon({projectId:p.id}).warnings.some(x=>x.code==='fact-needs-source'));const ctx=l.continuityContext({projectId:p.id,chapterIds:[first,second],excludeResearch:true});assert.match(ctx.text,/Consistent definition/);assert.doesNotMatch(ctx.text,/PRIVATE claim/);assert.throws(()=>l.continuityContext({projectId:p.id,chapterIds:[first,first]}),/1–8/);const t=await l.createContinuityTask({...scope(p),chapterIds:[first],excludeResearch:true});assert.equal(t.action,'continuity');const claim=l.claim({projectId:p.id,taskId:t.id});const ready=l.complete({projectId:p.id,taskId:t.id,lease:claim.lease,result:'Review terminology.'});assert.equal(ready.result,'Review terminology.');assert.throws(()=>l.apply({projectId:p.id,taskId:t.id,accept:true}),/bukan naskah/);assert.equal(l.get({projectId:p.id}).chapters[0].body,'Define calibration.');assert.equal(l.get({projectId:p.id}).revision,p.revision);});
const batch=require('../lib/dashboard/longform-batch');
test('RC36 sequential Muse writing, pause/resume, previous chapter context and optional review',async()=>{let p=fixture();const ids=p.chapters.map(c=>c.id);const b=batch.create({...scope(p),chapterIds:[...ids].reverse(),autoApply:true,targetWords:1000,reviewContinuity:true});const a={projectId:p.id,batchId:b.id};assert.deepEqual(b.items.map(x=>x.chapterId),ids);assert.throws(()=>batch.create({...scope(p),chapterIds:ids,autoApply:true}),/batch aktif/);await batch.step(a);let row=batch.get(a),taskId=row.items[0].taskId;assert.equal(row.items[1].state,'queued');let t=l.claim({projectId:p.id,taskId});assert.match(t.prompt,/1000 words/);batch.control({...a,action:'pause'});l.complete({projectId:p.id,taskId,lease:t.lease,result:'Original first chapter prose.'});await batch.step(a);assert.equal(l.get({projectId:p.id}).chapters[0].body,'');batch.control({...a,action:'resume'});await batch.step(a);assert.match(l.get({projectId:p.id}).chapters[0].body,/Original first/);assert.equal(batch.get(a).items[0].state,'reviewing');await batch.step(a);row=batch.get(a);t=l.claim({projectId:p.id,taskId:row.items[0].reviewTaskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'No issue in excerpt.'});await batch.step(a);await batch.step(a);row=batch.get(a);t=l.claim({projectId:p.id,taskId:row.items[1].taskId});assert.match(t.prompt,/Original first chapter prose/);l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'Second chapter prose.'});await batch.step(a);await batch.step(a);row=batch.get(a);t=l.claim({projectId:p.id,taskId:row.items[1].reviewTaskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'Review second.'});await batch.step(a);await batch.step(a);assert.equal(batch.get(a).status,'completed');assert.equal(l.get({projectId:p.id}).chapters[1].body,'Second chapter prose.');});
test('RC36 existing text skipped, failed direct provider never retried until explicit retry, stale draft not overwritten',async()=>{let p=fixture('book');p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'Keep existing'});const b=batch.create({...scope(p),chapterIds:p.chapters.map(c=>c.id),provider:'gemini',autoApply:true}),a={projectId:p.id,batchId:b.id};let calls=0;const fail=async()=>{calls++;throw Error('timeout');};await batch.step(a,fail);assert.equal(batch.get(a).items[0].state,'skipped');await batch.step(a,fail);assert.equal(batch.get(a).status,'paused');await batch.step(a,fail);assert.equal(calls,1);batch.control({...a,action:'retry'});await batch.step(a,async()=>{calls++;const current=l.get({projectId:p.id});l.writeChapter({...scope(current),chapterId:p.chapters[1].id,body:'Manual edit while generating'});return 'AI generated text';});assert.equal(batch.get(a).status,'paused');assert.equal(calls,2);assert.equal(l.get({projectId:p.id}).chapters[1].body,'Manual edit while generating');assert.equal(l.get({projectId:p.id}).chapters[0].body,'Keep existing');batch.control({...a,action:'cancel'});assert.equal(batch.get(a).status,'cancelled');});
test('RC36 direct task crash marker prevents replay and reconciles already committed text',async()=>{let p=fixture();const b=batch.create({...scope(p),chapterIds:[p.chapters[0].id],provider:'gemini',autoApply:true}),a={projectId:p.id,batchId:b.id};const s=require('../lib/dashboard/studio');const states=s.read('longform-batches',[]),r=states.find(x=>x.id===b.id);r.items[0].state='writing';r.items[0].taskId='interrupted-fixture';r.items[0].attempts=1;s.write('longform-batches',states);const old=s.read('longform-tasks',[]);s.write('longform-tasks',[...old,{id:'interrupted-fixture',projectId:p.id,chapterId:p.chapters[0].id,batchId:b.id,revision:p.revision,provider:'gemini',action:'draft',status:'running'}]);await batch.step(a,async()=>{throw Error('must not call provider');});assert.equal(batch.get(a).status,'paused');assert.match(batch.get(a).reason,/terputus/);batch.control({...a,action:'retry'});await batch.step(a,async()=> 'Recovered chapter.');assert.equal(l.get({projectId:p.id}).chapters[0].body,'Recovered chapter.');assert.equal(batch.get(a).items[0].attempts,2);const completed=batch.get(a),taskId=completed.items[0].taskId,revision=l.get({projectId:p.id}).revision;const bs=s.read('longform-batches',[]);bs.find(x=>x.id===b.id).items[0].state='writing';s.write('longform-batches',bs);const ts=s.read('longform-tasks',[]);ts.find(x=>x.id===taskId).status='ready';s.write('longform-tasks',ts);await batch.step(a,async()=>{throw Error('must not replay');});assert.equal(batch.get(a).items[0].state,'done');assert.equal(l.get({projectId:p.id}).revision,revision);});
test('RC37 covers are project scoped, provenance inherited and destination ZIP includes cover and KDP formats',()=>{
 const cv=require('../lib/dashboard/longform-cover'),zlib=require('node:zlib');
 const crc=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};
 const chunk=(t,b)=>{const l=Buffer.alloc(4),k=Buffer.alloc(4),raw=Buffer.concat([Buffer.from(t),b]);l.writeUInt32BE(b.length);k.writeUInt32BE(crc(raw));return Buffer.concat([l,raw,k]);};
 const h=Buffer.alloc(13);h.writeUInt32BE(2);h.writeUInt32BE(3,4);h[8]=8;h[9]=2;
 const base64=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(Buffer.alloc(21))),chunk('IEND',Buffer.alloc(0))]).toString('base64');
 let p=fixture();p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'Chapter text'});
 const args={...scope(p),platform:'kdp',base64,rightsConfirmed:true};
 assert.throws(()=>cv.save({...args,rightsConfirmed:false}),/Konfirmasi/);
 const art=cv.save({...args,role:'artwork',origin:'ai-generated'});
 const cover=cv.save({...args,role:'cover',sourceId:art.id,origin:'manual'});
 assert.equal(cover.origin,'ai-generated');
 assert.throws(()=>cv.select({...scope(p),coverId:art.id,platform:'kdp'}),/artwork/);
 cv.select({...scope(p),coverId:cover.id,platform:'kdp'});
 cv.select({...scope(p),coverId:cover.id,platform:'quarterfull'});
 assert.equal(cv.list(scope(p)).length,2);
 assert.equal(cv.get({...scope(p),coverId:cover.id}).selectedFor.length,2);
 assert.throws(()=>cv.get({...scope(fixture('book')),coverId:cover.id}),/tidak ditemukan/);
 const zip=ex.build({...scope(p),format:'zip',platform:'kdp'}).buffer.toString();
 assert.match(zip,/cover\.png/);assert.match(zip,/manuscript\.epub/);assert.match(zip,/manuscript\.docx/);
 assert.equal(l.preflight(scope(p)).aiGeneratedCoverRecorded,true);
 p=l.edit({...scope(p),title:'Changed title'});
 assert.throws(()=>ex.build({...scope(p),format:'zip',platform:'kdp'}),/Metadata/);
 assert.ok(ex.build({...scope(p),format:'epub',platform:'kdp'}).buffer.length);
});
test('RC37 humanize is an editable AI suggestion preserving original versions and provenance',async()=>{
 let p=fixture(),chapterId=p.chapters[0].id;
 p=l.writeChapter({...scope(p),chapterId,body:'Original phrasing.',origin:'manual'});
 const t=await l.createTask({...scope(p),chapterId,action:'humanize',provider:'muse'});
 assert.match(t.prompt,/Original phrasing/);assert.match(t.prompt,/Preserve facts/);
 const lease=l.claim({projectId:p.id,taskId:t.id});
 l.complete({projectId:p.id,taskId:t.id,lease:lease.lease,result:'Natural phrasing.'});
 assert.equal(l.get(scope(p)).chapters[0].body,'Original phrasing.');
 p=l.apply({projectId:p.id,taskId:t.id,accept:true});
 assert.equal(p.chapters[0].body,'Natural phrasing.');
 assert.equal(p.chapters[0].versions.at(-1).body,'Original phrasing.');
 assert.equal(l.preflight(scope(p)).aiGeneratedTextRecorded,true);
});
test('RC38 formatting is revision scoped, independent from chapters, and affects all formatted exports',()=>{
 const f=require('../lib/dashboard/longform-format');let p=fixture();p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'## Heading\nHello **world** and *voice*.\n<script>alert(1)</script>\n---'});
 assert.equal(f.get(scope(p)).settings.trim,'6x9');
 const old=p;p=l.formatSave({...scope(p),settings:{trim:'5x8',font:'classic',fontSize:12,lineHeight:1.5,margin:.875,copyright:'Copyright & rights',dedication:'A friend',preface:'Preface text',aboutAuthor:'Writer bio',firstIndent:true}});
 assert.equal(p.chapters[0].body,old.chapters[0].body);assert.throws(()=>l.formatSave({...scope(old),settings:{toc:false}}),/berubah/);
 assert.throws(()=>l.formatSave({...scope(p),settings:{font:'serif; color:red'}}),/font/);
 assert.throws(()=>l.formatSave({...scope(p),settings:{margin:0}}),/rentang/);
 const html=ex.build({...scope(p),format:'html'}).buffer.toString();assert.match(html,/size:5in 8in/);assert.match(html,/Copyright &amp; rights/);assert.match(html,/<strong>world<\/strong>/);assert.doesNotMatch(html,/<script>/);assert.match(html,/href="#chapter-0"/);
 const epub=ex.build({...scope(p),format:'epub'}).buffer.toString();assert.match(epub,/OEBPS\/dedication.xhtml/);assert.match(epub,/OEBPS\/nav.xhtml/);assert.match(epub,/Copyright &amp; rights/);
 const docx=ex.build({...scope(p),format:'docx'}).buffer.toString();assert.match(docx,/w:w="7200" w:h="11520"/);assert.match(docx,/word\/styles.xml/);assert.match(docx,/w:instr="PAGE"/);assert.match(docx,/Writer bio/);
 assert.match(ex.build({...scope(p),platform:'kdp',format:'zip'}).buffer.toString(),/print-interior.html/);
 p=l.formatSave({...scope(p),settings:{toc:false,pageNumbers:false}});assert.doesNotMatch(ex.build({...scope(p),format:'docx'}).buffer.toString(),/word\/footer.xml/);assert.match(ex.build({...scope(p),format:'epub'}).buffer.toString(),/OEBPS\/nav.xhtml/);
});
const director=require('../lib/dashboard/longform-director');
test('RC39 review director persists outline, bounds batch to new chapters, preserves previous manuscript',async()=>{
 let p=fixture();p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'Existing manuscript'});
 const d=director.create({...scope(p),structure:'three-act',chapterCount:1,scenesPerChapter:1,confirm:true,mode:'review'}),a={projectId:p.id,directorId:d.id};
 assert.throws(()=>director.create({...scope(p),chapterCount:1,confirm:true}),/aktif/);
 assert.throws(()=>batch.create({...scope(p),chapterIds:[p.chapters[1].id],autoApply:true}),/Director/);
 await director.step(a);let x=director.snapshot(a);assert.equal(x.outline.status,'pending');
 const claim=l.claim({projectId:p.id,taskId:x.outlineTaskId});assert.throws(()=>l.claim({projectId:p.id,taskId:x.outlineTaskId}),/tidak tersedia/);
 l.complete({projectId:p.id,taskId:claim.id,lease:claim.lease,result:JSON.stringify(architecturePlan('New chapter'))});
 await director.step(a);assert.equal(director.get(a).status,'awaiting-review');assert.equal(l.get(a).chapters.length,2);
 director.control({...a,action:'approve'});await director.step(a);assert.equal(director.get(a).stage,'writing');await director.step(a);x=director.snapshot(a);assert.equal(x.batch.items.length,1);const ba={projectId:p.id,batchId:x.batchId};
 director.control({...a,action:'pause'});assert.equal(batch.get(ba).status,'paused');await batch.step(ba);assert.equal(batch.get(ba).items[0].state,'queued');
 director.control({...a,action:'resume'});await batch.step(ba);const b=batch.get(ba),t=l.claim({projectId:p.id,taskId:b.items[0].taskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'Original new chapter'});
 await batch.step(ba);await batch.step(ba);await director.step(a);await director.step(a);x=director.snapshot(a);
 assert.equal(x.status,'completed');assert.equal(x.summary.written,1);assert.equal(l.get(a).chapters[0].body,'Existing manuscript');assert.equal(l.get(a).chapters[2].body,'Original new chapter');assert.deepEqual(l.get(a).publication,{});
});
test('RC39 automatic director stale outline pauses; retry requires explicit control and cancel stops batch',async()=>{
 let p=l.create({type:'book',title:'Original handbook'});const d=director.create({...scope(p),chapterCount:1,scenesPerChapter:1,mode:'automatic',confirm:true}),a={projectId:p.id,directorId:d.id};
 await director.step(a);let t=l.claim({projectId:p.id,taskId:director.get(a).outlineTaskId});
 l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:JSON.stringify(architecturePlan('One'))});
 p=l.edit({...scope(p),title:'Changed'});await director.step(a);assert.equal(director.get(a).status,'paused');assert.equal(l.get(a).chapters.length,0);
 director.control({...a,action:'retry-outline'});await director.step(a);assert.notEqual(director.get(a).outlineTaskId,t.id);
 t=l.claim({projectId:p.id,taskId:director.get(a).outlineTaskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:JSON.stringify(architecturePlan('Revised'))});await director.step(a);await director.step(a);
 const x=director.snapshot(a);assert.equal(x.batch.status,'running');director.control({...a,action:'cancel'});assert.equal(director.snapshot(a).batch.status,'cancelled');assert.equal(director.get(a).status,'cancelled');assert.equal(l.get(a).chapters[0].body,'');
});
test('RC40 memory is scoped, stale/future excluded and thread tracking follows chapter order',async()=>{
 let p=fixture();p=l.outline({...scope(p),chapters:[...p.chapters.map(c=>({id:c.id,title:c.title})),{title:'Future'}]});const [a,b,c]=p.chapters.map(x=>x.id);
 for(const id of [a,b,c])p=l.writeChapter({...scope(p),chapterId:id,body:'Saved original manuscript '+id});
 p=l.saveMemory({...scope(p),chapterId:a,memory:{summary:'First distant event',openThreads:['Lost key'],characters:['Mira is tired']}});
 p=l.saveMemory({...scope(p),chapterId:b,memory:{summary:'Second event',resolvedThreads:['lost KEY']}});
 p=l.saveMemory({...scope(p),chapterId:c,memory:{summary:'SECRET FUTURE MEMORY'}});
 const ctx=l.context({...scope(p),chapterId:b});assert.match(ctx.text,/First distant event/);assert.match(ctx.text,/Lost key/);assert.doesNotMatch(ctx.text,/SECRET FUTURE MEMORY|Second event/);
 assert.equal(l.listMemory(scope(p)).threads.open.length,0);assert.equal(l.listMemory(scope(p)).threads.resolved.length,1);
 p=l.writeChapter({...scope(p),chapterId:a,body:'Changed original manuscript'});assert.equal(l.listMemory(scope(p)).chapters[0].status,'stale');assert.doesNotMatch(l.context({...scope(p),chapterId:b}).text,/First distant event/);
 assert.throws(()=>l.saveMemory({...scope(p),chapterId:fixture().chapters[0].id,memory:{summary:'Other'}}),/tidak ditemukan/);
});
test('RC40 Muse memory proposal validates JSON, applies only to exact revision and leaves prose intact',async()=>{
 let p=fixture(),chapterId=p.chapters[0].id;p=l.writeChapter({...scope(p),chapterId,body:'Story beginning. '+('middle '.repeat(4000))+'Ending.'});
 const t=await l.createMemoryTask({...scope(p),chapterId});assert.equal(t.coverage,'excerpt');assert.match(t.prompt,/middle omitted/);
 const cl=l.claim({projectId:p.id,taskId:t.id});assert.throws(()=>l.complete({projectId:p.id,taskId:t.id,lease:cl.lease,result:'not JSON'}),/JSON/);
 l.complete({projectId:p.id,taskId:t.id,lease:cl.lease,result:JSON.stringify({summary:'Beginning and ending',events:['Observed event']})});assert.equal(l.get(scope(p)).chapters[0].memory,undefined);
 const orig=p.chapters[0].body;p=l.apply({projectId:p.id,taskId:t.id,accept:true});assert.equal(p.chapters[0].body,orig);assert.equal(p.chapters[0].memory.origin,'ai-generated');assert.equal(p.chapters[0].memory.coverage,'excerpt');
 const t2=await l.createMemoryTask({...scope(p),chapterId,provider:'gemini'},async()=>JSON.stringify({summary:'New summary'}));p=l.writeChapter({...scope(p),chapterId,body:'Latest version'});assert.throws(()=>l.apply({projectId:p.id,taskId:t2.id,accept:true}),/berubah/);
});
test('RC40 batch automatically stores opted-in memory before next chapter and never edits source',async()=>{
 let p=fixture(),b=batch.create({...scope(p),chapterIds:p.chapters.map(c=>c.id),autoApply:true,refreshMemory:true}),a={projectId:p.id,batchId:b.id};
 await batch.step(a);let taskId=batch.get(a).items[0].taskId,cl=l.claim({projectId:p.id,taskId});l.complete({projectId:p.id,taskId,lease:cl.lease,result:'Written chapter'});
 await batch.step(a);assert.equal(batch.get(a).items[0].state,'memorizing');await batch.step(a);taskId=batch.get(a).items[0].memoryTaskId;cl=l.claim({projectId:p.id,taskId});l.complete({projectId:p.id,taskId,lease:cl.lease,result:JSON.stringify({summary:'Remember earlier secret'})});
 await batch.step(a);assert.equal(batch.get(a).items[0].state,'done');assert.equal(l.get(a).chapters[0].body,'Written chapter');await batch.step(a);const t=l.getTask({projectId:p.id,taskId:batch.get(a).items[1].taskId});assert.match(t.prompt,/Remember earlier secret/);
});
test('RC41 profile snapshots, humanize comparison, and versions retain original source',async()=>{
 const style=require('../lib/dashboard/writing-style');let p=fixture(),chapterId=p.chapters[0].id;
 const voice=style.save({name:'Quiet voice RC41',voice:'Lyrical restraint',pov:'Third person'});
 p=l.bindStyle({...scope(p),styleProfileId:voice.id});
 assert.throws(()=>style.save({id:voice.id,revision:0,name:'Wrong'}),/berubah/);
 style.save({id:voice.id,revision:voice.revision,voice:'Different voice'});
 const original='Mira found 12 coins. See https://example.org/source';
 p=l.writeChapter({...scope(p),chapterId,body:original});
 const t=await l.createTask({...scope(p),chapterId,action:'humanize'});
 assert.match(t.prompt,/Lyrical restraint/);assert.doesNotMatch(t.prompt,/Different voice/);assert.equal(t.sourceText,original);
 const cl=l.claim({projectId:p.id,taskId:t.id});l.complete({projectId:p.id,taskId:t.id,lease:cl.lease,result:'Mira found 13 coins.'});
 const compare=l.compareHumanize({projectId:p.id,taskId:t.id});assert.deepEqual(compare.changedNumbers,{removed:['12'],added:['13']});assert.deepEqual(compare.missingUrls,['https://example.org/source']);
 p=l.apply({projectId:p.id,taskId:t.id,accept:true});assert.equal(p.chapters[0].versions.at(-1).body,original);assert.equal(p.chapters[0].origin,'ai-generated');assert.equal(p.writingStyle.voice,'Lyrical restraint');
});
test('RC41 confirmed existing chapter batch preserves original and skips later manual edits',async()=>{
 let p=fixture(),[a,b]=p.chapters.map(c=>c.id);
 p=l.writeChapter({...scope(p),chapterId:a,body:'Original first'});p=l.writeChapter({...scope(p),chapterId:b,body:'Original second'});
 const opts={...scope(p),chapterIds:[a,b],mode:'humanize',autoApply:true};
 assert.throws(()=>batch.create(opts),/Konfirmasi|konfirmasi/);const job=batch.create({...opts,confirmHumanize:true}),q={projectId:p.id,batchId:job.id};
 await batch.step(q);await batch.step(q);const t=l.claim({projectId:p.id,taskId:batch.get(q).items[0].humanizeTaskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'Edited first'});
 await batch.step(q);p=l.get(q);assert.equal(p.chapters[0].versions.at(-1).body,'Original first');assert.equal(p.chapters[0].body,'Edited first');
 p=l.writeChapter({...scope(p),chapterId:b,body:'New manual edit'});await batch.step(q);await batch.step(q);assert.equal(batch.get(q).status,'completed');assert.equal(batch.get(q).items[1].state,'skipped');assert.equal(l.get(q).chapters[1].body,'New manual edit');
});
test('RC41 draft humanize precedes memory',async()=>{
 let p=fixture();const job=batch.create({...scope(p),chapterIds:[p.chapters[0].id],autoApply:true,humanizeDraft:true,refreshMemory:true}),q={projectId:p.id,batchId:job.id};
 await batch.step(q);let t=l.claim({projectId:p.id,taskId:batch.get(q).items[0].taskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'First draft'});
 await batch.step(q);assert.equal(batch.get(q).items[0].state,'humanizing');await batch.step(q);t=l.claim({projectId:p.id,taskId:batch.get(q).items[0].humanizeTaskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'Polished manuscript'});
 await batch.step(q);assert.equal(batch.get(q).items[0].state,'memorizing');assert.equal(l.get(q).chapters[0].body,'Polished manuscript');await batch.step(q);t=l.getTask({projectId:p.id,taskId:batch.get(q).items[0].memoryTaskId});assert.match(t.prompt,/Polished manuscript/);assert.doesNotMatch(t.prompt,/First draft/);
});
const quality=require('../lib/dashboard/longform-quality');
const qualityResult=(evidence='Mira found 12 coins.',issues=true)=>JSON.stringify({summary:'Editorial review',scores:Object.fromEntries(quality.dimensions.map(k=>[k,k==='dialogue'?null:80])),issues:issues?[{category:'flow',severity:'minor',evidence,problem:'Abrupt sentence',suggestion:'Clarify the transition'}]:[]});
test('RC42 quality review validates evidence, selected revision and source revision; restores original',async()=>{
 let p=fixture();const chapterId=p.chapters[0].id,original='Mira found 12 coins. She went home.';p=l.writeChapter({...scope(p),chapterId,body:original});p=l.hub({...scope(p),research:'PRIVATE RC42 RESEARCH'});
 const t=await l.createQualityTask({...scope(p),chapterId,excludeResearch:true});assert.doesNotMatch(t.prompt,/PRIVATE RC42 RESEARCH/);
 const cl=l.claim({projectId:p.id,taskId:t.id});assert.throws(()=>l.complete({projectId:p.id,taskId:t.id,lease:cl.lease,result:qualityResult('invented quote')}),/Kutipan bukti/);
 const ready=l.complete({projectId:p.id,taskId:t.id,lease:cl.lease,result:qualityResult()});assert.equal(ready.review.scores.dialogue,null);assert.equal(ready.review.issues[0].id,1);assert.equal(l.get(scope(p)).chapters[0].body,original);
 assert.throws(()=>l.apply({projectId:p.id,taskId:t.id,accept:true}),/bukan naskah/);
 await assert.rejects(l.createQualityRevision({...scope(p),reviewTaskId:t.id,issueIds:[2]}),/ID temuan/);
 const r=await l.createQualityRevision({...scope(p),reviewTaskId:t.id,issueIds:[1]});assert.match(r.prompt,/Abrupt sentence/);assert.doesNotMatch(r.prompt,/PRIVATE RC42 RESEARCH/);
 const c=l.claim({projectId:p.id,taskId:r.id});l.complete({projectId:p.id,taskId:r.id,lease:c.lease,result:'Mira found 12 coins before heading home.'});
 assert.deepEqual(l.compareQuality({projectId:p.id,taskId:r.id}).changedNumbers,{removed:[],added:[]});
 p=l.apply({projectId:p.id,taskId:r.id,accept:true});assert.equal(p.chapters[0].versions.at(-1).body,original);assert.equal(p.chapters[0].origin,'ai-generated');
 await assert.rejects(l.createQualityRevision({...scope(p),reviewTaskId:t.id,issueIds:[1]}),/berubah/);
});
test('RC42 opted-in batch review revises once before memory; no edits for zero findings',async()=>{
 let p=fixture();const ids=p.chapters.map(c=>c.id);assert.throws(()=>batch.create({...scope(p),chapterIds:ids,autoApply:true,autoRevise:true}),/memerlukan/);
 const b=batch.create({...scope(p),chapterIds:ids,autoApply:true,qualityReview:true,autoRevise:true,refreshMemory:true}),a={projectId:p.id,batchId:b.id};
 const complete=(id,result)=>{const t=l.claim({projectId:p.id,taskId:id});l.complete({projectId:p.id,taskId:id,lease:t.lease,result});};
 await batch.step(a);complete(batch.get(a).items[0].taskId,'Mira found 12 coins.');await batch.step(a);assert.equal(batch.get(a).items[0].state,'quality-reviewing');
 await batch.step(a);complete(batch.get(a).items[0].qualityTaskId,qualityResult());await batch.step(a);assert.equal(batch.get(a).items[0].state,'quality-revising');
 await batch.step(a);complete(batch.get(a).items[0].qualityRevisionTaskId,'Before dusk, Mira found 12 coins.');await batch.step(a);
 assert.equal(batch.get(a).items[0].qualityStatus,'revised');assert.equal(batch.get(a).items[0].state,'memorizing');assert.equal(l.get(a).chapters[0].versions.at(-1).body,'Mira found 12 coins.');
 await batch.step(a);let t=l.getTask({projectId:p.id,taskId:batch.get(a).items[0].memoryTaskId});assert.match(t.prompt,/Before dusk/);complete(t.id,JSON.stringify({summary:'Final prose'}));await batch.step(a);
 await batch.step(a);complete(batch.get(a).items[1].taskId,'Another chapter.');await batch.step(a);await batch.step(a);complete(batch.get(a).items[1].qualityTaskId,qualityResult('',false));await batch.step(a);
 assert.equal(batch.get(a).items[1].state,'memorizing');assert.equal(batch.get(a).items[1].qualityRevisionTaskId,undefined);
});
test('RC42 stale review blocks batch revision and explicit retry never overwrites manual edit',async()=>{
 let p=fixture();const b=batch.create({...scope(p),chapterIds:[p.chapters[0].id],autoApply:true,qualityReview:true,autoRevise:true}),a={projectId:p.id,batchId:b.id};await batch.step(a);
 let t=l.claim({projectId:p.id,taskId:batch.get(a).items[0].taskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:'Mira found 12 coins.'});await batch.step(a);await batch.step(a);
 t=l.claim({projectId:p.id,taskId:batch.get(a).items[0].qualityTaskId});l.complete({projectId:p.id,taskId:t.id,lease:t.lease,result:qualityResult()});
 p=l.get(a);p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'A new manual version.'});await batch.step(a);assert.equal(batch.get(a).status,'paused');batch.control({...a,action:'retry'});await batch.step(a);assert.equal(batch.get(a).items[0].qualityStatus,'skipped');assert.equal(l.get(a).chapters[0].body,'A new manual version.');
});
const manuscript=require('../lib/dashboard/manuscript-import');
test('RC43 TXT/Markdown preview, explicit origin and atomic append; duplicate and stale blocked',async()=>{
 const input={filename:'my-novel.md',text:'# My novel\n\n## Bab 1\n\nMira finds a key.\n\n```md\n## Not a chapter\n```\n\n## Bab 2\n\nThe next day.'};
 const plan=manuscript.preview(input);assert.deepEqual(plan.chapters.map(c=>c.title),['Pembuka','Bab 1','Bab 2']);assert.match(plan.chapters[1].body,/Not a chapter/);
 const opts={...input,digest:plan.digest,mode:'new',type:'novel',title:'My novel',origin:'ai-assisted',selected:[{index:2,title:'First chapter'},{index:3}],authorizedSource:true,confirm:true};
 assert.throws(()=>l.importManuscript({...opts,authorizedSource:false}),/Konfirmasi/);
 assert.throws(()=>l.importManuscript({...opts,digest:'wrong'}),/Pratinjau/);
 let p=l.importManuscript(opts);assert.equal(p.chapters.length,2);assert.equal(p.chapters[0].title,'First chapter');assert.equal(p.aiAssisted,true);assert.equal(p.imports[0].sourceHash,plan.sourceHash);
 const original=p.chapters[0],append={filename:'extra.txt',text:'Chapter 3\nThe ending.'},extra=manuscript.preview(append);
 const app={...append,...scope(p),digest:extra.digest,mode:'append',origin:'manual',selected:[{index:1}],authorizedSource:true,confirm:true};
 assert.throws(()=>l.importManuscript({...app,revision:0}),/berubah/);
 p=l.importManuscript(app);assert.deepEqual(p.chapters[0],original);assert.equal(p.chapters[2].body,'The ending.');assert.throws(()=>l.importManuscript({...app,...scope(p)}),/sudah pernah/);
 const t=await l.createTask({...scope(p),chapterId:p.chapters[2].id,action:'continue'});assert.match(t.prompt,/The ending/);
 p=l.writeChapter({...scope(p),chapterId:original.id,body:'New prose'});assert.equal(p.chapters[0].versions.at(-1).body,original.body);
});
test('RC43 DOCX and EPUB import own exported text; EPUB follows spine and skips navigation',()=>{
 let p=fixture('book');p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'First passage.'});p=l.writeChapter({...scope(p),chapterId:p.chapters[1].id,body:'Second passage.'});
 for(const format of ['docx','epub']){
  const f=ex.build({...scope(p),format}),r=manuscript.preview({filename:'book.'+format,base64:f.buffer.toString('base64')});
  const bodies=r.chapters.map(c=>c.body).join(' ');assert.match(bodies,/First passage/);assert.match(bodies,/Second passage/);assert.ok(bodies.indexOf('First passage')<bodies.indexOf('Second passage'));assert.ok(r.warnings.length);
 }
 const archive=ex.zip([['mimetype','application/epub+zip'],['META-INF/container.xml','<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>'],['OEBPS/book.opf','<package><metadata><title>Imported title</title><creator>Writer</creator><language>en</language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="n" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="b"/><itemref idref="n"/><itemref idref="a"/></spine></package>'],['OEBPS/a.xhtml','<html><body><h1>Chapter 2</h1><p>Second.</p></body></html>'],['OEBPS/b.xhtml','<html><body><h1>Chapter 1</h1><p>First &amp; last.</p><script>NOT PROSE</script></body></html>'],['OEBPS/nav.xhtml','<html><body>NOT PROSE</body></html>']]);
 const r=manuscript.preview({filename:'book.epub',base64:archive.toString('base64')});assert.equal(r.metadata.title,'Imported title');assert.deepEqual(r.chapters.map(c=>c.title),['Chapter 1','Chapter 2']);assert.deepEqual(r.chapters.map(c=>c.body),['First & last.','Second.']);
});
test('RC43 malformed, traversal, encrypted and corrupt archives refused; size limits do not truncate',()=>{
 const make=entries=>({filename:'x.docx',base64:ex.zip(entries).toString('base64')});
 assert.throws(()=>manuscript.preview(make([['../escape','x'],['word/document.xml','<body/>']])),/Arsip ZIP/);
 assert.throws(()=>manuscript.preview(make([['word/document.xml','<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><body/>']])),/DTD/);
 assert.throws(()=>manuscript.preview(make([['EncryptedPackage','x']])),/terenkripsi/);
 const buf=ex.zip([['word/document.xml','<document><body><p><t>Hello.</t></p></body></document>']]);buf[30+Buffer.byteLength('word/document.xml')+12]^=1;assert.throws(()=>manuscript.preview({filename:'x.docx',base64:buf.toString('base64')}),/Arsip ZIP/);
 assert.throws(()=>manuscript.preview({filename:'long.txt',text:'x'.repeat(100001),split:'single'}),/batas/);
 assert.throws(()=>manuscript.preview({filename:'short.txt',base64:'AA=A'}),/Base64/);
});
test('RC43 deflated ZIP with bounded output handles ordinary compressed Office XML',()=>{
 const zlib=require('node:zlib'),name='word/document.xml',xml='<w:document xmlns:w="x"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Bab 1</w:t></w:r></w:p><w:p><w:r><w:t>Compressed text.</w:t></w:r></w:p></w:body></w:document>',raw=Buffer.from(xml),compressed=zlib.deflateRawSync(raw);
 const store=ex.zip([[name,raw]]),nl=Buffer.byteLength(name),local=Buffer.from(store.subarray(0,30+nl)),central=Buffer.from(store.subarray(30+nl+raw.length,store.length-22)),end=Buffer.from(store.subarray(-22));
 local.writeUInt16LE(8,8);local.writeUInt32LE(compressed.length,18);central.writeUInt16LE(8,10);central.writeUInt32LE(compressed.length,20);end.writeUInt32LE(local.length+compressed.length,16);
 const b=Buffer.concat([local,compressed,central,end]),r=manuscript.preview({filename:'compressed.docx',base64:b.toString('base64')});
 assert.deepEqual(r.chapters.map(x=>[x.title,x.body]),[['Bab 1','Compressed text.']]);
 const bad=Buffer.from(b);bad.writeUInt32LE(1,local.length+compressed.length+24);assert.throws(()=>manuscript.preview({filename:'compressed.docx',base64:bad.toString('base64')}),/Arsip ZIP/);
});
test('RC44 research library is scoped, relevant, archived and excluded when requested',async()=>{
 let p=fixture('book'),[first,second]=p.chapters.map(c=>c.id);
 p=l.writeChapter({...scope(p),chapterId:first,body:'Calibration equipment and measurement.'});
 const other=fixture('book');
 p=l.saveKnowledge({...scope(p),title:'Calibration guide',kind:'source',url:'https://example.org/calibration',excerpt:'Calibration source excerpt',chapterIds:[first],bibliography:true,reviewed:true});
 const id=p.knowledge.at(-1).id;
 p=l.saveKnowledge({...scope(p),title:'Private second',kind:'note',excerpt:'SECOND ONLY',chapterIds:[second],pinned:true});
 p=l.saveKnowledge({...scope(p),title:'Global pinned source',kind:'note',excerpt:'GLOBAL CONTEXT',pinned:true});
 assert.throws(()=>l.saveKnowledge({...scope(other),entryId:id,title:'Other'}),/tidak ditemukan/);
 assert.throws(()=>l.saveKnowledge({...scope(p),title:'Foreign',chapterIds:[other.chapters[0].id]}),/Bab referensi/);
 assert.throws(()=>l.saveKnowledge({...scope(p),title:'Bad URL',url:'file:///private'}),/URL/);
 assert.throws(()=>l.saveKnowledge({...scope(p),title:'Quote',kind:'quote',excerpt:'Unattributed'}),/Kutipan/);
 let ctx=l.context({...scope(p),chapterId:first});assert.match(ctx.text,/Calibration source excerpt/);assert.match(ctx.text,/GLOBAL CONTEXT/);assert.doesNotMatch(ctx.text,/SECOND ONLY/);
 assert.equal(l.searchKnowledge({...scope(p),query:'calibration',chapterId:first})[0].id,id);
 assert.doesNotMatch(l.context({...scope(p),chapterId:first,excludeResearch:true}).text,/Calibration source excerpt|GLOBAL CONTEXT/);
 const t=await l.createTask({...scope(p),chapterId:first,action:'draft'});assert.match(t.prompt,/Calibration source excerpt/);
 const md=ex.build({...scope(p),format:'md'}).buffer.toString();assert.match(md,/https:\/\/example.org\/calibration/);assert.doesNotMatch(md,/GLOBAL CONTEXT/);
 p=l.saveKnowledge({...scope(p),entryId:id,archived:true});assert.doesNotMatch(l.context({...scope(p),chapterId:first}).text,/Calibration source excerpt/);assert.doesNotMatch(ex.build({...scope(p),format:'md'}).buffer.toString(),/example.org\/calibration/);
});
test('RC44 editable disclaimer page in all exports and DOCX footer independent of page numbers',()=>{
 let p=fixture('book');p=l.writeChapter({...scope(p),chapterId:p.chapters[0].id,body:'Original manuscript.',origin:'ai-generated'});
 const gen=require('../lib/dashboard/book-disclaimer').generate({...scope(p),category:'education',language:'id',aiNotice:true});assert.match(gen.disclaimer,/dihasilkan AI/);assert.equal(l.get(scope(p)).formatting,undefined);
 const f={disclaimer:'Custom notice & source.',footerDisclaimer:'Footer notice <safe>',disclaimerPlacement:'end',pageNumbers:false};
 p=l.formatSave({...scope(p),settings:f});assert.throws(()=>l.formatSave({...scope(p),settings:{footerDisclaimer:'x'.repeat(121)}}),/tidak valid/);
 const zipReader=require('../lib/dashboard/manuscript-zip');
 const docx=zipReader.open(ex.build({...scope(p),format:'docx'}).buffer);assert.match(docx.text('word/document.xml'),/Custom notice &amp; source/);assert.match(docx.text('word/footer.xml'),/Footer notice &lt;safe&gt;/);assert.doesNotMatch(docx.text('word/footer.xml'),/fldSimple/);
 const epub=zipReader.open(ex.build({...scope(p),format:'epub'}).buffer);assert.match(epub.text('OEBPS/disclaimer.xhtml'),/Custom notice &amp; source/);assert.match(epub.text('OEBPS/package.opf'),/disclaimer/);
 const html=ex.build({...scope(p),format:'html'}).buffer.toString();assert.match(html,/@bottom-left/);assert.match(html,/Custom notice &amp; source/);assert.doesNotMatch(html,/Footer notice <safe>/);
 const md=ex.build({...scope(p),format:'md'}).buffer.toString();assert.match(md,/Custom notice & source/);assert.match(md,/Footer notice <safe>/);assert.ok(md.indexOf('Original manuscript')<md.indexOf('Custom notice'));
 p=l.formatSave({...scope(p),settings:{disclaimerPlacement:'front'}});const front=ex.build({...scope(p),format:'md'}).buffer.toString();assert.ok(front.indexOf('Custom notice')<front.indexOf('Original manuscript'));
});
test('RC45 multilingual defaults, per-task override and reusable profile snapshot',async()=>{
 const lang=require('../lib/dashboard/content-language'),wf=require('../lib/dashboard/ai-workflows');
 assert.equal(lang.defaultCode(),'en');const prev=fixture();
 try{lang.save({defaultCode:'id'});let p=fixture('book');assert.equal(p.language,'id');assert.equal(l.get({projectId:prev.id}).language,'en');
 const w=wf.save({name:'Book workflow',kind:'workflow',scope:'book',instructions:'Use short vivid examples.'});p=l.bindWorkflow({...scope(p),workflowId:w.id});
 wf.save({...w,instructions:'Different next version'});const t=await l.createTask({...scope(p),chapterId:p.chapters[0].id,action:'draft',outputLanguage:'ja'});
 assert.equal(t.outputLanguage,'ja');assert.match(t.prompt,/Output language: 日本語/);assert.match(t.prompt,/short vivid examples/);assert.doesNotMatch(t.prompt,/Different next version/);assert.throws(()=>l.bindWorkflow({...scope(prev),workflowId:w.id}),/Cakupan/);
 assert.throws(()=>lang.save({defaultCode:'not a language'}),/kode bahasa/);
 }finally{lang.save({defaultCode:'en'});}
});
