'use strict';
const s=require('./studio');
const choices=[['en','English'],['id','Bahasa Indonesia'],['es','Español'],['fr','Français'],['de','Deutsch'],['pt','Português'],['it','Italiano'],['nl','Nederlands'],['ar','العربية'],['hi','हिन्दी'],['ja','日本語'],['ko','한국어'],['zh','中文'],['vi','Tiếng Việt'],['th','ไทย'],['ms','Bahasa Melayu'],['ru','Русский']];
function code(value){const v=s.text(value,35,'Kode bahasa',true);try{return Intl.getCanonicalLocales(v)[0];}catch{s.fail('Gunakan kode bahasa BCP 47, contoh en, id, ja.');}}
function get(){return {defaultCode:s.read('content-language',{defaultCode:'en'}).defaultCode,choices:choices.map(([code,label])=>({code,label}))};}
function save(a){const defaultCode=code(a.defaultCode);s.write('content-language',{defaultCode});return get();}
function name(v){try{const c=Intl.getCanonicalLocales(v)[0];return choices.find(x=>x[0]===c)?.[1]||new Intl.DisplayNames(['en'],{type:'language',fallback:'none'}).of(c)||v;}catch{return v;}}
const defaultCode=()=>get().defaultCode,defaultName=()=>name(defaultCode()),templateCode=()=>defaultCode().split('-')[0]==='id'?'id':'en';
module.exports={get,save,code,name,defaultCode,defaultName,templateCode};
