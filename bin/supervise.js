'use strict';
const {spawn}=require('node:child_process'),path=require('node:path'),net=require('node:net');
let child,stopping=false,attempts=[],timer;
const script=path.join(__dirname,'serve.js');
function occupied(){return new Promise(resolve=>{const socket=net.connect(1826,'127.0.0.1');socket.setTimeout(1000);socket.once('connect',()=>{socket.destroy();resolve(true);});socket.once('error',()=>resolve(false));socket.once('timeout',()=>{socket.destroy();resolve(true);});});}
async function start(){if(stopping)return;if(await occupied()){console.error('Port 1826 already in use. Stop previous server.');process.exitCode=1;return;}if(stopping)return;child=spawn(process.execPath,[script],{cwd:process.cwd(),stdio:'inherit',windowsHide:false});child.once('error',()=>{console.error('Failed to launch server.');process.exitCode=1;});child.once('close',(code,signal)=>{child=null;if(stopping||code===0)return;if(code===73){console.error('Workspace terkunci; restart otomatis dihentikan.');process.exitCode=73;return;}const now=Date.now();attempts=attempts.filter(t=>now-t<5*60*1000);if(attempts.length>=5){console.error('Too many crashes; stopped for safety.');process.exitCode=1;return;}attempts.push(now);const delay=Math.min(30000,2000*attempts.length);console.error('Server stopped unexpectedly. Restarting in '+delay/1000+'s.');timer=setTimeout(start,delay);});}
function stop(){stopping=true;clearTimeout(timer);if(child&&!child.killed)child.kill('SIGTERM');}
process.on('SIGINT',stop);process.on('SIGTERM',stop);start();
