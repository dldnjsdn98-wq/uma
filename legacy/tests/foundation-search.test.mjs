import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLineage,CLASSIC_TARGET,restoreLineage} from '../dist/lineage.js';
import {foundationFactorAssignments} from '../dist/foundation-factors.js';
import {searchPlans} from '../dist/campaign-engine.js';
import {preciseSearch} from '../dist/precise-search.js';
import {foundationFixtures} from './helpers/foundation-fixtures.mjs';
const race={surface:'turf',distance:2200,style:'2'};
const build=(f,control={})=>buildLineage(f.top,f.cards,f.cards.map(c=>c.id),CLASSIC_TARGET,race,'middle',()=>10,null,f.locks,1,control);

test('foundation validation can continue after the old forty-pair cutoff',()=>{
 const f=foundationFixtures()[0];
 assert.ok(build(f,{pairLimit:40}).error);
 const plan=build(f);assert.ok(plan.nodes,plan.error);
 assert.equal(plan.nodes.find(n=>n.index===15).cardId,'001');
 assert.equal(plan.nodes.find(n=>n.index===16).cardId,'002');
 assert.ok(plan.checks.every(c=>c.passed));
 assert.equal(restoreLineage(plan,f.cards,f.cards.map(c=>c.id)).ownership.passed,true);
});

test('a locked foundation card does not force its correction into the wrong sibling position',()=>{
 const f=foundationFixtures()[1],plan=build(f);assert.ok(plan.nodes,plan.error);
 assert.equal(plan.nodes.find(n=>n.index===15).cardId,'003');
 assert.notEqual(plan.nodes.find(n=>n.index===15).factor.type,'dirt');
 assert.equal(plan.nodes.find(n=>n.index===16).factor.type,'dirt');
 assert.ok(plan.checks.every(c=>c.passed));
 assert.equal(restoreLineage(plan,f.cards,f.cards.map(c=>c.id)).ownership.passed,true);
});

test('four-slot allocation respects exact locked stars and both child and grandchild requirements',()=>{
 const fixed={15:{factor:{type:'mile',stars:1}},18:{factor:{type:'turf',stars:2}}};
 const solutions=[...foundationFactorAssignments({mile:4,dirt:3},[{mile:4},{dirt:1}],[],[15,16,17,18],fixed,'middle')];
 assert.ok(solutions.length);
 for(const p of solutions){assert.deepEqual(p[0],fixed[15].factor);assert.deepEqual(p[3],fixed[18].factor);assert.equal(p[1].type,'mile');assert.equal(p[2].type,'dirt');}
 assert.equal([...foundationFactorAssignments({mile:10},[{dirt:7},{}],[],[15,16,17,18],{},'middle')].length,0);
});

test('four-slot pruning agrees with an independent exhaustive factor enumeration',()=>{
 const types=['dirt','mile','turf'],indices=[15,16,17,18];
 const combinations=[];for(const a of types)for(const b of types)for(const c of types)for(const d of types)combinations.push([a,b,c,d]);
 for(const required of [1,4,7])for(const childRequired of [0,1,4])for(const locked of [false,true]){
  const locks=locked?{15:{factor:{type:'turf',stars:1}}}:{},global={dirt:required,mile:4},children=[{dirt:childRequired},{}];
  const expected=combinations.filter(p=>!locked||p[0]==='turf').filter(p=>{
   const sum=(type,positions)=>positions.reduce((s,i)=>s+(p[i]===type?(locked&&i===0?1:3):0),0);
   return sum('dirt',[0,1,2,3])>=required&&sum('mile',[0,1,2,3])>=4&&sum('dirt',[0,1])>=childRequired;
  }).map(p=>p.join(',')).sort();
  const actual=[...foundationFactorAssignments(global,children,[],indices,locks,'turf')].map(p=>p.map(f=>f.type).join(',')).sort();
  assert.deepEqual(actual,expected,JSON.stringify({required,childRequired,locked}));
 }
});

test('expanded foundation validation observes cancellation without reporting impossible',()=>{
 const f=foundationFixtures()[0];let checks=0;
 const result=build(f,{shouldStop:()=>++checks>20});assert.equal(result.interrupted,true);assert.match(result.error,/중단/);assert.ok(checks<40);
 const result2=searchPlans({id:f.top[0].id},null,f.cards,f.cards.map(c=>c.id),{groups:[]},{_shouldStop:()=>true});assert.equal(result2.interrupted,true);
});

test('precise search recovers a fixed top-six tree missed by the fast foundation cutoff',()=>{
 const f=foundationFixtures()[0],data={groups:[{id:1,point:10,members:f.cards.map(c=>c.characterId)}]},owned=f.cards.map(c=>c.id);
 const treeDraft=Object.entries(f.locks).map(([index,n])=>({index:Number(index),...n,mode:'exact',instanceId:'fixed-'+index}));
 const options={race,treeDraft,exactSlots:Object.fromEntries(f.top.slice(1).map((c,i)=>[i+1,c.id])),budgetMs:10000};
 const quick=searchPlans({id:f.top[0].id},null,f.cards,owned,data,options);assert.equal(quick.alternatives.length,0);
 const events=[],precise=preciseSearch({id:f.top[0].id},null,f.cards,owned,data,{...options,onProgress:p=>events.push(p.phase)});
 assert.ok(precise.alternatives.length,precise.error);assert.ok(events.includes('improved'));assert.equal(precise.alternatives[0].score.base,70);assert.equal(precise.scope.globalOptimal,false);
});
