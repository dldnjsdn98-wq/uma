import fs from 'node:fs';
const m=JSON.parse(fs.readFileSync('data/raw/gametora/manifest.json','utf8').replace(/^\uFEFF/,''));
for(const key of ['character-cards','characters','support-cards','ko/skills']){
const r=await fetch('https://gametora.com/data/umamusume/'+key+'.'+m[key]+'.json');
const data=await r.json();fs.writeFileSync('data/raw/gametora/'+key.replace('/','-')+'.json',JSON.stringify(data));
console.log(key,JSON.stringify(data).slice(0,2600));
}
