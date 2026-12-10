import {normalizeRental} from './rental-record.js';

// Candidate selection adds one exact lock; it never relaxes another individual,
// factor lock, or registered rental history. The original draft stays untouched.
export function prepareCandidateRedesign(draft,index,cardId,{cards,base,settings={}}){
 const treeDraft=structuredClone(draft),target=treeDraft.find(n=>n.index===index);
 if(!target||!cards.some(c=>String(c.id)===cardId))throw Error('선택한 칸 또는 캐릭터를 찾을 수 없습니다.');
 if(target.mode&&target.mode!=='auto'&&target.cardId!==cardId)throw Error('이 칸의 기존 캐릭터 고정과 충돌합니다. 먼저 고정을 해제하세요.');
 let rentalRecord=structuredClone(settings.rentalRecord||null);
 if(!rentalRecord&&Object.keys(base?.rentalLocks||{}).length){
  const position=Math.min(...Object.keys(base.rentalLocks).map(Number)),a=position*2+1,b=a+1,indices=[position,a,b,a*2+1,a*2+2,b*2+1,b*2+2];
  rentalRecord={position,cards:indices.map(i=>base.rentalLocks[i]?.cardId||''),factors:indices.map(i=>base.rentalLocks[i]?.factor||{type:'middle',stars:3}),skills:indices.map(i=>base.rentalLocks[i]?.skills||[]),confirmed:indices.every(i=>base.registeredIndices?.includes(i))};
 }
 const rental=normalizeRental(rentalRecord,cards),locks={...base?.rentalLocks,...rental?.locks};
 for(const [key,lock]of Object.entries(locks)){
  const i=Number(key),n=treeDraft.find(n=>n.index===i);if(!n)throw Error('대여 이력 위치 #'+i+'가 없습니다.');
  const old=base?.rentalLocks?.[i];if(old&&(old.cardId!==lock.cardId||JSON.stringify(old.factor)!==JSON.stringify(lock.factor)))throw Error('등록 대여 원본과 현재 입력이 충돌합니다.');
  if(i===index&&cardId!==lock.cardId)throw Error('등록 대여 원본 위치는 다른 캐릭터로 바꿀 수 없습니다.');
  if((n.mode||'auto')!=='auto'&&n.cardId!==lock.cardId||n.factorLocked&&JSON.stringify(n.factor)!==JSON.stringify(lock.factor))throw Error('#'+i+' 기존 잠금과 대여 원본이 충돌합니다.');
  Object.assign(n,{cardId:lock.cardId,factor:structuredClone(lock.factor),mode:'exact',factorLocked:true});
 }
 target.cardId=cardId;target.mode=index?'exact':'auto';
 return {treeDraft,rentalRecord,runnerId:treeDraft.find(n=>n.index===0)?.cardId};
}
