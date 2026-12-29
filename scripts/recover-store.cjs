'use strict';
// Export a previous snapshot to a NEW file for manual inspection, never restore in place.
const fs=require('node:fs'),path=require('node:path'),json=require('../lib/sdk/json-store'),{BASE_DIR}=require('../lib/multiconfig');
function exportPrevious(name,destination,base=BASE_DIR){
 if(!['articles','longform-projects'].includes(name))throw Error('Pilih articles atau longform-projects.');
 const root=fs.realpathSync(base),target=path.resolve(destination),parent=fs.realpathSync(path.dirname(target));
 if(parent===root||parent.startsWith(root+path.sep))throw Error('Tujuan harus di luar data aktif.');
 const source=path.join(root,'studio',name+'.json.previous'),r=json.load(source,'array');if(!r)throw Error('Snapshot sebelumnya tidak ditemukan.');
 // Validate record identity against the live collection schema as well.
 json.validate(r.value,path.join(root,'studio',name+'.json'),'array');
 const fd=fs.openSync(target,'wx',0o600);try{fs.writeFileSync(fd,r.raw);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 return {collection:name,records:r.value.length,exported:true,restored:false};
}
if(require.main===module){try{if(process.argv.length!==4)throw Error('Usage: node scripts/recover-store.cjs articles|longform-projects <new-file.json>');console.log(JSON.stringify(exportPrevious(process.argv[2],process.argv[3])));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={exportPrevious};
