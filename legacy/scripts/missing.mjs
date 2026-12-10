import fs from 'node:fs';import{records}from './catalog.mjs';
const cat=JSON.parse(fs.readFileSync('dist/data/catalog.json'));
for(const c of cat.supports)if(!fs.existsSync('dist/data/supports/'+c.id+'.json')){
const r=records(fs.readFileSync('data/raw/details/supports-'+c.id+'.html','utf8'));console.log('missing',c.id,c.name);function w(x){if(!x||typeof x!=='object')return;for(const[k,v]of Object.entries(x)){if(k.toLowerCase().includes('support'))console.log(k,JSON.stringify(v).slice(0,100));if(typeof v==='object')w(v)}}r.forEach(w);
}
