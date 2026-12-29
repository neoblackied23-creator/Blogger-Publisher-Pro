'use strict';
// Admission control does not interrupt or retry an accepted publication.
function limit(value,fallback,max){const n=Number(value);return Number.isSafeInteger(n)&&n>=1&&n<=max?n:fallback;}
function createGate({globalLimit=32,connectorLimit=16,now=()=>Date.now()}={}){
 if(!Number.isSafeInteger(globalLimit)||globalLimit<1||!Number.isSafeInteger(connectorLimit)||connectorLimit<1)throw Error('Invalid MCP concurrency limits.');
 const perKey=new Map();let active=0,peak=0,accepted=0,rejected=0,completed=0,failed=0,totalMs=0;
 function acquire(id){
  const current=perKey.get(id)||0;
  if(active>=globalLimit||current>=connectorLimit){rejected++;return null;}
  active++;accepted++;peak=Math.max(peak,active);perKey.set(id,current+1);const start=now();let released=false;
  return (ok=true)=>{if(released)return;released=true;active--;const left=perKey.get(id)-1;if(left)perKey.set(id,left);else perKey.delete(id);completed++;if(!ok)failed++;totalMs+=Math.max(0,now()-start);};
 }
 function status(){return{globalLimit,connectorLimit,active,peak,accepted,rejected,completed,failed,averageExecutionMs:completed?Math.round(totalMs/completed):0,scope:'process-since-startup'};}
 return{acquire,status};
}
const gate=createGate({globalLimit:limit(process.env.BP_MCP_MAX_INFLIGHT,32,256),connectorLimit:limit(process.env.BP_MCP_MAX_PER_CONNECTOR,16,256)});
module.exports={createGate,gate};
