import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {specialRoute,specialRouteStatus,isScenarioOnly} from '../dist/special-skill-routes.js';
import {rankSkills,rankCards,families,compareSkills} from '../dist/recommendation-engine.js';
const bundle=JSON.parse(fs.readFileSync(new URL('../dist/data/skills.json',import.meta.url)));
test('blue highlights only verified scenario-only skills, never mixed or unknown routes',()=>{
 const find=id=>bundle.skills.find(s=>s.id===id);
 assert.equal(isScenarioOnly(find('200332')),false); // 코너 달인
 assert.equal(isScenarioOnly(find('200582')),false); // 빠져나갈 준비
 assert.equal(isScenarioOnly(find('210052')),true);
 assert.equal(isScenarioOnly(find('210141')),true);
 assert.equal(isScenarioOnly({...find('210052'),event:['any-card']}),false);
 assert.equal(isScenarioOnly({...find('210052'),hint:['unselected-card']}),false);
 assert.equal(isScenarioOnly({id:'unknown',hint:[],event:[],scenarioEvidence:[9]}),false);
});
test('explicit IDs distinguish Aoharu and URA; missing card routes never infer a scenario',()=>{
 assert.equal(specialRoute({id:'210052'}).scenario,'aoharu');
 assert.equal(specialRoute({id:'210141'}).scenario,'ura');
 assert.equal(specialRoute({id:'unknown',hint:[],event:[]}),null);
 assert.match(specialRouteStatus({id:'210091'}).status,/이전 세대/);
 assert.match(specialRouteStatus({id:'210091'},{direct:true}).status,/직접 경로 있음/);
 assert.match(specialRouteStatus({id:'x',scenarioEvidence:[6]}).status,/미확인/);
 assert.equal(bundle.skills.find(s=>s.id==='210141').passive,true);
});
test('mandatory wrong style cannot score or nominate a card, regardless of acquisition path',()=>{
 const s={id:'test',name:'test',rarity:1,factorEligible:true,conditions:['running_style==2'],versions:[],parents:[],hint:['card'],event:[]};
 const map=families([s]),ranked=rankSkills([s],{event:{ground:1,distance:2200},style:1,required:['test'],familyMap:map});
 assert.equal(ranked[0].score,0);assert.equal(ranked[0].must,true);assert.equal(ranked[0].fit.valid,false);
 assert.deepEqual(rankCards([{id:'card'}],[{id:'card',skills:['test']}],ranked),[]);
 assert.equal(compareSkills(ranked,{mainRoutes:new Map(),factorRoutes:new Map([['test',[{kind:'hint'}]]]),familyMap:map})[0].comparisonScore,0);
});
test('scenario paths stay visible without claiming selected deck coverage',()=>{
 const s=bundle.skills.find(s=>s.id==='210052'),map=families([s]);
 const ranked=rankSkills([s],{event:{ground:1,distance:2200},style:1,required:[s.id],familyMap:map});
 const result=compareSkills(ranked,{mainRoutes:new Map(),factorRoutes:new Map(),familyMap:map})[0];
 assert.equal(result.factorRoutes.length,0);assert.match(result.benefit,/이전 세대/);assert.equal(result.comparisonScore,0);
});
