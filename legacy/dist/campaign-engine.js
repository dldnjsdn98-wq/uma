import {normalizeConstraints,matchConstraints,designLocks,rentalConflict} from './lineage-constraints.js';
import {normalizeRental} from './rental-record.js';
import {buildLineage,raceTypes,aptitude,trainingTargets,CLASSIC_TARGET,starsNeeded,allocateFactors,lineageNode} from './lineage.js';
import {requirements,requiredStars,validatePedigree} from './engine.js';
export const G1_RACES=[{id:'osaka',name:'오사카배'},{id:'takarazuka',name:'타카라즈카 기념'},{id:'tenno-aki',name:'텐노상(가을)'},{id:'japan-cup',name:'재팬컵'},{id:'arima',name:'아리마 기념'}];
export const G1_PAIRS=[[1,2],[1,3],[1,4],[2,5],[2,6]];
export function makeAffinity(data){const byChar=new Map(),points=new Map();for(const g of data.groups){points.set(g.id,g.point);for(const id of g.members){if(!byChar.has(id))byChar.set(id,new Set());byChar.get(id).add(g.id)}}const cache=new Map();return ids=>{if(ids.some(x=>!byChar.has(x)))return null;if(new Set(ids).size!==ids.length)return 0;const key=[...ids].sort().join(',');if(cache.has(key))return cache.get(key);const first=byChar.get(ids[0]);const value=[...first].reduce((n,id)=>n+(ids.every(c=>byChar.get(c).has(id))?points.get(id):0),0);cache.set(key,value);return value;};}
export function affinityBreakdown(nodes,affinity,actual={},planned={}){
 const terms=[[0,1],[0,2],[1,2],[0,1,3],[0,1,4],[0,2,5],[0,2,6]].map(slots=>({slots,points:affinity(slots.map(i=>nodes[i].characterId))}));
 if(terms.some(x=>x.points===null))return {complete:false,terms};
 const allowed=new Set(G1_RACES.map(r=>r.id));const bonus=wins=>G1_PAIRS.map(([a,b])=>{const common=[...new Set(wins[a]||[])].filter(x=>allowed.has(x)&&(wins[b]||[]).includes(x));return {slots:[a,b],races:common,points:common.length*3}});
 const actualTerms=bonus(actual),plannedTerms=bonus(Object.fromEntries([1,2,3,4,5,6].map(i=>[i,[...new Set([...(actual[i]||[]),...(planned[i]||[])])]]))),base=terms.reduce((n,x)=>n+x.points,0),actualBonus=actualTerms.reduce((n,x)=>n+x.points,0),plannedBonus=plannedTerms.reduce((n,x)=>n+x.points,0);
 return {complete:true,terms,base,actualTerms,plannedTerms,actualBonus,plannedBonus,total:base+actualBonus,projected:base+plannedBonus};
}
export function allocateRed(need,count=6,fixed=[]){
 if(need.dirt===null||need.mile===null)return null;
 const result=fixed.map(x=>({...x}));if(result.length>count)return null;
 for(const type of ['dirt','mile']){let left=Math.max(0,need[type]-fixed.filter(f=>f.type===type).reduce((n,f)=>n+f.stars,0));while(left>0){if(result.length>=count)return null;const stars=Math.min(3,left);result.push({type,stars});left-=stars;}}
 while(result.length<count)result.push({type:'other',stars:1});return result;
}
export function generationFeasibility(nodes,red,target={dirt:4,mile:6}){
 return nodes.map((card,i)=>{const need=targetNeeds(card,target),fixed=i===0?red:i===1?[red[2],red[3]]:i===2?[red[4],red[5]]:[];const allocation=allocateRed(need,6,fixed);
 return {slot:i,need,allocation,status:!allocation?'impossible':i===0?'planned':'foundation-required',unknownSlots:i===0?0:i<3?4:6};});
}
export const targetNeeds=(card,target={dirt:4,mile:6})=>({dirt:requiredStars(card.aptitudeDirt,target.dirt),mile:requiredStars(card.aptitudeMile,target.mile)});
export function resolveRequired(options,cards,guide,runner){
 const fail=error=>({error,groups:[]});const skillIds=[...new Set(options.requiredSkills||[])];
 const legacy=[...new Set(options.mandatory??(runner.pace==='escape'?guide?.groups?.escape?.parentSkills?.map(n=>guide.inherited.find(s=>s.name===n)?.cards[0]).filter(Boolean):[])??[])];
 if(skillIds.length>6||legacy.length>6)return fail('필수 계승기는 최대 6개입니다.');
 const groups=[];for(const id of skillIds){const s=options.skillCatalog?.find(s=>s.id===id||s.originalId===id);if(!s?.inherited||!s.cards?.length)return fail('계승 버전 또는 의상 매핑을 확인할 수 없는 스킬: '+id);const available=s.cards.filter(id=>cards.some(c=>String(c.id)===id));if(!available.length)return fail('현재 출시 목록에 해당 계승기 의상이 없습니다: '+s.name);groups.push({id:s.id,name:s.name,cards:available,originalId:s.originalId});}
 for(const id of legacy){if(!cards.some(c=>String(c.id)===id))return fail('필수 계승기 의상을 찾을 수 없습니다: '+id);if(!groups.some(g=>g.cards.includes(id)))groups.push({id:'card:'+id,name:'의상 '+id+'의 계승 고유기',cards:[id]});}
 if(groups.length>6)return fail('필수 계승기는 최대 6개입니다.');
 const pins=[...new Set(options.parentRequiredSkills||[])];if(pins.length>2)return fail('부모 고정은 최대 2개입니다.');
 for(const id of pins){const g=groups.find(g=>g.id===id||g.originalId===id);if(!g)return fail('부모 고정 계승기가 필수 계승기 목록에 없습니다: '+id);g.parentFixed=true;}
 return {groups};
}
export function searchPlans(runner,guide,cards,owned,affinityData,options={}){
 const interrupted=()=>({alternatives:[],error:'탐색 예산 또는 중단 요청으로 검사를 마치지 못했습니다.',interrupted:true});
 if(options._shouldStop?.())return interrupted();
 if(!options.searchBranch&&!options.rentalRecord){
  const runs=[1,2].map(searchBranch=>searchPlans(runner,guide,cards,owned,affinityData,{...options,searchBranch}));
  const seen=new Set(),alternatives=runs.flatMap(r=>r.alternatives).sort((a,b)=>b.score.base-a.score.base).filter(p=>{const key=p.slots.join();if(seen.has(key))return false;seen.add(key);return true;}).slice(0,3);
  return {...runs[0],alternatives,interrupted:runs.some(r=>r.interrupted),error:alternatives.length?null:[...new Set(runs.map(r=>r.error).filter(Boolean))].join(' / ')};
 }
 const pair=options.selfPairIds||[];
 if(!options.selfPairOrder&&pair.some(Boolean)){
  if(pair.length!==2||pair.some(id=>!id)||new Set(pair).size!==2||pair.some(id=>!owned.includes(id)))return {alternatives:[],error:'자가 계통에 사용할 서로 다른 보유 의상 2명을 선택하세요.'};
  const orders=options.selfPairSwap===false?[pair]:[pair,[pair[1],pair[0]]],runs=orders.map(order=>({order,out:searchPlans(runner,guide,cards,owned,affinityData,{...options,selfPairOrder:order})}));
  const comparisons=runs.map(({order,out},i)=>({label:i?'역할 교환':'선택한 순서',parent:order[0],grandparent:order[1],score:out.alternatives[0]?.score.base??null,error:out.error}));
  const alternatives=runs.flatMap(({order,out})=>out.alternatives.map(p=>({...p,selfPairOrder:order}))).sort((a,b)=>b.score.base-a.score.base||a.slots.join().localeCompare(b.slots.join())).slice(0,3);
  return {...runs[0].out,alternatives,interrupted:runs.some(r=>r.out.interrupted),error:alternatives.length?null:comparisons.map(c=>c.label+': '+c.error).join(' / '),selfPairComparison:comparisons};
 }
 const get=id=>cards.find(c=>String(c.id)===String(id)),main=get(runner.id),target=CLASSIC_TARGET;
 const fail=error=>({error,alternatives:[]});if(!main)return fail('최종 주자가 출시 목록에 없습니다.');
 const race=options.race||{surface:'turf',distance:2200,style:runner.style||'2'},output=options.output||raceTypes(race)[1];if(!raceTypes(race).includes(output))return fail('대회와 다른 적인자는 부모·조부모에 배치할 수 없습니다.');
 const resolved=resolveRequired(options,cards,guide,runner);if(resolved.error)return fail(resolved.error);const groups=resolved.groups,fullMask=(1<<groups.length)-1;
 let rental;try{rental=normalizeRental(options.rentalRecord,cards)}catch(e){return fail(e.message)}
 let constraints;try{constraints=normalizeConstraints(options.treeDraft||[],cards);}catch(e){return fail(e.message);}
 const fixedDesign=designLocks(constraints.filter(n=>['auto','exact'].includes(n.mode))),conflict=rentalConflict(fixedDesign,rental);if(conflict)return fail(conflict);
 for(const [i,n]of Object.entries({...fixedDesign,...rental?.locks})){if(Number(i)>=7&&n.cardId&&get(n.cardId)?.aptitudeTurf<7)return fail('#'+i+' 기반마는 기본 잔디 A 이상이어야 합니다. 위치 고정은 유지됩니다.');}
 const mixedFactors=constraints.some(n=>n.factorLocked);
 const affinity=options._affinity||makeAffinity(affinityData),outputFactors=[{type:output,stars:3},{type:output,stars:3}];
 const eligible=c=>(mixedFactors?raceTypes(race):[output]).some(t=>allocateFactors(starsNeeded(c,{...trainingTargets(c),[t]:7}),6,[],t))&&affinity([c.characterId])!==null;
 const pool=cards.filter(c=>c.characterId!==main.characterId&&(eligible(c)||rental?.confirmed&&Object.entries(rental.locks).some(([i,n])=>Number(i)<=6&&n.cardId===String(c.id)))).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 for(const g of groups)if(!pool.some(c=>g.cards.includes(String(c.id))))return fail('필수 계승기의 동일 캐릭터 충돌 또는 클래식 루트 시작 적성/적인자 슬롯 부족: '+g.name);
 const selfSlots=(rental?.selfBranch||options.searchBranch)===2?[2,5,6]:[1,3,4],fixed=Object.fromEntries(Object.entries(rental?.locks||{}).filter(([i])=>Number(i)<=6).map(([i,n])=>[i,n.cardId]));
 for(const [i,n]of Object.entries(fixedDesign))if(Number(i)<=6&&n.cardId)fixed[i]=n.cardId;
 for(const [i,id]of Object.entries(options.exactSlots||{})){if(fixed[i]&&fixed[i]!==id)return fail('정밀 탐색 위치와 고정 조건 충돌');fixed[i]=id;}
 const stageOwned=rental&&rental.position>2?[rental.branch,(rental.position%2?Number(rental.position)+1:Number(rental.position)-1)]:[];
 if(options.selfPairOrder){const gpSlot=rental?.position===selfSlots[1]?selfSlots[2]:selfSlots[1];
  for(const [i,id]of [[selfSlots[0],options.selfPairOrder[0]],[gpSlot,options.selfPairOrder[1]]]){if(fixed[i]&&fixed[i]!==id)return fail('자가 보유마 배치가 등록 대여 위치 고정과 충돌합니다.');fixed[i]=id;}
 }
 const parentGroups=groups.filter(g=>g.parentFixed),parentAllowed=(c,i)=>(i!==selfSlots[0]||owned.includes(String(c.id)))&&(!fixed[i]||String(c.id)===fixed[i])&&(mixedFactors||rental?.confirmed&&fixed[i]===String(c.id)||allocateFactors(starsNeeded(c,{...trainingTargets(c),[output]:7}),4,outputFactors,output));
 if(parentGroups.length&&!pool.some(a=>parentAllowed(a,1)&&pool.some(b=>parentAllowed(b,2)&&a.characterId!==b.characterId&&parentGroups.every(g=>[a,b].some(c=>g.cards.includes(String(c.id)))))))return fail('부모 고정 충돌: 동일 캐릭터 의상 2개, 주자와 같은 캐릭터, 등록 대여 위치 또는 보유·대여/시작 적성 조건을 확인하세요. 고정은 유지됩니다.');
 const cardMask=c=>groups.reduce((m,g,i)=>m|(g.cards.includes(String(c.id))?1<<i:0),0),bits=m=>m.toString(2).replaceAll('0','').length;
 const terms=[[0,1],[0,2],[1,2],[0,1,3],[0,1,4],[0,2,5],[0,2,6]],order=[1,2,3,4,5,6];
 let beams=[{nodes:[main],mask:0,score:0,key:''}],combinations=0;
 for(let step=0;step<order.length;step++){
 if(options._shouldStop?.())return interrupted();
 const slot=order[step],candidates=pool.filter(c=>(slot!==selfSlots[0]&&!stageOwned.includes(slot)||owned.includes(String(c.id)))&&(!fixed[slot]||String(c.id)===fixed[slot])&&(eligible(c)||rental?.confirmed&&fixed[slot]===String(c.id))&&(![1,2].includes(slot)||mixedFactors||rental?.confirmed&&fixed[slot]===String(c.id)||allocateFactors(starsNeeded(c,{...trainingTargets(c),[output]:7}),4,outputFactors,output)));
 const buckets=new Map();
 for(const beam of beams)for(const c of candidates){combinations++;if(combinations%256===0&&options._shouldStop?.())return interrupted();const parent=slot<3?0:slot<5?1:2,sibling=slot===2?1:slot===4?3:slot===6?5:null;if(c.characterId===beam.nodes[parent]?.characterId||sibling&&c.characterId===beam.nodes[sibling]?.characterId)continue;
 const mask=beam.mask|cardMask(c);if(bits(fullMask^mask)>5-step)continue;
 const nodes=beam.nodes.slice();nodes[slot]=c;if(!matchConstraints(nodes,constraints))continue; if([4,6].includes(slot)){const parentIndex=slot===4?1:2;if((parentIndex===selfSlots[0]||stageOwned.includes(parentIndex))&&owned.includes(String(nodes[parentIndex].id))&&rental?.position!==parentIndex&&![slot-1,slot].some(i=>owned.includes(String(nodes[i].id))&&rental?.position!==i))continue;}if(slot<=2&&parentGroups.filter(g=>![nodes[1],nodes[2]].some(n=>n&&g.cards.includes(String(n.id)))).length>2-slot)continue;if(selfSlots.slice(1).every(i=>nodes[i])&&!selfSlots.slice(1).some(i=>owned.includes(String(nodes[i].id))))continue;let score=0;for(const t of terms)if(t.every(i=>nodes[i]))score+=affinity(t.map(i=>nodes[i].characterId))||0;
 const item={nodes,mask,score,key:order.slice(0,step+1).map(i=>nodes[i].id).join(',')};if(!buckets.has(mask))buckets.set(mask,[]);const bucket=buckets.get(mask);bucket.push(item);
 if(bucket.length>80){bucket.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));bucket.length=40;}
 }
 beams=[...buckets.values()].flatMap(b=>b.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key)).slice(0,40));if(!beams.length)return fail('부모 고정·등록 대여 위치·필수 계승기 포함·자가 부모와 조부모 최소 1명 보유·동일 캐릭터·클래식 루트 적인자 용량 조건을 동시에 충족하는 후보가 없습니다.');
 }
 beams.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));const alternatives=[];let lastFailure='',wasInterrupted=false;
 for(const beam of beams.slice(0,300)){
 if(options._shouldStop?.()){wasInterrupted=true;break;}
 const nodes=beam.nodes,slots=nodes.map(c=>String(c.id));if(validatePedigree(slots,cards,[]).length||beam.mask!==fullMask)continue;
 const matches=matchConstraints(nodes,constraints,true);if(!matches)continue;
 let locks;try{locks=designLocks(constraints,matches);}catch(e){lastFailure=e.message;continue;}const lockConflict=rentalConflict(locks,rental);if(lockConflict){lastFailure=lockConflict;continue;}
 const lineage=buildLineage(nodes,cards,owned,target,race,output,affinity,rental,locks,options.searchBranch||1,{pairLimit:options._expandedFoundations?Infinity:40,expandFactors:Boolean(options._expandedFoundations),shouldStop:options._shouldStop});if(lineage.interrupted){wasInterrupted=true;break;}if(lineage.error){lastFailure=lineage.error;continue;}
 lineage.constraintPlacements=matches;lineage.treeConstraints=constraints;for(const n of lineage.nodes){const original=constraints.find(c=>matches[c.instanceId]===n.index||!matches[c.instanceId]&&c.index===n.index);n.instanceId=original?.instanceId||'generated-'+n.index;}
 const skillPlacements=groups.map(g=>{const slot=slots.findIndex((id,i)=>i>0&&(!g.parentFixed||i<=2)&&g.cards.includes(id));return {...g,slot,delivery:slot<3?'직계 부모: 육성 시작 계승 힌트 대상 (녹인자 보유 필요)':'조부모: 육성 중 확률 계승 대상 · 습득 보장 아님'}});
 const rentalRequests=lineage.rentalStages.map(r=>({...r,parent:lineageNode(lineage.nodes,r.position).cardId,grandparents:[r.position*2+1,r.position*2+2].map(i=>lineageNode(lineage.nodes,i)).filter(Boolean).map(n=>n.cardId),factors:[r.position,r.position*2+1,r.position*2+2].map(i=>lineageNode(lineage.nodes,i)).filter(Boolean).map(n=>n.factor)}));
 alternatives.push({slots,needs:nodes.map(c=>starsNeeded(c,trainingTargets(c))),red:lineage.red,mandatory:[],requiredSkills:groups.map(g=>g.id),parentRequiredSkills:parentGroups.map(g=>g.id),skillPlacements,rental:lineage.rentalStages.map(r=>lineageNode(lineage.nodes,r.position).cardId),rentalRequests,rentalRequest:rentalRequests.find(r=>r.position===rental?.position)||rentalRequests[0]||null,score:affinityBreakdown(nodes,affinity),lineage,feasibility:lineage.checks.slice(0,7).map(c=>({...c,allocation:c.sources.map(i=>lineageNode(lineage.nodes,i).factor),status:'planned',unknownSlots:0})),target,ownershipWarning:owned.includes(String(runner.id))?null:'최종 주자 의상이 미보유입니다. 설계는 제공하지만 실제 육성 전에 확보해야 합니다.'});if(alternatives.length===3)break;
 }
 return {alternatives,interrupted:wasInterrupted,error:alternatives.length?null:(wasInterrupted?interrupted().error:lastFailure||'현재 제한 탐색에서 세대별 적성 보정이 가능한 후보를 찾지 못했습니다.'),scope:{ownedPool:pool.filter(c=>owned.includes(String(c.id))).length,parentPool:pool.length,combinations,beamPerCoverage:40,lineageLimit:300},evidence:guide?'공략 프리셋 포함':'공략 없이 로컬 기본 상성·계승기 포함·계통 보유·적성으로 계산',rentalStatus:'자가 부모와 조부모 최소 1명은 보유 고정, 반대 계통은 미확보 대여 목표 허용'};
}
export function draftPlan(runner,guide,cards,owned,affinityData,options={}){const result=searchPlans(runner,guide,cards,owned,affinityData,options);return result.alternatives[0]?{...result.alternatives[0],alternatives:result.alternatives,scope:result.scope}:result;}
