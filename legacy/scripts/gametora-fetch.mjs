import fs from 'node:fs';
const html=fs.readFileSync('data/raw/gametora/characters.html','utf8');
const urls=[...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m=>m[1]).filter(u=>u.startsWith('/_next/static/chunks/'));
await Promise.all(urls.map(async u=>{const r=await fetch('https://gametora.com'+u);fs.writeFileSync('data/raw/gametora/'+u.split('/').pop(),await r.text());}));
