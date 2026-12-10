import fs from 'node:fs';
for(const page of ['cards','cards-100101','supports-30321']){
const html=fs.readFileSync('data/raw/utools/'+page+'.html','utf8');
const chunks=[...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)].flatMap(m=>{try{return [JSON.parse(m[1])[1]]}catch{return []}});
const text=chunks.filter(x=>typeof x==='string').join('');
fs.writeFileSync('data/raw/utools/'+page+'.rsc.txt',text);
console.log(page,text.length,text.slice(-500));
}

