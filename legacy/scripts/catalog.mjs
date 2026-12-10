import fs from 'node:fs';
export function records(html){
return [...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)].flatMap(m=>{try{return [JSON.parse(m[1])[1]]}catch{return []}}).filter(x=>typeof x==='string').join('').split('\n').flatMap(l=>{try{return [JSON.parse(l.slice(l.indexOf(':')+1))]}catch{return []}});
}
export function find(items,key){let result;function walk(v){if(!v||typeof v!=='object')return;if(v[key]&&(!result||v[key].length>result.length))result=v[key];for(const x of Object.values(v))if(typeof x==='object')walk(x)}items.forEach(walk);return result}
const read=p=>records(fs.readFileSync('data/raw/utools/'+p+'.html','utf8'));
const catalog={source:'https://xn--gck1f423k.xn--1bvt37a.tools',collectedAt:new Date().toISOString(),koreanReleaseVerified:false,cards:find(read('cards'),'cards'),supports:find(read('supports'),'supportCards'),skills:find(read('skills'),'skills'),relations:find(read('characters'),'successionRelationCategories')};
fs.mkdirSync('dist/data',{recursive:true});
fs.writeFileSync('dist/data/catalog.json',JSON.stringify(catalog));
console.log(Object.fromEntries(Object.entries(catalog).filter(([k,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length])));
