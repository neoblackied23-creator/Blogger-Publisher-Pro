'use strict';
const fs=require('node:fs'),path=require('node:path'),m=require('../lib/dashboard/migration'),b=require('./private-backup.cjs');
async function main(){
 const [cmd,file,workspace,...opts]=process.argv.slice(2);
 if(cmd==='status'){console.log(JSON.stringify(m.status()));return;}
 if(await b.isListening())throw Error('Stop dashboard, supervisor, and all workers first.');
 const password=process.env.BP_BACKUP_PASSWORD;
 if(cmd==='lock'){m.lock();console.log('Migration mode enabled. Restart the dashboard; workers and MCP are blocked.');return;}
 if(cmd==='unlock'){if(file!=='CONFIRM-CUTOVER')throw Error('Use unlock CONFIRM-CUTOVER only after old VPS is stopped and queues are reconciled.');m.unlock();console.log('Migration mode cleared. Start dashboard only after confirming no duplicate sends.');return;}
 if(!file)throw Error('Use lock | unlock CONFIRM-CUTOVER | create <backup> [workspace] | verify <backup> | apply <backup> <new-workspace> [--replace-existing].');
 const f=path.resolve(file);
 if(cmd==='create'){const base=require('../lib/multiconfig').BASE_DIR,rel=path.relative(base,f);if(!rel||!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel))throw Error('Choose backup path outside private data.');const e=m.snapshot(password,workspace?path.resolve(workspace):process.cwd());fs.writeFileSync(f,e.archive,{flag:'wx',mode:0o600});console.log(JSON.stringify(e.info));return;}
 if(fs.statSync(f).size>257*1024*1024)throw Error('Archive too large.');
 const encrypted=fs.readFileSync(f);
 if(cmd==='verify')console.log(JSON.stringify(m.verify(encrypted,password)));
 else if(cmd==='apply'&&workspace)console.log(JSON.stringify(m.applyArchive(encrypted,password,workspace,{replace:opts.includes('--replace-existing')})));
 else throw Error('Invalid operation.');
}
if(require.main===module)main().catch(e=>{console.error('Migration failed: '+e.message);process.exitCode=1;});
