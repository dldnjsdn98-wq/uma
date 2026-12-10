import test from 'node:test';
import assert from 'node:assert/strict';
import {runCandidateBatch} from '../dist/candidate-batch.js';
test('batch evaluates all candidates automatically and continues past conflicting locks',()=>{
 const events=[],evaluated=[];const result=runCandidateBatch(['first','locked','last'],{
  prepare:id=>{if(id==='locked')throw Error('기존 잠금 충돌');return {id};},
  evaluate:(prepared,limits)=>{evaluated.push(prepared.id);limits.onProgress({alternatives:[{score:{base:4}}]});return {alternatives:[{score:{base:8}}]};},
  emit:e=>events.push(e),now:()=>0
 });
 assert.deepEqual(evaluated,['first','last']);assert.equal(result.checked,3);assert.equal(result.complete,true);
 assert.equal(events.filter(e=>e.kind==='candidate-result'&&e.finished).length,3);
 assert.equal(events.find(e=>e.id==='locked'&&e.out)?.out.error,'기존 잠금 충돌');
 assert.ok(events.some(e=>e.kind==='candidate-result'&&!e.finished));
});
test('batch total budget leaves unprocessed candidates for resume without claiming completion',()=>{
 let time=0;const events=[];
 const result=runCandidateBatch(['a','b','c'],{budgetMs:10,candidateBudgetMs:6,now:()=>time,prepare:id=>({id}),emit:e=>events.push(e),evaluate:(p,o)=>{assert.ok(o.budgetMs<=6);time+=6;return {alternatives:[]};}});
 assert.equal(result.checked,2);assert.equal(result.complete,false);
 const attempted=new Set(events.filter(e=>e.finished).map(e=>e.id)),remaining=['a','b','c'].filter(id=>!attempted.has(id));assert.deepEqual(remaining,['c']);
 const resumed=runCandidateBatch(remaining,{prepare:id=>({id}),evaluate:()=>({alternatives:[]}),emit:()=>{},now:()=>0});assert.equal(resumed.complete,true);assert.equal(resumed.checked,1);
});
