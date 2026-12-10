import fs from 'node:fs';
const h=fs.readFileSync('data/raw/details/cards-110802.html','utf8');
console.log([...new Set([...h.matchAll(/https:\/\/static\.kouryaku\.tools\/umamusume\/images\/[^"\s<>?\\]+/g)].map(x=>x[0]))].slice(0,25));
