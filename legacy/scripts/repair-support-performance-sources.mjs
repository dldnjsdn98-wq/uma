import fs from 'node:fs';
const audit=JSON.parse(fs.readFileSync('dist/data/support-performance-audit.json'));
const base=JSON.parse(fs.readFileSync('dist/data/catalog.json')).source;
for(const id of audit.missing){
 const response=await fetch(`${base}/supports/${id}`);if(!response.ok){console.log(id,response.status);continue;}
 const html=await response.text();fs.writeFileSync(`data/raw/details/supports-${id}.html`,html);
 const records=[...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)].flatMap(m=>{try{return [JSON.parse(m[1])[1]]}catch{return []}}).filter(x=>typeof x==='string').join('').split('\n').flatMap(l=>{try{return [JSON.parse(l.slice(l.indexOf(':')+1))]}catch{return []}});
 let found;const visit=v=>{if(!v||typeof v!=='object')return;if(v.supportCard?.id===Number(id))found=v.supportCard;for(const x of Object.values(v))if(typeof x==='object')visit(x);};records.forEach(visit);
 if(found){fs.writeFileSync(`dist/data/supports/${id}.json`,JSON.stringify(found));console.log('recovered',id)}else console.log('no structured record',id);
}
