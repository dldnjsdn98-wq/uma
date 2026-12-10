import {lineageDisplayIndex,correctionMarkup} from '../dist/lineage-view.js';
import fs from 'node:fs';import test from 'node:test';import assert from 'node:assert/strict';
import {searchPlans} from '../dist/campaign-engine.js';import {foundationEligible,restoreLineage,validateTrainingOwnership} from '../dist/lineage.js';
const ko=JSON.parse(fs.readFileSync('dist/data/ko.json')),cards=JSON.parse(fs.readFileSync('dist/data/catalog.json')).cards.filter(c=>ko.cards[c.id]?.release<='2026-10-26'),data=JSON.parse(fs.readFileSync('dist/data/affinity.json')),skillCatalog=JSON.parse(fs.readFileSync('dist/data/inherited-skills.json')).skills,owned=cards.map(c=>String(c.id));
const runner={id:'106601',style:'1'},pair=['102001','106802'];const run=extra=>searchPlans(runner,null,cards,owned,data,{selfPairIds:pair,skillCatalog,...extra});
test('owned parent/grandparent exchange compares independently validated full pedigrees',()=>{const out=run({});assert.ok(out.alternatives.length,out.error);assert.equal(out.selfPairComparison.length,2);assert.deepEqual(out.selfPairComparison.map(c=>c.parent),pair);for(const p of out.alternatives){assert.deepEqual([p.slots[1],p.slots[3]],p.selfPairOrder);assert.ok(p.lineage.checks.every(c=>c.passed));assert.ok(p.lineage.checks.every(c=>c.passed));}assert.equal(out.alternatives[0].score.base,Math.max(...out.selfPairComparison.map(c=>c.score??-1)));});
test('disabling exchange respects order and a parent skill pin excludes the conflicting direction',()=>{assert.equal(run({selfPairSwap:false}).selfPairComparison.length,1);const pins=[pair[0],'103102'].map(card=>skillCatalog.find(s=>s.cards.includes(card)).id),out=run({requiredSkills:pins,parentRequiredSkills:pins});assert.ok(out.alternatives.length,out.error);assert.ok(out.alternatives.every(p=>p.slots[1]===pair[0]));assert.equal(out.selfPairComparison[1].score,null);assert.match(out.selfPairComparison[1].error,/고정/);});
test('selected own pair requires two distinct owned outfits',()=>{assert.match(run({selfPairIds:[pair[0],'']}).error,/2명/);assert.match(run({selfPairIds:[pair[0],pair[0]]}).error,/2명/);});
test('boundary supplier requires native turf A and target red aptitude',()=>{assert.ok(foundationEligible({aptitudeTurf:7,aptitudeDirt:7},'dirt'));assert.equal(foundationEligible({aptitudeTurf:6,aptitudeDirt:7},'dirt'),false);assert.equal(foundationEligible({aptitudeTurf:7,aptitudeDirt:6},'dirt'),false);});
test('missing native dirt supplier can use one rental per earlier training and correct native aptitude',()=>{const limited=cards.filter(c=>c.aptitudeDirt<7).map(c=>String(c.id));const out=searchPlans(runner,null,cards,limited,data,{mandatory:pair});assert.ok(out.alternatives.length,out.error);const p=out.alternatives[0];assert.ok(p.lineage.rentalStages.some(r=>r.position>=7));assert.ok(p.lineage.ownership.passed);assert.ok(p.lineage.checks.every(c=>c.passed));});
test('native turf A remains mandatory for foundation suppliers',()=>{const limited=cards.filter(c=>!(c.aptitudeTurf>=7&&c.aptitudeDirt>=7));const out=searchPlans(runner,null,limited,owned,data,{mandatory:pair});assert.equal(out.alternatives.length,0);assert.ok(out.error);});

test('per-training ownership rejects two rentals and unowned self parents, not loans in separate stages',()=>{
 const nodes=Array.from({length:7},(_,index)=>({index,cardId:String(index)}));
 const rentals=[{position:2,trainingIndex:0},{position:4,trainingIndex:1}];
 assert.ok(validateTrainingOwnership(nodes,['0','1','3'],rentals).passed);
 assert.equal(validateTrainingOwnership(nodes,['0','1','3'],[...rentals,{position:3,trainingIndex:1}]).passed,false);
 assert.equal(validateTrainingOwnership(nodes,['0','3'],rentals).passed,false);
 assert.equal(validateTrainingOwnership(nodes,['0','1','5'],rentals).passed,false);
});

test('display places self branch and own grandparent above rentals without changing logical indices',()=>{
 const plan={selfBranch:2,rentalStages:[{position:5,trainingIndex:2}]};
 assert.equal(lineageDisplayIndex(plan,{index:2}),1);assert.equal(lineageDisplayIndex(plan,{index:6}),3);assert.equal(lineageDisplayIndex(plan,{index:5}),4);assert.equal(lineageDisplayIndex(plan,{index:13}),7);
});
test('correction explanation lists style, star totals and actual ancestor identifiers',()=>{const out=run({}),html=correctionMarkup(out.alternatives[0].lineage,c=>String(c.id),{cards});assert.match(html,/도주: 기본/);assert.match(html,/선행: 기본/);assert.match(html,/합산:/);assert.match(html,/흰 인자 더트 유전자는 요구하지 않습니다/);});
