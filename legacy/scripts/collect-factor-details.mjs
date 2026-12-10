import fs from 'node:fs';
const manifest=JSON.parse(fs.readFileSync('data/raw/gametora/manifest.json','utf8').replace(/^\uFEFF/,''));
const keys=['factors','static/scenario_factors','static/skill_conditions','static/skill_condition_values','static/skill_effect_values'];
async function fetchOne(key){const url='https://gametora.com/data/umamusume/'+key+'.'+manifest[key]+'.json';const response=await fetch(url);if(!response.ok)throw Error(key+' '+response.status);const data=await response.json();fs.writeFileSync('data/raw/gametora/'+key.replaceAll('/','-')+'.json',JSON.stringify(data));console.log(key,Array.isArray(data)?data.length:Object.keys(data).length,JSON.stringify(Array.isArray(data)?data[0]:data).slice(0,1800));}
const results=await Promise.allSettled(keys.map(fetchOne));for(const r of results)if(r.status==='rejected')throw r.reason;
