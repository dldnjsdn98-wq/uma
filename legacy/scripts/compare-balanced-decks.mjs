import fs from 'node:fs';import {rankSkills,families,acquisition,suggestDeck} from '../dist/recommendation-engine.js';import {balancedDeck} from '../dist/balanced-deck.js';
const read=p=>JSON.parse(fs.readFileSync(p)),b=read('dist/data/skills.json'),cat=read('dist/data/catalog.json'),ko=read('dist/data/ko.json'),g=read('dist/data/cm39-guide.json'),p=read('dist/data/support-performance.json'),event=read('dist/data/events.json').events.find(e=>e.id==='cm39');
const all=cat.supports.filter(c=>c.rarity===3&&ko.supports[c.id]?.release<='2026-10-26'),map=families(b.skills);
// Reproducible comparison fixture, not a claim about the user's ownership.
const owned=all.filter(c=>Number(c.id)%3!==0),output=[];
for(const runner of g.runners){const group=g.groups[runner.pace],main=acquisition(b.skills,runner.mainDeckPresets[0].cards,b.characters.find(c=>c.id===runner.id));const ranked=rankSkills(b.skills,{event,style:runner.style,required:group.required.filter(s=>s.id).map(s=>s.id),bookmarks:group.recommended.filter(s=>s.id).map(s=>s.id),mainSkills:new Set(main.keys()),familyMap:map}).filter(s=>s.factorEligible&&s.localized&&(s.hint.length||s.event.length));
 const before=suggestDeck(owned,all,b.supports,ranked),after=balancedDeck({owned,all,supports:b.supports,ranked,performance:p.cards.filter(c=>all.some(x=>String(x.id)===c.id)),level:50});
 output.push({runner:runner.name,ownership:'테스트용: 출시 SSR 중 ID가 3의 배수가 아닌 카드 보유 가정',factorRunner:'미선택',level:50,before,after:after.deck,requiredCovered:after.requiredCovered,missingRequired:after.missingRequired,breakdown:after.rows.map(r=>r&&({id:r.card.id,name:ko.supports[r.card.id]?.name,parts:r.parts,total:r.total,reason:r.reason}))});
}
fs.writeFileSync('dist/data/balanced-deck-comparison.json',JSON.stringify(output,null,2));console.log(JSON.stringify(output.map(({runner,before,after,requiredCovered,missingRequired})=>({runner,before,after,requiredCovered,missingRequired})),null,2));
