import {compatibility,families} from './recommendation-engine.js';
import {marginForSkill} from './skill-information.js';

export const normalizeSkillName=s=>String(s).normalize('NFKC').replace(/[\s·ㆍ]/g,'').replace(/[◯〇]/g,'○').toLowerCase();
export const defaultPurchaseRequired=s=>s?.rarity===2||s?.inherited===true;
export function hintCost(base,level,discount=0){return Number.isInteger(base)&&base>=0&&Number.isInteger(level)&&level>=0&&level<=5&&[0,4,10].includes(discount)?Math.floor(base*(100-[0,10,20,30,35,40][level]-discount)/100):null;}
export function costCheck(row,base,discount=0){
 const expected=hintCost(base,row.hintLevel,discount),observed=row.screenCost;
 return {expected,status:expected===null?'미확인':!Number.isInteger(observed)?'힌트로 계산 · 화면 비용 미확인':expected===observed?'힌트·화면 비용 일치':'불일치 · 힌트/할인/하위 비용 확인',conflict:expected!==null&&Number.isInteger(observed)&&expected!==observed};
}
export function sortPurchases(rows,mode='ratio',direction='desc'){
 const field=mode==='hint'?'hintLevel':mode==='cost'?'cost':'ratio';
 return [...rows].sort((a,b)=>{const x=a[field],y=b[field],ax=Number.isFinite(x),by=Number.isFinite(y);if(!ax||!by)return ax?-1:by?1:a.index-b.index;return (direction==='asc'?1:-1)*(x-y)||a.index-b.index;});
}
// OCR suggestions deliberately require review. Never substitute a catalog list price.
export function parsePurchaseText(text,skills){
 const lines=String(text).split(/\r?\n/).map(s=>s.trim()).filter(Boolean),rows=[];
 for(let i=0;i<lines.length;i++){
  const line=normalizeSkillName(lines[i]);
  const hits=skills.filter(s=>line.includes(normalizeSkillName(s.name))&&normalizeSkillName(s.name).length>=3);
  const longest=Math.max(0,...hits.map(s=>normalizeSkillName(s.name).length));
  const matches=hits.filter(s=>normalizeSkillName(s.name).length===longest);
  if(!matches.length)continue;
  const tail=[];for(let j=i+1;j<Math.min(lines.length,i+4);j++){if(skills.some(s=>normalizeSkillName(lines[j]).includes(normalizeSkillName(s.name))))break;tail.push(lines[j]);}
  const block=[lines[i],...tail].join('\n'),hint=block.match(/(?:힌트\s*(?:레벨|렙|Lv\.?)?|ヒント\s*(?:Lv\.?)?|Lv\.?)\s*[:：]?\s*([0-5])(?!\d)/i);
  const suffix=lines[i].replace(matches[0].name,'').replace(/(?:힌트\s*(?:레벨|렙|Lv\.?)?|ヒント\s*(?:Lv\.?)?|Lv\.?)\s*[:：]?\s*[0-5](?!\d)/ig,'');
  const number=suffix.match(/(?:^|\s)(\d{1,4})\s*(?:pt|ポイント|포인트)?\s*$/i)||tail.map(t=>t.match(/^\s*(\d{1,4})\s*(?:pt|ポイント|포인트)?\s*$/i)).find(Boolean);
  rows.push({id:matches.length===1?String(matches[0].id):'',name:matches[0].name,cost:number?Number(number[1]):null,screenCost:number?Number(number[1]):null,hintLevel:hint?Number(hint[1]):null,reviewed:false,owned:false,required:matches.length===1&&defaultPurchaseRequired(matches[0]),raw:block});
 }
 return rows;
}
export function preparePurchases(rows,skills,marginData,event,style){
 const byId=new Map(skills.map(s=>[String(s.id),s])),family=families(skills),seen=new Set();
 const owned=rows.filter(r=>r.owned&&r.reviewed&&byId.has(String(r.id)));
 return rows.filter(r=>!r.owned).map(r=>{
  const id=String(r.id),skill=byId.get(id),group=[...(family.get(id)||[id])].sort().join(','),fit=skill?compatibility(skill,event,style):null;
  const margin=skill?marginForSkill(skill,{marginData},event,style):null;
  let reason=!skill?'스킬 이름 선택 필요':!r.reviewed?'이름·총비용 확인 필요':!Number.isInteger(r.cost)||r.cost<0||r.cost>20000?'총 구입 비용 확인 필요':!fit.valid?fit.reason:margin.status!=='reference'?margin.message:'';
  if(seen.has(id))reason='중복 입력';seen.add(id);
  const sameOwned=owned.filter(o=>(family.get(id)||new Set([id])).has(String(o.id)));
  if(!reason&&rows.some(o=>o.owned&&!o.reviewed&&(family.get(id)||new Set([id])).has(String(o.id))))reason='습득한 같은 계열 스킬 확인 필요';
  const ownedValues=sameOwned.map(o=>marginForSkill(byId.get(String(o.id)),{marginData},event,style));
  if(sameOwned.some(o=>String(o.id)===id))reason='이미 습득한 스킬';
  if(!reason&&ownedValues.some(m=>m.status!=='reference'))reason='습득한 하위 스킬의 마신차 미확인';
  const value=margin?.status==='reference'?Math.max(0,margin.lengths-Math.max(0,...ownedValues.filter(m=>m.status==='reference').map(m=>m.lengths))):null;
  const unvaluedRequired=r.required&&margin?.status!=='reference';
  if(unvaluedRequired&&reason===margin?.message)reason='';
  return {...r,id,name:skill?.name||r.name,group,value,unvaluedRequired,ratio:fit?.valid&&value!==null&&r.cost>0?value/r.cost:null,referenceRatio:value!==null&&r.cost>0?value/r.cost:null,conditionValid:fit?.valid===true,reason,source:margin?.source,passive:skill?.passive,conditionNote:unvaluedRequired?'필수 구매 비용 확보 · 마신차 미확인':fit?.reason};
 });
}
// Multiple-choice knapsack: one final outcome per skill family, not a greedy ratio sort.
export function optimizePurchases(rows,budget){
 if(!Number.isInteger(budget)||budget<0||budget>20000)throw Error('보유 Pt는 0~20,000 사이 정수로 입력하세요.');
 const invalidRequired=rows.find(r=>r.required&&r.reason);if(invalidRequired)throw Error('필수 스킬 확인: '+invalidRequired.name+' · '+invalidRequired.reason);
 const groups=new Map();for(const r of rows.filter(r=>!r.reason&&(Number.isFinite(r.value)||r.unvaluedRequired))){if(!groups.has(r.group))groups.set(r.group,[]);groups.get(r.group).push(r);}
 const requiredCost=rows.filter(r=>r.required&&!r.reason).reduce((n,r)=>n+r.cost,0);
 if(requiredCost>budget)throw Error(`필수 구매 ${requiredCost} Pt · 보유 ${budget} Pt · ${requiredCost-budget} Pt 부족합니다.`);
 let dp=new Map([[0,{value:0,items:[]}]]);
 for(const group of groups.values()){
  const must=group.filter(r=>r.required);if(must.length>1)throw Error('같은 스킬 계열은 최종 단계 하나만 필수로 지정하세요.');
  const options=must.length?must:[null,...group],next=new Map();
  for(const [cost,entry] of dp)for(const row of options){const c=cost+(row?.cost||0);if(c>budget)continue;const value=entry.value+(row?.value||0);if(!next.has(c)||next.get(c).value<value)next.set(c,{value,items:row?[...entry.items,row]:entry.items});}
  dp=next;
 }
 if(!dp.size)throw Error('필수 스킬의 총 구입 비용이 보유 Pt를 초과합니다.');
 const [cost,best]=[...dp].sort((a,b)=>b[1].value-a[1].value||a[0]-b[0])[0];
 return {...best,cost,remaining:budget-cost,excluded:rows.filter(r=>r.reason)};
}
