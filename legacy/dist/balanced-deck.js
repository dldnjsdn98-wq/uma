import {relativePerformance} from './support-performance.js';
export const BALANCED_WEIGHTS={skill:40,hint:20,pt:25,training:15};
export function balancedDeck({owned,all,supports,ranked,performance=[],runnerCharacterId,bodySkills=[],level=50,weights=BALANCED_WEIGHTS}){
 const ownedIds=new Set(owned.map(c=>String(c.id))),supportMap=new Map(supports.map(c=>[String(c.id),c]));
 const perfMap=new Map(performance.map(c=>[c.id,c]));const valid=ranked.filter(s=>s.fit.valid&&s.score>0&&(s.factorEligible??true));
 const skillMap=new Map(valid.map(s=>[s.id,s])),body=new Set(bodySkills),required=valid.filter(s=>s.must&&!body.has(s.id));
 const w=Object.fromEntries(Object.keys(BALANCED_WEIGHTS).map(k=>[k,Math.max(0,Number(weights[k])||0)])),weightSum=Object.values(w).reduce((a,b)=>a+b,0)||1;
 const pool=all.filter(c=>supportMap.get(String(c.id))?.characterId!==runnerCharacterId).map(card=>{
  const data=supportMap.get(String(card.id));if(!data)return null;
  const hits=data.skills.map(id=>skillMap.get(id)).filter(Boolean);if(!hits.length)return null;
  const perf=perfMap.get(String(card.id)),relative=perf?relativePerformance(perf,performance,Math.min(level,perf.maxLevel)):null;
  return {card,characterId:data.characterId,hits,comparisonLevel:perf?Math.min(level,perf.maxLevel):null,performance:Object.fromEntries(['hint','pt','training'].map(k=>[k,relative?.[k].score??null]))};
 }).filter(Boolean);
 const skillValue=s=>Math.min(60,s.score); // Mandatory priority is lexicographic, not an inflated utility.
 const skillMax=Math.max(1,...pool.map(c=>c.hits.reduce((n,s)=>n+skillValue(s),0)));
 const providers=new Map(required.map(s=>[s.id,pool.filter(c=>c.hits.some(x=>x.id===s.id)).length]));
 function choose(seed){const chosen=[],covered=new Set(body),chars=new Set(runnerCharacterId==null?[]:[runnerCharacterId]);let rentals=0;
  const add=row=>{chosen.push(row);chars.add(row.characterId);row.hits.forEach(s=>covered.add(s.id));if(!ownedIds.has(String(row.card.id)))rentals++;};
  for(let i=0;i<6;i++){
   const options=pool.filter(c=>!chars.has(c.characterId)&&(!rentals||ownedIds.has(String(c.card.id)))).map(c=>{
    const fresh=c.hits.filter(s=>!covered.has(s.id)),must=fresh.filter(s=>s.must),scarcity=must.reduce((n,s)=>n+1/(providers.get(s.id)||1),0);
    const parts={skill:100*fresh.reduce((n,s)=>n+skillValue(s),0)/skillMax,...c.performance};
    const sameType=chosen.filter(x=>x.card.command!=null&&x.card.command===c.card.command).length;
    const performanceMultiplier=1/(1+0.35*sameType);
    const total=Object.entries(parts).reduce((n,[k,v])=>n+(v??0)*w[k]/weightSum*(k==='skill'?1:performanceMultiplier),0);
    return {...c,parts,total,performanceMultiplier,sameType,must:must.map(s=>s.id),scarcity,reason:must.length?'미확보 필수 스킬 우선 확보':fresh.length?'새 스킬 확보와 성능 균형':'추가 스킬 중복 · 훈련/Pt 보조 성능 보완'};
   }).sort((a,b)=>b.scarcity-a.scarcity||b.must.length-a.must.length||b.total-a.total||String(a.card.id).localeCompare(String(b.card.id)));
   const best=i===0&&seed?options.find(x=>String(x.card.id)===seed):options[0];if(!best)break;add(best);
  }
  return {chosen,covered,requiredCovered:required.filter(s=>covered.has(s.id)).length,total:chosen.reduce((n,c)=>n+c.total,0)};
 }
 // Multi-start greedy search reduces first-card bias while keeping calculations local.
 const starts=[null,...pool.filter(c=>c.hits.some(s=>s.must)).map(c=>String(c.card.id)).slice(0,24)];
 const best=starts.map(choose).sort((a,b)=>b.requiredCovered-a.requiredCovered||b.total-a.total)[0];
 const ownRows=best.chosen.filter(c=>ownedIds.has(String(c.card.id))),rental=best.chosen.find(c=>!ownedIds.has(String(c.card.id)))||ownRows.splice(5,1)[0];
 const rows=[...ownRows,...Array(Math.max(0,5-ownRows.length)).fill(null),rental||null];
 return {deck:rows.map(c=>c?String(c.card.id):''),rows,level,weights:w,missingRequired:required.filter(s=>!best.covered.has(s.id)).map(s=>s.id),requiredCovered:best.requiredCovered,total:best.total,notes:'가정 레벨 · 휴리스틱 다중 시작 탐욕 탐색; 전체 최적해/총 Pt/획득 확률 보장 아님. 동유형 추가 편성은 성능 가점에 1/(1+0.35×기편성 수) 보정. 누락 성능은 가점 보류, 조건부 고유·이벤트 미합산.'};
}
