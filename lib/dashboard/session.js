'use strict';
const crypto=require('node:crypto');
function createSessions({getRevision,now=Date.now,ttl=8*60*60*1000,rememberTtl=30*24*60*60*1000,limit=100}={}){
 const active=new Map();
 const prune=()=>{for(const [id,s] of active)if(s.expires<=now())active.delete(id);};
 function issue(remember=false){
  const revision=getRevision();if(!revision)return null;
  prune();while(active.size>=limit)active.delete(active.keys().next().value);
  const token=crypto.randomBytes(32).toString('hex'),maxAge=remember?rememberTtl:ttl;
  active.set(token,{revision,expires:now()+maxAge});return {token,maxAge};
 }
 function valid(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return false;
  prune();const s=active.get(token);if(!s)return false;
  if(s.revision!==getRevision()){active.delete(token);return false;}return true;
 }
 return {issue,valid,logout:token=>active.delete(token),clear:()=>active.clear()};
}
module.exports={createSessions};
