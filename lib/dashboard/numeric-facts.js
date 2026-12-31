'use strict';
// Conservative, language-aware comparison of explicit numeric expressions, not fact verification.
const {parseDocument}=require('htmlparser2');
const MONTHS=['january januari jan','february februari feb','march maret mar','april apr','may mei','june juni jun','july juli jul','august agustus aug agu','september sep sept','october oktober oct okt','november nov','december desember dec des'];
const monthMap=new Map(MONTHS.flatMap((m,i)=>m.split(' ').map(x=>[x,String(i+1).padStart(2,'0')])));
const month=[...monthMap.keys()].sort((a,b)=>b.length-a.length).join('|');
const n=String.raw`[+\-−]?\d+(?:[.,]\d+)*`;
const money=String.raw`(?:US\$|AU\$|CA\$|NZ\$|HK\$|S\$|USD|EUR|GBP|IDR|AUD|CAD|JPY|CNY|SGD|MYR|INR|\$|€|£|¥|Rp\.?|₹)`;
const magnitude='(?:thousand|million|billion|trillion|ribu|juta|miliar|triliun)';
const unit=String.raw`(?:percentage points?|persen poin|per cent|percent(?:age)?|persen|%|°\s*[CF]|degrees?\s+(?:Celsius|Fahrenheit)|kilometers? per hour|kilomet(?:er|re)s?|km/h|kph|mph|km|centimet(?:er|re)s?|cm|mm|met(?:er|re)s?|m|kilograms?|kg|grams?|mg|g|lit(?:er|re)s?|ml|l|kWh|MWh|GWh|kW|MW|GW|hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|months?|years?|jam|menit|detik|hari|minggu|bulan|tahun|miles?|tons?|tonnes?)`;
const iso=String.raw`\d{4}-\d{2}-\d{2}`;
const date=String.raw`(?:${iso}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:${month})\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:${month})\.?(?:,?\s+\d{4})?)`;
const amount=String.raw`(?:${money}\s*)?${n}(?:\s*${magnitude})?(?:\s*(?:${money}|${unit}))?`;
const pattern=new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${date}|\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm|UTC|GMT))?|${amount}(?:\s*(?:–|—|\bto\b|\bsampai\b|-)\s*${amount})?)(?![\p{L}\p{N}_])`,'giu');
const replaceMonth=new RegExp(String.raw`^(?:(${month})\.?\s+(\d{1,2})(?:st|nd|rd|th)?|(\d{1,2})(?:st|nd|rd|th)?\s+(${month})\.?)(?:,?\s+(\d{4}))?$`,'i');
function canonical(raw){
 let v=raw.normalize('NFKC').replace(/−/g,'-').replace(/\s+/g,' ').trim();
 const d=replaceMonth.exec(v);
 if(d){const mm=monthMap.get((d[1]||d[4]).toLowerCase()),dd=(d[2]||d[3]).padStart(2,'0');return (d[5]||'????')+'-'+mm+'-'+dd;}
 // Do not translate decimal separators, convert currencies/units or infer unspecified currency.
 v=v.replace(/\b(?:US\$|USD)\s*/gi,'USD ').replace(/(?:€|\bEUR)\s*/gi,'EUR ').replace(/(?:£|\bGBP)\s*/gi,'GBP ').replace(/\b(?:Rp\.?|IDR)\s*/gi,'IDR ');
 v=v.replace(/\s*(?:percentage points?|persen poin)\b/gi,' pp')
  .replace(/\s*(?:per cent|percent(?:age)?|persen|%)(?![\p{L}])/giu,'%')
  .replace(/\b(?:million|juta)\b/gi,'million').replace(/\b(?:billion|miliar)\b/gi,'billion')
  .replace(/\b(?:thousand|ribu)\b/gi,'thousand').replace(/\b(?:trillion|triliun)\b/gi,'trillion')
  .replace(/\bkilomet(?:er|re)s?\b/gi,'km').replace(/\bkilograms?\b/gi,'kg')
  .replace(/\b(?:hours?|hrs?|jam)\b/gi,'h').replace(/\b(?:minutes?|mins?|menit)\b/gi,'min')
  .replace(/\b(?:seconds?|secs?|detik)\b/gi,'sec').replace(/\b(?:days?|hari)\b/gi,'days')
  .replace(/\b(?:weeks?|minggu)\b/gi,'weeks').replace(/\b(?:months?|bulan)\b/gi,'months').replace(/\b(?:years?|tahun)\b/gi,'years');
 return v.replace(/(\d)\s*(?=(?:km|kg|kWh|MWh|GWh|kW|MW|GW|cm|mm|mg|ml|h|min|sec)\b)/g,'$1 ').replace(/\s*(?:–|—|\bto\b|\bsampai\b)\s*/gi,'–').replace(/\s+%/g,'%').replace(/\s+/g,' ').trim();
}
const block=new Set(['p','div','li','ol','ul','br','tr','td','th','h1','h2','h3','h4','h5','h6','blockquote','hr','table','figure','figcaption']);
function visible(body){
 const dom=parseDocument(require('./studio').renderMarkdown(String(body||''))),out=[];
 const stack=[dom];while(stack.length){const node=stack.pop();if(node===null){out.push('\n');continue;}if(['script','style','pre','code'].includes(node.name))continue;
  if(node.type==='text'){out.push(node.data);continue;}if(block.has(node.name)){out.push('\n');stack.push(null);}
  if(node.children)stack.push(...node.children.slice().reverse());
 }
 return out.join('');
}
function scan(text){
 const source=String(text||'').normalize('NFKC').replace(/https?:\/\/[^\s<>]+/gi,' ').replace(/\u00a0/g,' ');
 const values=new Map(),limit=500;let truncated=false;
 outer: for(const line of source.split(/\r?\n/))for(const m of line.matchAll(pattern)){
  const raw=m[0].trim(),key=canonical(raw);if(values.has(key))continue;
  if(values.size===limit){truncated=true;break outer;}values.set(key,raw);
 }
 return {values,truncated};
}
function compare(before,after){
 const a=scan(before),b=scan(after),removed=[...a.values].filter(([k])=>!b.values.has(k)).map(([,raw])=>raw),added=[...b.values].filter(([k])=>!a.values.has(k)).map(([,raw])=>raw);
 return {removed,added,matched:[...a.values.keys()].filter(k=>b.values.has(k)).length,truncated:a.truncated||b.truncated,requiresReview:!!(removed.length||added.length||a.truncated||b.truncated)};
}
const guidance='Preserve explicit numerical facts with their currencies, units, percentages versus percentage points, signs, ranges, dates, times, magnitude, attribution, and qualifiers. Do not silently convert, round, fabricate or change quantities. Summaries may omit nonessential details but must not distort retained facts. Flag uncertain changes for review.';
const note='Explicit numeric expressions only; no validation of factual meaning, attribution, spelled-out numbers, or context. Formatting or translation can create review flags. Missing source-note coverage is not proof of error.';
function articleCompare(before,after){
 const title=compare(before.title,after.title),body=compare(visible(before.body),visible(after.body));
 return {title,body,requiresReview:title.requiresReview||body.requiresReview,note};
}
function hints(notes,article){
 const a=scan(notes),b=scan(article);
 return {supplied:[...a.values.values()],article:[...b.values.values()],notInNotes:[...b.values].filter(([k])=>!a.values.has(k)).map(([,raw])=>raw),notInArticle:[...a.values].filter(([k])=>!b.values.has(k)).map(([,raw])=>raw),truncated:a.truncated||b.truncated,note};
}
module.exports={visible,compare,articleCompare,hints,scan,guidance};
