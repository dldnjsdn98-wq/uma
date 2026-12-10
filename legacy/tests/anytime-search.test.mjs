import test from 'node:test';
import assert from 'node:assert/strict';
import {preciseSearch,enumerateAssignments} from '../dist/precise-search.js';
import {searchPlans} from '../dist/campaign-engine.js';
const cards=Array.from({length:5},(_,i)=>({id:String(i+1),characterId:i+1,...Object.fromEntries(['Turf','Dirt','Short','Mile','Middle','Long','Runner','Leader','Betweener','Chaser'].map(k=>['aptitude'+k,7]))}));
const owned=cards.map(c=>c.id),race={surface:'turf',distance:2200,style:'2'};
test('fast incumbent is emitted before refinement and survives a time limit',()=>{
 const events=[];let clock=0;const data={groups:[{id:1,point:3,members:[1,2,3,4,5]}]};
 const out=preciseSearch({id:'1'},null,cards,owned,data,{race,budgetMs:1,now:()=>clock++,onProgress:p=>events.push(structuredClone(p))});
 assert.equal(events[0].phase,'initial');assert.ok(events[0].alternatives.length);
 assert.deepEqual(out.alternatives,events[0].alternatives);assert.equal(out.scope.completed,false);assert.equal(out.scope.optimalWithinScope,false);
});
test('upper-bound pruning agrees with exhaustive validated assignments for varied scores and constraints',()=>{
 for(let seed=1;seed<=3;seed++){
  const data={groups:Array.from({length:8},(_,i)=>({id:i+1,point:(i*seed)%7+1,members:cards.filter(c=>((c.characterId*17+i*seed*13)%5)!==0).map(c=>c.characterId)}))};
  const options={race,budgetMs:Infinity,...(seed===2?{requiredSkills:['s'],parentRequiredSkills:['s'],skillCatalog:[{id:'s',name:'s',inherited:true,cards:['2']}]}:{}),...(seed===3?{treeDraft:[{index:3,cardId:'3',mode:'branch',instanceId:'b'}]}:{})};
  const ownership=seed===3?['1','2','3']:owned;let best=-Infinity;
  enumerateAssignments(cards[0],cards.slice(1),{budgetMs:Infinity,visit:n=>{
   const exactSlots=Object.fromEntries(n.slice(1).map((c,i)=>[i+1,c.id]));
   const out=searchPlans({id:'1'},null,cards,ownership,data,{...options,exactSlots});
   for(const p of out.alternatives)best=Math.max(best,p.score.base);
  }});
  const events=[],out=preciseSearch({id:'1'},null,cards,ownership,data,{...options,onProgress:p=>events.push(p.alternatives[0]?.score.base??-Infinity)});
  assert.equal(out.scope.completed,true);assert.equal(out.alternatives[0]?.score.base??-Infinity,best,'seed '+seed);
  for(let i=1;i<events.length;i++)assert.ok(events[i]>=events[i-1]);
 }
});
test('refinement escapes a beam-search trap and publishes a strictly better result',()=>{
 const many=Array.from({length:48},(_,i)=>({...cards[0],id:String(i+1),characterId:i+1}));
 const data={groups:[...Array.from({length:44},(_,i)=>({id:i+1,point:60,members:[1,i+2]})),{id:100,point:59,members:[1,46,47,48]}]};
 const events=[],out=preciseSearch({id:'1'},null,many,many.map(c=>c.id),data,{race,budgetMs:Infinity,onProgress:p=>events.push({phase:p.phase,score:p.alternatives[0]?.score.base})});
 assert.equal(events[0].phase,'initial');assert.equal(events[0].score,120);
 assert.ok(events.some(p=>p.phase==='improved'&&p.score>120));assert.equal(out.alternatives[0].score.base,413);
 assert.ok(out.scope.scorePruned>0);assert.equal(out.scope.completed,true);
});

 test('unowned final runner can be planned with warning while parent ownership remains enforced',()=>{
 const data={groups:[{id:1,point:3,members:[1,2,3,4,5]}]};
 const out=preciseSearch({id:'1'},null,cards,owned.filter(id=>id!=='1'),data,{race,budgetMs:Infinity});
 assert.ok(out.alternatives.length);assert.match(out.alternatives[0].ownershipWarning,/미보유/);
 const fail=preciseSearch({id:'1'},null,cards,[],data,{race,budgetMs:Infinity});assert.equal(fail.alternatives.length,0);assert.ok(fail.diagnostics.length);assert.ok(fail.diagnostics.some(d=>/보유/.test(d.message)));assert.ok(fail.diagnostics.every(d=>d.count>0));
 });
