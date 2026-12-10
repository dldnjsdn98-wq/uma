import fs from 'node:fs';
const m=JSON.parse(fs.readFileSync('data/raw/gametora/manifest.json','utf8').replace(/^\uFEFF/,''));
for(const key of ['skills','ko/events/champions-meeting','racetracks']){
 const r=await fetch('https://gametora.com/data/umamusume/'+key+'.'+m[key]+'.json');const d=await r.json();fs.writeFileSync('data/raw/gametora/'+key.replaceAll('/','-')+'.json',JSON.stringify(d));console.log(key,Array.isArray(d)?d.length:Object.keys(d).slice(0,10),JSON.stringify(d).slice(0,200));
}
