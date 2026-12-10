import {FACTORS,aptitude,actualStart,sixSources,lineageNode,raceTypes,trainingTargets,farmingTargets,validateTrainingOwnership} from './lineage.js';
import {requiredStars} from './engine.js';
export const GENE_REFERENCE={url:'https://design.u-ma.org/guide/factors',label:'참고 사이트 기준 · 한섭 미검증'};
// Display only: never imported by the search/scoring engine.
export function geneReference(stars){return stars>=12?{percent:100,label:'확정 (참고값)'}:stars>=6?{percent:40,label:'40% (참고값)'}:{percent:null,label:'기준 미달 · 확률 미제공'};}
export function evaluateEditedLineage(plan,cards,owned){
 const next=structuredClone(plan),allowed=raceTypes(plan.race),warnings=[],metrics={};
 const originalRegistered=plan.originalRegisteredIndices||plan.registeredIndices||[];
 next.originalRegisteredIndices=[...originalRegistered];
 next.recordEdits=Object.entries(plan.rentalLocks||{}).filter(([i,lock])=>{const n=lineageNode(plan.nodes,Number(i));return n&&(n.cardId!==lock.cardId||n.factor.type!==lock.factor.type||n.factor.stars!==lock.factor.stars);}).map(([i])=>Number(i));
 next.registeredIndices=originalRegistered.filter(i=>![i,...sixSources(i,plan.nodes)].some(j=>next.recordEdits.includes(j)));
 next.checks=plan.nodes.map(n=>{const card=cards.find(c=>String(c.id)===n.cardId);if(!card)throw Error('의상 정보를 찾을 수 없습니다.');
  const sources=sixSources(n.index,plan.nodes),factors=sources.map(i=>lineageNode(plan.nodes,i).factor),start=actualStart(card,factors),registered=next.registeredIndices.includes(n.index);
  const targets=registered?{}:n.index===0?Object.fromEntries(allowed.map(t=>[t,7])):n.depth>=3?{[n.factor.type]:7}:farmingTargets(trainingTargets(card),n.factor.type);
  const nativeTurf=n.depth<3||card.aptitudeTurf>=7,course=n.index===0||n.index>6||allowed.includes(n.factor.type),passed=nativeTurf&&course&&Object.entries(targets).every(([t,v])=>start[t]>=v);
  metrics[n.index]=Object.fromEntries(Object.keys(FACTORS).map(type=>{const contributors=sources.filter(i=>lineageNode(plan.nodes,i).factor.type===type),applied=contributors.reduce((sum,i)=>sum+lineageNode(plan.nodes,i).factor.stars,0),target=targets[type]??null,needed=target===null?null:requiredStars(aptitude(card,type),target);
   return [type,{native:aptitude(card,type),start:start[type],target,needed,applied,shortage:target===null?null:needed===null?null:Math.max(0,needed-applied),unreachable:target!==null&&needed===null,contributors,gene:geneReference(applied)}];}));
  if(!nativeTurf)warnings.push('#'+n.index+' 기반마 기본 잔디 A 미달');if(!course)warnings.push('#'+n.index+' 부모·조부모 적인자가 대회 종류와 다릅니다.');
  for(const [type,m]of Object.entries(metrics[n.index]))if(m.target!==null&&(m.unreachable||m.shortage>0))warnings.push('#'+n.index+' '+FACTORS[type]+': '+(m.unreachable?'시작 최대 4단계 보정으로 목표에 도달 불가':m.shortage+'★ 부족'));
  return {index:n.index,sources,start,targets,passed,boundary:n.depth>=3,phase:registered?'registered':n.depth>=3?'seed':n.index?'classic':'final',method:registered?'등록 실물 이력 · 과거 육성 시작 미검증':'직접 입력한 다음 2세대 인자만 합산'};
 });
 next.red=Array.from({length:6},(_,i)=>({...lineageNode(next.nodes,i+1).factor}));
 next.ownership=validateTrainingOwnership(next.nodes,owned,next.rentalStages||[]);if(!next.ownership.passed)warnings.push(next.ownership.error);
 if(next.recordEdits.length)warnings.push('등록 대여 실물과 다른 계획: '+next.recordEdits.map(i=>'#'+i).join(', ')+' · 원본 이력은 유지됩니다. 새 대여 이력 확인이 필요합니다.');
 next.editWarnings=warnings;next.metrics=metrics;next.feasible=next.checks.every(c=>c.passed)&&next.ownership.passed;return next;
}
export function editLineageFactor(plan,index,factor,cards,owned){
 if(!Number.isInteger(index)||index<1||!FACTORS[factor.type]||![1,2,3].includes(factor.stars))throw Error('적인자 종류와 별 수가 올바르지 않습니다.');
 const next=structuredClone(plan),node=lineageNode(next.nodes,index);if(!node)throw Error('가계도 위치를 찾을 수 없습니다.');node.factor={...factor};next.manualEdited=true;return evaluateEditedLineage(next,cards,owned);
}
