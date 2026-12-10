import {searchPlans,makeAffinity,affinityBreakdown,resolveRequired} from './campaign-engine.js';
import {normalizeConstraints,matchConstraints,designLocks} from './lineage-constraints.js';
import {normalizeRental} from './rental-record.js';
import {raceTypes,trainingTargets,starsNeeded,allocateFactors} from './lineage.js';
// Exhaustive top-six assignments; foundation pairs expand within the time budget.
// Completion certifies only this explicitly stated candidate/validator scope.
export function enumerateAssignments(main,pool,{fixed={},budgetMs=15000,now=()=>performance.now(),cancelled=()=>false,visit}){
 const start=now(),nodes=[main];let visited=0,expanded=0,stopped=null;
 function walk(slot){if(cancelled()){stopped='cancelled';return;}if(now()-start>=budgetMs){stopped='time-limit';return;}if(slot===7){visited++;visit(nodes.slice());return;}
  for(const c of pool){if(stopped)return;expanded++;if(fixed[slot]&&String(c.id)!==fixed[slot])continue;const parent=slot<3?0:slot<5?1:2,sibling=slot%2===0?slot-1:null;if(c.characterId===main.characterId||c.characterId===nodes[parent]?.characterId||sibling&&c.characterId===nodes[sibling]?.characterId)continue;nodes[slot]=c;walk(slot+1);}nodes.length=slot;
 }walk(1);return {completed:!stopped,stopped,visited,expanded,elapsedMs:now()-start};
}
// Anytime branch-and-bound. Bounds deliberately ignore some constraints, so they
// overestimate rather than accidentally discard a better feasible assignment.
export function preciseSearch(runner,guide,cards,owned,affinityData,options={}){
 const now=options.now||(()=>performance.now()),started=now(),budget=options.budgetMs??15000;
 const affinity=makeAffinity(affinityData),main=cards.find(c=>String(c.id)===String(runner.id));
 let alternatives=[],visited=0,expanded=0,validated=0,rejected=0,pruned=0,constraintPruned=0,stopped=null,firstResultMs=null,initialScore=null,lastProgress=started;
 const failures=new Map();const recordFailure=message=>{if(message)failures.set(message,(failures.get(message)||0)+1);};
 const diagnostics=()=>[...failures].map(([message,count])=>({message,count})).sort((a,b)=>b.count-a.count).slice(0,8);
 const description='부모·조부모 6칸의 상성 상한 탐색 + 윗세대 후보·적인자 배분 확장 검사. 31칸 전체 최적 보장은 아님';
 const scope=completed=>({completed,stopped,visited,expanded,validated,rejected,scorePruned:pruned,constraintPruned,firstResultMs,initialScore,elapsedMs:now()-started,optimalWithinScope:completed&&alternatives.length>0,globalOptimal:false,description});
 const result=completed=>({alternatives,diagnostics:diagnostics(),scope:scope(completed),error:alternatives.length?null:completed?'검사 범위에서 성립 후보 없음 · 전체 불가능 증명 아님':'아직 성립 후보 없음 · 탐색 미완료',searchMode:'precise'});
 const emit=phase=>{lastProgress=now();options.onProgress?.({...result(false),phase});};
 const halted=()=>{if(options.cancelled?.()){stopped='cancelled';return true;}if(now()-started>=budget){stopped='time-limit';return true;}return false;};
 if(!main)return {...result(false),error:'주자를 선택하세요.'};
 // Obtain a useful incumbent before refinement. Never replace it with a worse result.
 const seed=searchPlans(runner,guide,cards,owned,affinityData,{...options,_affinity:affinity});
 alternatives=seed.alternatives||[];if(!alternatives.length)recordFailure(seed.error);if(alternatives.length){firstResultMs=now()-started;initialScore=alternatives[0].score.base;}emit('initial');
 if(halted())return result(false);
 let constraints,rental;try{constraints=normalizeConstraints(options.treeDraft||[],cards);rental=normalizeRental(options.rentalRecord,cards);}catch(e){return {...result(false),error:e.message};}
 const resolved=resolveRequired(options,cards,guide,runner);if(resolved.error)return {...result(false),error:resolved.error};
 const groups=resolved.groups,fullMask=(1<<groups.length)-1,race=options.race||{surface:'turf',distance:2200,style:runner.style||'2'},output=options.output||raceTypes(race)[1],mixed=constraints.some(n=>n.factorLocked);
 const locks={...designLocks(constraints.filter(n=>['auto','exact'].includes(n.mode))),...rental?.locks};
 const eligible=c=>(mixed?raceTypes(race):[output]).some(t=>allocateFactors(starsNeeded(c,{...trainingTargets(c),[t]:7}),6,[],t));
 const pool=cards.filter(c=>c.characterId!==main.characterId&&affinity([c.characterId])!==null&&(eligible(c)||rental?.confirmed&&Object.entries(rental.locks).some(([i,n])=>Number(i)<=6&&n.cardId===String(c.id))));
 const masks=new Map(pool.map(c=>[c.id,groups.reduce((m,g,i)=>m|(g.cards.includes(String(c.id))?1<<i:0),0)]));
 const own=new Set(owned),domains={};
 for(let i=1;i<=6;i++)domains[i]=pool.filter(c=>(!locks[i]?.cardId||locks[i].cardId===String(c.id))&&(!options.exactSlots?.[i]||options.exactSlots[i]===String(c.id))&&(i>2||mixed||rental?.confirmed&&locks[i]?.cardId===String(c.id)||allocateFactors(starsNeeded(c,{...trainingTargets(c),[output]:7}),4,[{type:output,stars:3},{type:output,stars:3}],output)));
 // Fixed parent skills and distinct include/branch individuals are checked against
 // remaining slot domains before a full six-slot assignment is constructed.
 const parentMask=groups.reduce((m,g,i)=>m|(g.parentFixed?1<<i:0),0),count=m=>{let n=0;while(m){m&=m-1;n++;}return n;};
 const slotMask=(c,i)=>(masks.get(c.id)||0)&(i<=2?fullMask:~parentMask);
 const domainMasks=Object.fromEntries([1,2,3,4,5,6].map(i=>[i,domains[i].reduce((m,c)=>m|slotMask(c,i),0)]));
 const disjoint=groups.every((g,i)=>groups.slice(i+1).every(h=>!g.cards.some(id=>h.cards.includes(id))));
 const requirementPossible=nodes=>{
  let possible=0;for(const i of [1,2,3,4,5,6])possible|=nodes[i]?slotMask(nodes[i],i):domainMasks[i];if((possible&fullMask)!==fullMask)return false;
  if(!matchConstraints(nodes,constraints))return false;
  // There must be one owned parent with at least one owned grandparent on its branch.
  const possibleOwn=i=>nodes[i]?own.has(String(nodes[i].id)):domains[i].some(c=>own.has(String(c.id)));
  if(![1,2].some(i=>possibleOwn(i)&&[i*2+1,i*2+2].some(possibleOwn)&&rental?.position!==i))return false;
  return true;
 };
 // Cache each parent/grandparent contribution and its domain maximum. Reused for
 // every sibling/other-branch combination, never recomputed by the DFS.
 const gpCache=new Map(),pair=(a,b)=>affinity([a.characterId,b.characterId])||0;
 const gpList=(parent,slot)=>{const key=parent.id+':'+slot;if(!gpCache.has(key))gpCache.set(key,domains[slot].filter(c=>c.characterId!==parent.characterId).map(c=>({c,points:affinity([main.characterId,parent.characterId,c.characterId])||0})).sort((a,b)=>b.points-a.points||String(a.c.id).localeCompare(String(b.c.id))));return gpCache.get(key);};
 const parentPotential=(c,i)=>pair(main,c)+(gpList(c,i*2+1)[0]?.points||0)+(gpList(c,i*2+2)[0]?.points||0);
 for(const i of [1,2])domains[i].sort((a,b)=>parentPotential(b,i)-parentPotential(a,i)||String(a.id).localeCompare(String(b.id)));
 const nodes=[main],seen=new Set(alternatives.map(p=>p.slots.join(',')));
 // With both parents assigned this is an admissible upper bound: unresolved
 // grandparents independently take their best score, even if siblings conflict.
 const bound=()=>{if(!nodes[1]||!nodes[2])return Infinity;let n=pair(main,nodes[1])+pair(main,nodes[2])+pair(nodes[1],nodes[2]);for(const i of [3,4,5,6]){const p=nodes[i<5?1:2];n+=nodes[i]?(affinity([main.characterId,p.characterId,nodes[i].characterId])||0):(gpList(p,i)[0]?.points||0);}return n;};
 const visitedAssignments=new Map();
 const walk=(slot,mask)=>{
  if(halted())return;if(now()-lastProgress>=750)emit('refining');
  if(!requirementPossible(nodes)){constraintPruned++;return;}
  const remaining=[1,2,3,4,5,6].filter(i=>!nodes[i]),missing=fullMask&~mask;if(disjoint&&count(missing)>remaining.length){constraintPruned++;return;}
  if(alternatives.length&&bound()<=alternatives[0].score.base){pruned++;return;}
  if(slot===7){visited++;if(mask!==fullMask)return;
   const key=nodes.map(c=>String(c.id)).join(',');if(seen.has(key)||visitedAssignments.has(key))return;
   validated++;const exactSlots=Object.fromEntries(nodes.slice(1).map((c,i)=>[i+1,String(c.id)]));
   const out=searchPlans(runner,guide,cards,owned,affinityData,{...options,exactSlots,_affinity:affinity,_expandedFoundations:true,_shouldStop:halted});
   // A stopped foundation check is unknown, never a rejected/impossible plan.
   if(out.interrupted){halted();if(!out.alternatives.length)return;}else visitedAssignments.set(key,Boolean(out.alternatives.length));
   if(!out.alternatives.length){rejected++;recordFailure(out.error);return;}
   const previous=alternatives[0]?.score.base??-Infinity;for(const p of out.alternatives){const k=p.slots.join(',');if(!seen.has(k)){seen.add(k);alternatives.push(p);}}
   alternatives.sort((a,b)=>b.score.base-a.score.base||a.slots.join().localeCompare(b.slots.join()));alternatives=alternatives.slice(0,3);
   if(firstResultMs===null)firstResultMs=now()-started;
   if(alternatives[0].score.base>previous)emit('improved');return;
  }
  const candidates=slot<=2?domains[slot]:gpList(nodes[slot<5?1:2],slot).map(x=>x.c);
  for(const c of candidates){if(stopped)return;if(disjoint&&count(missing)===remaining.length&&!(slotMask(c,slot)&missing))continue;expanded++;const parent=slot<3?0:slot<5?1:2,sibling=slot%2===0?slot-1:null;if(c.characterId===nodes[parent]?.characterId||sibling&&c.characterId===nodes[sibling]?.characterId)continue;
   nodes[slot]=c;
   // A completed owned parent branch needs an owned source unless the whole
   // parent is rented; final stage can rent at most one parent.
   if(slot===2&&!own.has(String(nodes[1].id))&&!own.has(String(nodes[2].id))){constraintPruned++;nodes[slot]=undefined;continue;}
   walk(slot+1,mask|slotMask(c,slot));nodes[slot]=undefined;
  }
 };
 walk(1,0);return result(!stopped);
}
