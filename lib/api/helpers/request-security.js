'use strict';
const loopback=req=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress);
function tls(req){return !!req.secure||(loopback(req)&&req.headers['x-forwarded-proto']==='https');}
function local(req){
 const h=req.headers||{};
 return loopback(req)&&/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(h.host||'')&&!Object.keys(h).some(k=>/^(forwarded|via|x-forwarded-.*|x-real-ip|cf-connecting-ip|cf-ray|cf-visitor|true-client-ip)$/i.test(k));
}
function sameOrigin(req){try{const u=new URL(req.headers.origin);return u.host===req.headers.host&&u.protocol===(tls(req)?'https:':'http:');}catch{return false;}}
module.exports={local,tls,sameOrigin};
