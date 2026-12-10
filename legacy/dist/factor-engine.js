import {compatibility,contextFor} from './recommendation-engine.js';
export const colorCategories=['청인자','적인자','녹인자'];
export const categories=[...colorCategories,'경기장','스킬','시나리오','각성','유전자','히든','기타','미분류'];
export const normalizeName=s=>String(s??'').normalize('NFKC').replace(/[\s·・]/g,'').replace(/◯/g,'○').toLowerCase();
export const validStars=n=>Number.isInteger(n)&&n>=1&&n<=3;
export function makeCatalog(skills,extra){
 const map=new Map();
 for(const s of skills){if(!s.localized||(!s.factorEligible&&!s.inherited)||s.name.endsWith('×'))continue;const key=normalizeName(s.name);if(!map.has(key))map.set(key,{name:s.name,category:s.inherited?'녹인자':'스킬',skill:s,evidence:s.inherited?'로컬 고유 계승 스킬명 대조 · 일반 백인자 아님':'로컬 스킬 도감 · GameTora 조건 데이터',verified:true});}
 for(const f of extra){const key=normalizeName(f.name);map.set(key,{...map.get(key),...f});}
 for(const [category,names] of [['청인자',['스피드','스태미나','파워','근성','지능']],['적인자',['잔디','더트','단거리','마일','중거리','장거리','도주','선행','선입','추입']]])for(const name of names){const key=normalizeName(name);map.set(key,{...map.get(key),name,category,verified:true,unconditional:true,evidence:category==='청인자'?'기초 능력치 인자':'마장·거리·각질 적성 인자'});}
 // A suffix-free name is accepted only when its family has one ○ form.
 const bases=new Map();for(const f of map.values()){const k=normalizeName(f.name).replace(/[○◎]$/,'');if(!bases.has(k))bases.set(k,[]);bases.get(k).push(f);}
 for(const [key,values] of bases)if(!map.has(key)){const circles=values.filter(f=>f.name.endsWith('○'));if(circles.length===1)map.set(key,circles[0]);}
 return map;
}
export function identify(name,catalog){return catalog.get(normalizeName(name));}
export function suggestRecognizedName(row,catalog){
 const exact=identify(row.name,catalog);const candidate=exact||identify(row.name.replace(/[;:,@.ㅇ0O]+$/,''),catalog);
 return candidate?{...row,name:candidate.name,reviewed:false,nameMethod:exact?'로컬 명칭 일치':'말미 기호 보정 후보 · 원본 대조 필요'}:row;
}
function mismatchReason(skill,event,style,fallback){
 if(fallback==='대회 금지 스킬')return fallback;
 const text=JSON.stringify(skill.conditionGroups||skill.conditions||[]);
 const labels={season:['계절',['미확인','봄','여름','가을','겨울','봄(5)'][event.season]||'미확인'],weather:['날씨',['미확인','맑음','흐림','비','눈'][event.weather]||'미확인'],track_id:['경기장',event.trackName||event.track||'미확인'],distance_type:['거리',event.distance+'m'],course_distance:['거리',event.distance+'m'],running_style:['각질',['미확인','도주','선행','선입','추입'][Number(style)]||'미확인'],ground_type:['마장',event.ground===1?'잔디':'더트'],ground_condition:['경기장 상태',['미확인','양호','다습','포화','불량'][event.condition]||'미확인'],rotation:['방향',event.turn===1?'우':event.turn===2?'좌':'미확인']};
 const current=Object.entries(labels).filter(([key])=>text.includes(key)).map(([,v])=>v.join(': '));
 return fallback+(current.length?' · 선택 '+[...new Set(current)].join(', '):'');
}
export function parseText(text,{source='수동 입력',reviewed=false}={}){
 return String(text).split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map((raw,i)=>{
  const m=raw.match(/(?:[★☆*]\s*([1-3])|([1-3])\s*(?:성|[★☆])|([★*]{1,3})|\s+([1-3]))\s*$/);
  const stars=m?Number(m[1]||m[2]||m[4]||m[3].length):null;
  return {id:source+':'+i,name:(m?raw.slice(0,m.index):raw).trim(),stars,reviewed:reviewed&&validStars(stars),sources:[source],raw};
 }).filter(f=>f.name);
}
// This function is deliberately scoped to ONE individual, never to the collection.
export function mergeFactors(rows,catalog){
 const map=new Map();let duplicates=0;
 for(const row of rows){const known=identify(row.name,catalog),name=known?.name||row.name.trim();const key=normalizeName(name);if(!key)continue;
  const f={...row,name,stars:validStars(row.stars)?row.stars:null,sources:[...(row.sources||[])]};
  if(!map.has(key)){map.set(key,f);continue;}
  const old=map.get(key);duplicates++;old.sources=[...new Set([...old.sources,...f.sources])];
  const variants=[...new Set([...(old.variants||[old.stars]),...(f.variants||[f.stars])])];
  if(variants.length>1){old.stars=null;old.variants=variants;old.reviewed=false;old.conflict=true;}
  else old.reviewed=old.reviewed===true&&f.reviewed===true;
 }
 return {factors:[...map.values()],duplicates};
}
export function aptitudeFit(name,event,style){
 const groups=[{names:['잔디','더트'],value:event.ground,label:'마장'},{names:['단거리','마일','중거리','장거리'],value:Number.isFinite(event.distance)&&event.distance>0?contextFor(event,style).distance_type:null,label:'거리'},{names:['도주','선행','선입','추입'],value:Number(style)||null,label:'각질'}];
 for(const g of groups){const index=g.names.findIndex(n=>normalizeName(n)===normalizeName(name));if(index<0)continue;if(!g.value||!g.names[g.value-1])return {valid:true,unknown:true,reason:g.label+' 조건 미확인'};const valid=index===g.value-1;return {valid,unknown:false,reason:`선택 ${g.label}: ${g.names[g.value-1]} · ${name}${valid?' 일치':' 비유효'}`};}
 return {valid:true,unknown:true,reason:'적성 인자명 확인 필요'};
}
export function factorCourseFit(row,catalog,event,style){
 const known=identify(row.name,catalog),category=row.category||(colorCategories.includes(row.colorCategory)?row.colorCategory:known?.category);
 if(category==='적인자')return aptitudeFit(row.name,event,style);
 if(category==='유전자'&&known?.aptitude)return aptitudeFit(known.aptitude,event,style);
 if(['스킬','녹인자'].includes(category)&&known?.skill)return compatibility(known.skill,event,style);
 if(category==='각성'&&known?.hintSkill){const skill=identify(known.hintSkill,catalog)?.skill;return skill?compatibility(skill,event,style):{valid:true,unknown:true,reason:'각성 힌트 조건 미확인'};}
 return null;
}
export function factorEffect(known){
 if(known?.effectKind==='randomStats')return '계승 시 무작위 능력치 상승 · 수치·발동 확률 미산정';
 if(known?.effectKind==='skillHint')return `${known.hintSkill} 스킬 힌트 · 한섭 힌트 레벨 미검증`;
 if(known?.effectKind==='stat')return `${known.stat} 상승 · 한섭 상승량 미검증`;
 if(known?.effectKind==='aptitude')return `${known.aptitude} 적성 상승 · 한섭 발동 확률 미검증`;
 return known?.skill?.description||known?.note||'';
}
export function classifyFactor(row,catalog,event,style){
 const known=identify(row.name,catalog),custom=categories.includes(row.category);
 const category=custom?row.category:(colorCategories.includes(row.colorCategory)?row.colorCategory:known?.category||'미분류');
 const evidence=custom?'사용자 선택 분류':(known?.evidence||'분류 확인 필요');
 const courseFit=factorCourseFit(row,catalog,event,style);
 let status='확인 필요',reason='이름·별 수 및 개체 소속 확인 필요';
 if(row.reviewed&&validStars(row.stars)&&!row.conflict){
  if(category==='미분류')reason='분류를 선택해 주세요 · 효과 데이터 확인 필요';
  else if(courseFit&&!courseFit.valid){status='불일치';reason=known?.skill?mismatchReason(known.skill,event,style,courseFit.reason):courseFit.reason;}
  else if(known?.skill){const fit=compatibility(known.skill,event,style);status=!fit.valid?'불일치':fit.unknown?'확인 필요':'유효';reason=fit.valid?fit.reason:mismatchReason(known.skill,event,style,fit.reason);}
  else if(courseFit?.unknown)reason=courseFit.reason;
  else if(custom){status='확인 필요';reason='사용자 분류 · 대회별 효과 데이터 미확인';}
  else if(known?.verified&&known.unconditional){status='유효';reason='조건 없는 능력치 인자 · 계승 발동 보장 아님';}
  else reason=known?.note||'효과·한섭 적용 확인 필요';
 }
 const infoSources=[...(known?.sources||[])];if(courseFit?.banned&&event.banPolicy?.source)infoSources.push({title:'한국 서버 공식 대회 금지 스킬 안내',url:event.banPolicy.source});
 return {...row,category,evidence,status,reason,courseFit,effect:factorEffect(known),conditionHint:known?.conditionHint,infoSources};
}
export function evaluateIndividual(individual,{catalog,event,style,criteria}){
 const merged=mergeFactors(individual.factors||[],catalog);
 const rows=merged.factors.map(f=>classifyFactor(f,catalog,event,style));
 const summary=Object.fromEntries(categories.map(c=>[c,{types:0,stars:0,unknownStars:0}]));
 for(const r of rows){summary[r.category].types++;if(validStars(r.stars))summary[r.category].stars+=r.stars;else summary[r.category].unknownStars++;}
 const counts=Object.fromEntries(['유효','불일치','확인 필요'].map(s=>[s,rows.filter(r=>r.status===s).length]));
 const skills=rows.filter(r=>r.category==='스킬'&&r.status==='유효').length;
 const hidden=rows.filter(r=>r.category==='히든'&&r.reviewed&&validStars(r.stars)&&!r.conflict).length;
 const uncertain=rows.filter(r=>r.status==='확인 필요').length;
 const reasons=[];let failed=false,pending=false;
 for(const [label,actual,min] of [['유효 스킬',skills,criteria.minSkills],['확인한 히든',hidden,criteria.minHidden]]){
  if(actual<min){const possible=label==='유효 스킬'?rows.filter(r=>r.status==='확인 필요'&&['스킬','미분류'].includes(r.category)).length:rows.filter(r=>(r.category==='미분류'||r.category==='히든')&&(!r.reviewed||r.category==='미분류'||!validStars(r.stars)||r.conflict)).length;
   if(actual+possible>=min||!individual.complete)pending=true;else failed=true;
   reasons.push(`${label} ${actual}/${min}종${actual+possible>=min||!individual.complete?' · 미확인 항목 검토 필요':' · 미달'}`);
  }
 }
 for(const req of criteria.required||[]){const target=identify(req.name,catalog)?.name||req.name;const row=rows.find(r=>normalizeName(r.name)===normalizeName(target));
  if(!row){if(!individual.complete||rows.some(r=>!r.reviewed||r.category==='미분류'))pending=true;else failed=true;reasons.push(`필수 ${req.name} ${req.stars}★ 이상 · 없음`);}
  else if(!row.reviewed||!validStars(row.stars)||row.conflict){pending=true;reasons.push(`필수 ${req.name} · 인식 확인 필요`);}
  else if(row.stars<req.stars||row.status==='불일치'){failed=true;reasons.push(`필수 ${req.name} · ${row.stars<req.stars?'별 수 부족':row.reason}`);}
  else if(row.status==='확인 필요'){pending=true;reasons.push(`필수 ${req.name} · ${row.reason}`);}
 }
 if(!individual.complete){pending=true;reasons.push('전체 목록·개체 소속 확인 전');}
 if(uncertain){pending=true;reasons.push(`인식·효과 확인 필요 ${uncertain}종`);}
 if(!rows.length){pending=true;reasons.push('등록된 인자 없음');}
 if(event.status!=='confirmed'){pending=true;reasons.push('예상 대회 조건 · 확정 공지 확인 필요');}
 return {id:individual.id,name:individual.name,rows,summary,counts,skills,hidden,status:failed?'미달':pending?'확인 필요':'통과',reasons:reasons.length?reasons:['저장한 기준 충족'],duplicates:merged.duplicates};
}
export function compareIndividuals(evaluations){
 const map=new Map();for(const e of evaluations)for(const row of e.rows){const key=normalizeName(row.name);if(!map.has(key))map.set(key,{name:row.name,values:Object.create(null)});map.get(key).values[e.id]={stars:row.stars,status:row.status,reviewed:row.reviewed,conflict:row.conflict};}
 const order={'모두 공통':0,'일부 공통':1,'개체 단독':2};
 return [...map.values()].map(r=>({...r,group: evaluations.length>1&&Object.keys(r.values).length===evaluations.length?'모두 공통':Object.keys(r.values).length===1?'개체 단독':'일부 공통'})).sort((a,b)=>order[a.group]-order[b.group]||a.name.localeCompare(b.name,'ko'));
}
export function validFactorCrop(c){return Boolean(c&&['top','bottom','left','right'].every(k=>Number.isFinite(c[k])&&c[k]>=0&&c[k]<=90)&&c.top+c.bottom<100&&c.left+c.right<100);}
function validImageSettings(s){return s===undefined||Boolean(s&&validFactorCrop(s.crop)&&[1,2].includes(s.columns)&&(s.receiptCrops===undefined||Array.isArray(s.receiptCrops)&&s.receiptCrops.length<=10&&s.receiptCrops.every(validFactorCrop)));}
export function validateFactorState(s){
 if(s===undefined)return true;
 if(!s||s.version!==1||!Array.isArray(s.individuals)||s.individuals.length>200||!s.criteria||!['minSkills','minHidden'].every(k=>Number.isInteger(s.criteria[k])&&s.criteria[k]>=0&&s.criteria[k]<=999)||!Array.isArray(s.criteria.required)||s.criteria.required.length>100)return false;
 if(!s.criteria.required.every(r=>r&&typeof r.name==='string'&&r.name.trim().length>0&&r.name.length<=200&&validStars(r.stars)))return false;
 if(s.eventId!==undefined&&typeof s.eventId!=='string'||s.style!==undefined&&!['1','2','3','4'].includes(s.style))return false;
 if(s.customEvent!==undefined){const e=s.customEvent;if(!e||typeof e.trackName!=='string'||e.trackName.length>50||!Number.isInteger(e.distance)||e.distance<100||e.distance>10000||![1,2].includes(e.ground)||!['confirmed','estimated'].includes(e.status)||![[e.season,[null,1,2,3,4,5]],[e.weather,[null,1,2,3,4]],[e.condition,[null,1,2,3,4]],[e.turn,[null,1,2,3]]].every(([v,allowed])=>allowed.includes(v))||(e.track!==null&&(!Number.isInteger(e.track)||e.track<1))||(e.banned!==undefined&&(!Array.isArray(e.banned)||!e.banned.every(x=>typeof x==='string'))))return false;}
 const ids=new Set();return s.individuals.every(i=>{if(!i||typeof i.id!=='string'||ids.has(i.id)||typeof i.name!=='string'||i.name.length>200||typeof i.complete!=='boolean'||!Array.isArray(i.factors)||i.factors.length>2000||!validImageSettings(i.imageSettings))return false;ids.add(i.id);return i.factors.every(f=>f&&typeof f.name==='string'&&f.name.length<=200&&(f.stars===null||validStars(f.stars))&&typeof f.reviewed==='boolean'&&(!f.category||categories.includes(f.category))&&(!f.evidence||typeof f.evidence==='string')&&(!f.sources||Array.isArray(f.sources)&&f.sources.every(x=>typeof x==='string'))&&(!f.variants||Array.isArray(f.variants)&&f.variants.every(n=>n===null||validStars(n))));});
}
