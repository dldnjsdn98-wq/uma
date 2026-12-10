import {FACTORS} from './lineage.js';
export const slotBranch=i=>i===1||i===3||i===4?1:i===2||i===5||i===6?2:null;
export function normalizeConstraints(draft=[],cards=[]){
 if(!Array.isArray(draft)||draft.length>31)throw Error('가계도 입력은 최대 31칸입니다.');
 const ids=new Set(),indices=new Set();return draft.map(n=>{
  if(!Number.isInteger(n.index)||n.index<0||n.index>30||indices.has(n.index))throw Error('중복되거나 잘못된 가계도 위치입니다.');indices.add(n.index);
  const mode=n.mode||'auto',instanceId=n.instanceId||'slot-'+n.index;
  if(ids.has(instanceId)||!['auto','exact','branch','include'].includes(mode))throw Error('#'+n.index+' 개체 ID 또는 위치 제약이 잘못되었습니다.');ids.add(instanceId);
  if(n.cardId&&!cards.some(c=>String(c.id)===n.cardId))throw Error('#'+n.index+' 의상을 찾을 수 없습니다.');
  if(mode!=='auto'&&!n.cardId)throw Error('#'+n.index+' 고정할 캐릭터를 먼저 선택하세요.');
  if(['branch','include'].includes(mode)&&!slotBranch(n.index))throw Error('#'+n.index+' 교환/포함은 부모·조부모 6칸에서만 사용할 수 있습니다.');
  if(n.factorLocked&&(!FACTORS[n.factor?.type]||![1,2,3].includes(n.factor?.stars)))throw Error('#'+n.index+' 적인자 잠금값이 잘못되었습니다.');
  return {...n,mode,instanceId};
 });
}
export function constraintDomains(n){return n.mode==='include'?[1,2,3,4,5,6]:n.mode==='branch'?(slotBranch(n.index)===1?[1,3,4]:[2,5,6]):[n.index];}
// Matching preserves distinct planned individuals even when their outfit IDs coincide.
export function matchConstraints(nodes,constraints,complete=false){
 const items=constraints.filter(n=>n.index>0&&n.index<=6&&n.mode!=='auto').map(n=>({n,slots:constraintDomains(n).filter(i=>nodes[i]?String(nodes[i].id)===n.cardId:!complete)})).sort((a,b)=>a.slots.length-b.slots.length);
 const used=new Set(),matches={};function visit(k){if(k===items.length)return true;const {n,slots}=items[k];for(const i of slots){if(used.has(i))continue;used.add(i);matches[n.instanceId]=i;if(visit(k+1))return true;used.delete(i);delete matches[n.instanceId];}return false;}
 return visit(0)?matches:null;
}
export function designLocks(constraints,matches={}){
 const locks={};for(const n of constraints){if(!n.index)continue;const i=matches[n.instanceId]??n.index;if(n.mode==='auto'&&!n.factorLocked)continue;
  const next={...(n.mode==='auto'?{}:{cardId:n.cardId}),...(n.factorLocked?{factor:{...n.factor}}:{})};
  const prev=locks[i];if(prev&&(prev.cardId&&next.cardId&&prev.cardId!==next.cardId||prev.factor&&next.factor&&JSON.stringify(prev.factor)!==JSON.stringify(next.factor)))throw Error('#'+i+' 개체/적인자 잠금 충돌');
  locks[i]={...prev,...next};
 }return locks;
}
export function rentalConflict(locks,rental){for(const [i,n]of Object.entries(locks)){const r=rental?.locks?.[i];if(r&&(n.cardId&&n.cardId!==r.cardId||n.factor&&(n.factor.type!==r.factor.type||n.factor.stars!==r.factor.stars)))return '#'+i+' 잠금이 등록 대여 원본 이력과 충돌합니다. 원본과 입력은 유지됩니다.';}return null;}
