export function normalizeRental(record,cards){
 if(!record)return null;const position=Number(record.position||2);if(![1,2,3,4,5,6].includes(position))throw Error('대여 고정 위치가 올바르지 않습니다.');
 const ids=record.cards||[record.parentId,...(record.grandparentIds||[])],factors=record.factors||[];
 if(!ids[0])throw Error('대여 인자 본체 의상을 선택하세요.');
 const indices=[position,position*2+1,position*2+2,(position*2+1)*2+1,(position*2+1)*2+2,(position*2+2)*2+1,(position*2+2)*2+2],locks={};
 for(let i=0;i<Math.min(ids.length,7);i++){if(!ids[i])continue;const c=cards.find(c=>String(c.id)===ids[i]),f=factors[i];if(!c)throw Error('대여 이력 의상 ID를 찾을 수 없습니다: '+ids[i]);if(!f||![1,2,3].includes(Number(f.stars))||!['turf','dirt','short','mile','middle','long','runner','leader','betweener','chaser'].includes(f.type))throw Error('대여 이력의 적인자 종류와 별 수를 확인하세요.');locks[indices[i]]={cardId:ids[i],factor:{type:f.type,stars:Number(f.stars)},skills:Array.isArray(record.skills?.[i])?record.skills[i]:[]};}
 for(const [key,n]of Object.entries(locks)){const i=Number(key),a=locks[i*2+1],b=locks[i*2+2],char=id=>cards.find(c=>String(c.id)===id)?.characterId;if(a&&char(n.cardId)===char(a.cardId)||b&&char(n.cardId)===char(b.cardId)||a&&b&&char(a.cardId)===char(b.cardId))throw Error('등록 대여 이력에서 같은 캐릭터의 부모 배치 충돌이 있습니다.');}
 const branch=position<=2?position:position<=4?1:2,selfBranch=position>2?branch:branch===1?2:1;
 const confirmed=Boolean(record.confirmed)&&ids.length===7&&ids.every(Boolean)&&Object.keys(locks).length===7;
 return {position,branch,selfBranch,locks,confirmed,stage:position<=2?'최종 주자 육성에서 부모 대여':'이전 부모 육성 단계에서 조부모 개체 대여',status:confirmed?'완성 이력 고정':'등록 계획 · 상세 미확인'};
}
