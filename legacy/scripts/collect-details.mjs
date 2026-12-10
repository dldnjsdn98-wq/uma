import fs from 'node:fs';
import {records,find} from './catalog.mjs';
const cat=JSON.parse(fs.readFileSync('dist/data/catalog.json'));
const base=cat.source;
fs.mkdirSync('dist/assets/cards',{recursive:true});fs.mkdirSync('dist/assets/supports',{recursive:true});
fs.mkdirSync('data/raw/details',{recursive:true});
const jobs=[...cat.cards.map(x=>['cards',x.id]),...cat.supports.map(x=>['supports',x.id])];
let done=0,failed=[];
async function worker(){while(jobs.length){const [type,id]=jobs.shift();try{
const path='data/raw/details/'+type+'-'+id+'.html';
let html;if(fs.existsSync(path))html=fs.readFileSync(path,'utf8');else{const r=await fetch(base+'/'+type+'/'+id);if(!r.ok)throw Error(r.status);html=await r.text();fs.writeFileSync(path,html);}
const data=find(records(html),type==='cards'?'card':'supportCard');
if(!data)failed.push({type,id,error:'Structured detail missing; inspect source page'}); if(data){fs.mkdirSync('dist/data/'+type,{recursive:true});fs.writeFileSync('dist/data/'+type+'/'+id+'.json',JSON.stringify(data));}
const urls=[...html.matchAll(/https:\/\/static\.kouryaku\.tools\/umamusume\/images\/[^"\s<>?\\]+/g)].map(x=>x[0]);
const url=type==='cards' ? urls.find(u=>u.includes('/cards/'+(data?.dressId||id)+'/')&&u.endsWith('/chara_stand.png')) : urls.find(u=>u.includes('/'+type+'/'+id+'/')&&u.endsWith('/thumb.png'))||urls.find(u=>u.includes('/'+type+'/'+id+'/')&&u.endsWith('.png'));
if(url&&!fs.existsSync('dist/assets/'+type+'/'+id+'.png')){const r=await fetch(url);if(!r.ok)throw Error('image '+r.status);fs.writeFileSync('dist/assets/'+type+'/'+id+'.png',Buffer.from(await r.arrayBuffer()));}
}catch(e){failed.push({type,id,error:String(e)})}
done++;if(done%50===0)console.log('Collected',done,'/',834,'errors',failed.length);
await new Promise(r=>setTimeout(r,150));
}}
await Promise.all([worker(),worker()]);
fs.writeFileSync('data/raw/collection-result.json',JSON.stringify({done,failed},null,2));console.log('Finished',done,'errors',failed.length);


