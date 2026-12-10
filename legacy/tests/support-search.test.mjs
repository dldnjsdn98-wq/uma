import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filterSupports} from '../dist/support-search.js';
const cards=[{id:1,name:'파인 모션',title:'역사도 미식도 빠짐없이',command:3,rarity:3},{id:2,name:'파인 모션',title:'트레센 학원',command:4,rarity:1},{id:3,name:'단츠 플레임',title:'그리고 막은 오른다',command:1,rarity:3}];
const label=c=>c.name+' '+c.title,owned=c=>c.rarity<3||c.id===3;
test('support slot search matches Korean character and card title, ignoring spaces',()=>{
 assert.equal(filterSupports(cards,{query:'파인모션'},label,owned).length,2);
 assert.equal(filterSupports(cards,{query:'미식도'},label,owned)[0].id,1);
});
test('support slot search combines type rarity and ownership without mutating candidates',()=>{
 assert.equal(filterSupports(cards,{query:'파인',type:'3',rarity:'3',ownership:'unowned'},label,owned)[0].id,1);
 assert.equal(filterSupports(cards,{query:'파인',ownership:'owned'},label,owned)[0].id,2);
 assert.equal(filterSupports(cards,{query:'없음'},label,owned).length,0);
 assert.equal(cards.length,3);
});
