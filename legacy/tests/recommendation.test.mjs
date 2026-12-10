import {test} from 'node:test';import assert from 'node:assert/strict';import {compatibility,rankSkills,families,suggestDeck} from '../dist/recommendation-engine.js';
import {acquisition,compareSkills,additionalCards,recommendationPool} from '../dist/recommendation-engine.js';
import fs from 'node:fs';
const event={ground:1,distance:2200,track:10009,turn:1,season:2,weather:2,condition:2,banned:['독점력']};
const skill=(id,extra={})=>({id,name:id,conditions:[],versions:[],parents:[],hint:['1'],event:[],...extra});
test('additional candidates exclude selected cards, their characters and already covered skills; lower rarities are opt-in',()=>{
 const cards=[{id:'1',rarity:3},{id:'2',rarity:3},{id:'3',rarity:3},{id:'4',rarity:2},{id:'5',rarity:1},{id:'6',rarity:3}];
 const supports=cards.map((c,i)=>({id:c.id,characterId:i===1?10:10+i,skills:i===0||i===5?['a']:['b']}));
 const ranked=['a','b'].map(id=>({...skill(id),score:100,fit:{valid:true}}));
 assert.deepEqual(recommendationPool(cards).map(c=>c.id),['1','2','3','6']);
 assert.deepEqual(additionalCards(cards,supports,ranked,['1']).map(x=>x.card.id),['3']);
 assert.deepEqual(additionalCards(cards,supports,ranked,['1'],null,true).map(x=>x.card.id),['3','4','5']);
});
test('course mismatch, unknown dynamic conditions, OR alternatives',()=>{assert.equal(compatibility(skill('a',{conditions:['distance_type==4']}),event,3).valid,false);assert.equal(compatibility(skill('a',{conditions:['distance_type==4@distance_type==3&order>=4']}),event,3).valid,true);assert.equal(compatibility(skill('a',{name:'독점력'}),event,3).valid,false)});
test('mandatory skills override duplicate penalty but not event bans',()=>{const skills=[skill('1'),skill('2'),skill('3',{name:'독점력'})];const ranked=rankSkills(skills,{event,style:3,required:['1','3'],mainSkills:new Set(['1','2']),familyMap:families(skills)});assert.equal(ranked[0].id,'1');assert.equal(ranked.find(s=>s.id==='3').score,0);assert.equal(ranked.find(s=>s.id==='2').duplicate,true)});
test('gold and lower tier skill family overlap',()=>{const map=families([skill('1',{versions:['2']}),skill('2')]);assert.ok(map.get('2').has('1'))});
test('suggestion excludes runner and duplicate support characters',()=>{const cards=[{id:'1'},{id:'2'},{id:'3'}],supports=[{id:'1',characterId:10,skills:['a']},{id:'2',characterId:20,skills:['a']},{id:'3',characterId:20,skills:['b']}];const r=[{...skill('a'),score:100,fit:{valid:true}},{...skill('b'),score:50,fit:{valid:true}}];const deck=suggestDeck(cards,cards,supports,r,10);assert.equal(deck.filter(Boolean).length,1);assert.equal(deck[0],'2')});
test('OR preconditions stay conjunctive with activation conditions',()=>{
 const s=skill('a',{conditions:['running_style==1@running_style==2&distance_type==4'],conditionGroups:[{precondition:'running_style==1@running_style==2',condition:'distance_type==4'}]});
 assert.equal(compatibility(s,event,1).valid,false);
 assert.equal(compatibility(skill('b',{conditions:['distance_type==3&unknown_key==1']}),event,1).unknown,true);
 assert.equal(compatibility(skill('b'),event,1).unknown,true);
});
test('character routes, gold families, bans and no acquisition are distinct',()=>{
 const skills=[skill('white',{rarity:1,versions:['gold']}),skill('gold',{rarity:2}),skill('body',{rarity:1}),skill('banned',{name:'독점력',rarity:1}),skill('missing',{rarity:1}),skill('wrong',{rarity:1,conditions:['running_style==4']})];
 const map=families(skills),mainRoutes=acquisition(skills,[],{id:'runner',innate:['body'],awakening:['gold']}),factorRoutes=acquisition(skills,['1'],{id:'factor',innate:['body']});factorRoutes.delete('missing');
 const ranked=rankSkills(skills,{event,style:1,required:['banned','wrong'],mainSkills:new Set(mainRoutes.keys()),familyMap:map});
 const rows=compareSkills(ranked,{mainRoutes,factorRoutes,familyMap:map}),row=id=>rows.find(s=>s.id===id);
 assert.equal(row('white').mainRoutes[0].exact,false);assert.equal(row('gold').eligible,false);
 assert.equal(row('body').benefit,'본체에서 확보 가능');assert.equal(row('missing').comparisonScore,0);
 assert.equal(row('banned').comparisonScore,0);assert.equal(row('wrong').comparisonScore,0);
 assert.ok(row('white').factorRoutes.every(r=>r.label.includes('확률')));
});
test('saved metadata classifies passive skills and includes non-preset outfits',()=>{
 const b=JSON.parse(fs.readFileSync(new URL('../dist/data/skills.json',import.meta.url)));
 assert.equal(b.skills.find(s=>s.id==='200162').passive,true);
 assert.equal(b.skills.find(s=>s.id==='200512').passive,false);
 assert.equal(b.skills.find(s=>s.id==='1200011').factorEligible,false);
 assert.ok(b.characters.find(c=>c.id==='100101').awakening.length);
 assert.ok(b.characters.find(c=>c.id==='113301').awakening.length);
});
test('rental remains available when owned candidates are exhausted; body skills are not scored twice',()=>{
 const cards=[{id:'1'},{id:'2'}],supports=[{id:'1',characterId:1,skills:['a']},{id:'2',characterId:2,skills:['b']}],ranked=[{...skill('a'),score:100,fit:{valid:true}},{...skill('b'),score:50,fit:{valid:true}}];
 assert.deepEqual(suggestDeck([],cards,supports,ranked),['','','','','','1']);
 assert.deepEqual(suggestDeck(cards,cards,supports,ranked,null,new Set(['a'])),['2','','','','','']);
});
