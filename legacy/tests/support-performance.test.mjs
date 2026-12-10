import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {effectAt,relativePerformance} from '../dist/support-performance.js';
const db=JSON.parse(fs.readFileSync(new URL('../dist/data/support-performance.json',import.meta.url)));
test('all catalog cards normalize; absent is zero and missing stays null',()=>{
 assert.equal(db.cards.length,db.audit.catalogCards);
 for(const c of db.cards){assert.equal(c.ownedLevel,null);assert.equal(c.ownedLimitBreak,null);for(const m of Object.values(c.effects)){assert.equal(m.values.length,50);assert.ok(m.values.every(v=>v===null||Number.isFinite(v)));}}
 const fine=db.cards.find(c=>c.id==='30214');assert.equal(effectAt(fine,'skillPt',50),0);assert.equal(fine.unique.effects.find(e=>e.type===30).value,2);
 for(const id of db.audit.missing)assert.equal(effectAt(db.cards.find(c=>c.id===id),'skillPt',50),null);
});
test('level validation and conditional bonuses never enter base metrics',()=>{
 const almond=db.cards.find(c=>c.id==='30242');assert.equal(effectAt(almond,'skillPt',30),0);assert.equal(effectAt(almond,'skillPt',50),1);assert.equal(effectAt(almond,'skillPt',0),null);
 const r=db.cards.find(c=>c.rarity===1);assert.equal(effectAt(r,'skillPt',50),null);
 const scores=relativePerformance(almond,db.cards,50);assert.equal(scores.pt.terms.find(t=>t.field==='skillPt').value,1);assert.ok(scores.pt.score>=0&&scores.pt.score<=100);
 assert.equal(relativePerformance(almond,db.cards,0).pt.score,null);
});
