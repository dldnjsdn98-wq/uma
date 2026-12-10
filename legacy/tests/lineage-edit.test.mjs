import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLineage,restoreLineage,CLASSIC_TARGET} from '../dist/lineage.js';
import {editLineageFactor} from '../dist/lineage-edit.js';
import {correctionMarkup} from '../dist/lineage-view.js';
const cards=Array.from({length:12},(_,i)=>({id:String(i+1),characterId:i+1,aptitudeTurf:7,aptitudeDirt:7,aptitudeShort:7,aptitudeMile:7,aptitudeMiddle:7,aptitudeLong:7,aptitudeRunner:7,aptitudeLeader:7,aptitudeBetweener:7,aptitudeChaser:7})),owned=cards.map(c=>c.id);
const create=()=>buildLineage(cards.slice(0,7),cards,owned,CLASSIC_TARGET,{surface:'turf',distance:2200,style:'2'},'middle',()=>10);
test('great-grandparent style stars only reach its child and grandchild, with exact deficit',()=>{
 const plan=create(),data=structuredClone(cards);data.find(c=>c.id===plan.nodes[3].cardId).aptitudeLeader=6;
 const edited=editLineageFactor(plan,7,{type:'leader',stars:3},data,owned);
 assert.equal(edited.metrics[3].leader.applied,3);assert.equal(edited.metrics[3].leader.start,7);
 assert.deepEqual(edited.metrics[3].leader.contributors,[7]);assert.equal(edited.metrics[0].leader.applied,0);
 assert.equal(edited.metrics[1].leader.applied,3);assert.equal(edited.metrics[4].leader.applied,0);
 const html=correctionMarkup(edited,c=>c.id,{cards:data});assert.match(html,/필요 최소/);assert.match(html,/부족/);assert.match(html,/현조부 4명/);
 assert.equal(plan.nodes[7].factor.type,'middle');
});
test('manual off-course red is warned and survives restoration as a draft',()=>{
 const edited=editLineageFactor(create(),1,{type:'dirt',stars:1},cards,owned);
 assert.ok(edited.editWarnings.some(w=>w.includes('대회 종류')));assert.equal(edited.feasible,false);
 const restored=restoreLineage(edited,cards,owned);assert.deepEqual(restored.nodes[1].factor,{type:'dirt',stars:1});
});
