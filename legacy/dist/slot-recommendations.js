import {makeAffinity} from './campaign-engine.js';
import {inspectDraft} from './tree-workspace.js';
import {matchConstraints,normalizeConstraints} from './lineage-constraints.js';
const terms=[[0,1],[0,2],[1,2],[0,1,3],[0,1,4],[0,2,5],[0,2,6]];
export function partialAffinity(draft,cards,affinity,root=0){const indices=[root,root*2+1,root*2+2,root*4+3,root*4+4,root*4+5,root*4+6];const node=i=>cards.find(c=>String(c.id)===draft.find(n=>n.index===i)?.cardId),parts=terms.map(t=>t.map(i=>indices[i])).map(slots=>({slots,points:slots.every(i=>node(i))?affinity(slots.map(i=>node(i).characterId)):null}));return {base:parts.reduce((v,t)=>v+(t.points??0),0),complete:parts.every(t=>t.points!==null),knownTerms:parts.filter(t=>t.points!==null).length,terms:parts};}
export function recommendSlot(draft,index,{cards,owned,race,affinityData,base,requiredSkills=[],parentRequiredSkills=[],skillCatalog=[]}){
 const affinity=makeAffinity(affinityData),scoreRoot=0,current=partialAffinity(draft,cards,affinity,scoreRoot),slot=draft.find(n=>n.index===index);if(!slot)return [];
 return cards.map(card=>{const next=structuredClone(draft),target=next.find(n=>n.index===index);target.cardId=String(card.id);const plan=inspectDraft(next,cards,owned,race,base),score=partialAffinity(next,cards,affinity,scoreRoot),reasons=[...new Set(Object.entries(plan.warnings).flatMap(([i,w])=>w.map(v=>'#'+i+' '+v)))];
  const top=Array.from({length:7},(_,i)=>cards.find(c=>String(c.id)===next.find(n=>n.index===i)?.cardId));
  if(!matchConstraints(top,normalizeConstraints(next,cards),top.every(Boolean)))reasons.push('다른 개체의 위치/포함 조건 충돌');
  for(const id of requiredSkills){const s=skillCatalog.find(s=>s.id===id||s.originalId===id),positions=parentRequiredSkills.includes(id)?[1,2]:[1,2,3,4,5,6];if(s&&!positions.some(i=>s.cards.includes(String(top[i]?.id)))&&positions.every(i=>top[i]))reasons.push((parentRequiredSkills.includes(id)?'필수 부모 ':'필수 계승기 ')+s.name+' 누락');}
  if(slot.mode&&slot.mode!=='auto'&&slot.cardId!==String(card.id))reasons.push('이 칸의 기존 캐릭터 고정과 충돌 · 고정 해제 필요');
  const localRoot=index>6?Math.floor((index-1)/2):0,localScore=partialAffinity(next,cards,affinity,localRoot);
  const correctionImpossible=Object.values(plan.metrics[index]||{}).some(m=>m.target!==undefined&&m.needed===null)||Object.values(plan.preparation[index]||{}).some(m=>m.needed===null);
  return {cardId:String(card.id),correctionImpossible,localRoot,localScore,scoreRoot,score,delta:score.base-current.base,complete:score.complete,valid:reasons.length===0,reasons,knownOnly:!score.complete};
 }).sort((a,b)=>b.score.base-a.score.base||a.cardId.localeCompare(b.cardId));
}
