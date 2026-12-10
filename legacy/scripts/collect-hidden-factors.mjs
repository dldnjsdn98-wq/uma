import fs from 'node:fs';
const url='https://uma.inven.co.kr/dataninfo/friends/?vtype=pc';
const response=await fetch(url);if(!response.ok)throw Error('HTTP '+response.status);
const html=await response.text();fs.mkdirSync('data/private/factor-research',{recursive:true});
fs.writeFileSync('data/private/factor-research/inven-friends.html',html);
for(const name of ['가을 각성','태양계','연전연승']){const i=html.indexOf(name);console.log(name,i,html.slice(Math.max(0,i-160),i+220));}
console.log([...html.matchAll(/<script[^>]*src=["']([^"']+)/g)].map(m=>m[1]).filter(s=>/uma|factor|friends/.test(s)));
const factors=[...html.matchAll(/<option value="(\d+)" data-factor-type="9">\s*([^<]+?)\s*<\/option>/g)].map(m=>({id:m[1],name:m[2].trim()}));
fs.writeFileSync('data/private/factor-research/inven-special-factors.json',JSON.stringify({source:url,checkedAt:'2026-10-28',factors},null,2));
console.log(JSON.stringify(factors,null,2));
console.log('유전자',JSON.stringify([...html.matchAll(/<option value="(500\d+)" data-factor-type="(\d+)">\s*([^<]+?)\s*<\/option>/g)].map(m=>({id:m[1],type:m[2],name:m[3].trim()})).filter(f=>Number(f.id)<5001101)));
