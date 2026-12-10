import fs from 'node:fs';
import {preciseSearch,enumerateAssignments} from '../dist/precise-search.js';
import {searchPlans,makeAffinity,affinityBreakdown} from '../dist/campaign-engine.js';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const catalog=read('dist/data/catalog.json'),ko=read('dist/data/ko.json');
const cards=catalog.cards.filter(c=>ko.cards[c.id]?.release<='2026-10-27');
const owned=read('data/private/owned-from-screenshots.json').cards,affinity=read('dist/data/affinity.json'),skills=read('dist/data/inherited-skills.json').skills;
const names=['Joy to the World','훌륭한 진수성찬!','애드・아스트라','당신에게 바치는 프리 푸어링'];
const required=names.map(name=>{const s=skills.find(s=>s.name===name);if(!s)throw Error('Unknown skill '+name);return s.id;});
const scenarios=[{name:'크로노 · 필수 계승기 4개',id:'113301',style:'2',requiredSkills:required},{name:'트윈 터보 · 필수 계승기 2개',id:'106601',style:'1',mandatory:['102001','106802']},{name:'크로노 · 계승기 제한 없음',id:'113301',style:'2',requiredSkills:[]}];
const budgetMs=Number(process.argv[2]||15000),only=process.argv[3];
// Frozen old algorithm for like-for-like timing; not used by the application.
function legacySearch(runner,guide,cards,owned,data,options){
 const affinity=makeAffinity(data),main=cards.find(c=>String(c.id)===runner.id),pool=cards.filter(c=>c.characterId!==main.characterId&&affinity([c.characterId])!==null);let alternatives=[],validated=0;
 const scope=enumerateAssignments(main,pool,{budgetMs:options.budgetMs,visit:nodes=>{const score=affinityBreakdown(nodes,affinity);if(!score.complete||alternatives.length&&score.base<alternatives[0].score.base)return;validated++;const exactSlots=Object.fromEntries(nodes.slice(1).map((c,i)=>[i+1,String(c.id)]));const out=searchPlans(runner,guide,cards,owned,data,{...options,exactSlots});alternatives.push(...out.alternatives);const seen=new Set();alternatives=alternatives.sort((a,b)=>b.score.base-a.score.base).filter(a=>{const k=a.slots.join();if(seen.has(k))return false;seen.add(k);return true;}).slice(0,3);}});return {alternatives,scope:{...scope,validated}};
}
const legacy=process.argv[4]==='legacy',search=legacy?legacySearch:preciseSearch,rows=[];
for(const scenario of scenarios.filter((s,i)=>only===undefined||Number(only)===i)){
 const start=performance.now(),events=[];
 const out=search({id:scenario.id,style:scenario.style},null,cards,owned,affinity,{race:{surface:'turf',distance:2200,style:scenario.style},output:'middle',requiredSkills:scenario.requiredSkills,mandatory:scenario.mandatory,skillCatalog:skills,budgetMs,onProgress:p=>{if(p.phase!=='refining'){const event={phase:p.phase,ms:performance.now()-start,score:p.alternatives[0]?.score.base??null};events.push(event);console.log(scenario.name,JSON.stringify(event));}}});
 const row={algorithm:legacy?'old':'new',name:scenario.name,cardCount:cards.length,ownedCount:owned.length,budgetMs,wallMs:performance.now()-start,score:out.alternatives[0]?.score.base??null,scope:out.scope,events};rows.push(row);console.log(JSON.stringify(row));
}
fs.writeFileSync('data/private/precise-benchmark-'+(legacy?'old-':'')+budgetMs+(only===undefined?'':'-'+only)+'.json',JSON.stringify({measuredAt:new Date().toISOString(),runtime:process.version,rows},null,2));
