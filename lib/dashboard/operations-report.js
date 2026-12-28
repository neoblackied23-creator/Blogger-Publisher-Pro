'use strict';
const s=require('./studio'),crypto=require('node:crypto');
function report(input={},now=Date.now()){
 const days=input.days===undefined?7:Number(input.days);if(![1,7,30].includes(days))s.fail('Periode harus 1, 7 atau 30 hari.');
 if(input.accountId||input.blogId)s.target(input.accountId,input.blogId);
 const own=x=>!input.accountId||x.accountId===input.accountId&&x.blogId===input.blogId;
 const start=Date.parse(new Date(now+7*3600000).toISOString().slice(0,10)+'T00:00:00+07:00')-(days-1)*86400000;
 const events=s.read('activity',[]).filter(x=>own(x)&&Date.parse(x.at)>=start&&Date.parse(x.at)<=now).map(({at,action,status,tool,articleId})=>({at,action,status,tool,articleId}));
 const counts=events.reduce((acc,x)=>(acc[x.status]=(acc[x.status]||0)+1,acc),{});
 const failures=require('./queue-safety').list(input);
 return{days,timezone:'Asia/Jakarta',from:new Date(start).toISOString(),to:new Date(now).toISOString(),counts,events,queueAttention:failures,activityWindowLimit:500,remoteDeliveryVerified:false};
}
function csv(input){const r=report(input),safe=v=>{let x=String(v??'');if(/^[\s]*[=+@-]/.test(x))x="'"+x;return '"'+x.replace(/"/g,'""')+'"';};return '\ufeff'+['at,action,status,tool,articleId',...r.events.map(x=>[x.at,x.action,x.status,x.tool,x.articleId].map(safe).join(','))].join('\r\n');}
function telegramStatus(){return{configured:!!process.env.BP_TELEGRAM_BOT_TOKEN&&!!process.env.BP_TELEGRAM_CHAT_ID,lastAttempt:s.read('telegram-alert-state',null)?.lastAttempt||null};}
let busy=false,timer=null;
async function alerts(fetcher=fetch,now=Date.now()){
 const token=String(process.env.BP_TELEGRAM_BOT_TOKEN||''),chat=String(process.env.BP_TELEGRAM_CHAT_ID||'');
 if(!/^\d+:[A-Za-z0-9_-]+$/.test(token)||! /^-?\d+$/.test(chat)||busy)return {status:'disabled-or-busy'};
 const state=s.read('telegram-alert-state',null),events=s.read('activity',[]).filter(x=>['failed','uncertain'].includes(x.status)&&['publish','schedule'].includes(x.action)&&Date.parse(x.at)>now-86400000);
 const hash=crypto.createHash('sha256').update(JSON.stringify(events.map(x=>[x.at,x.action,x.status,x.articleId]))).digest('hex');
 if(!state){s.write('telegram-alert-state',{digest:hash,lastAttempt:null,status:'baseline'});return{status:'baseline'};}
 if(!events.length){if(state.digest!==hash)s.write('telegram-alert-state',{...state,digest:hash});return{status:'no-alert'};}
 if(state.digest===hash||state.lastAttempt&&now-Date.parse(state.lastAttempt)<300000)return{status:'deduplicated'};
 busy=true;const lastAttempt=new Date(now).toISOString();
 try{s.write('telegram-alert-state',{digest:hash,lastAttempt,status:'uncertain'});const resp=await fetcher('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:'Blogger Publisher Pro: '+events.length+' failure/uncertain publication events in the last 24 hours. Review dashboard diagnostics. No automatic resend.'}),signal:AbortSignal.timeout(10000),redirect:'error'});const status=resp.ok?'accepted':'failed';s.write('telegram-alert-state',{digest:hash,lastAttempt,status});return{status};}catch{return{status:'uncertain'};}finally{busy=false;}
}
function start(){if(timer||!telegramStatus().configured)return;timer=setInterval(()=>alerts().catch(()=>{}),60000);timer.unref();}
function stop(){if(timer)clearInterval(timer);timer=null;}
module.exports={report,csv,telegramStatus,alerts,start,stop};
