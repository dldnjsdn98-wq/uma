import {distanceType} from './race-conditions.js';
import {requiredStars,startGrade} from './engine.js';
import {foundationFactorAssignments} from './foundation-factors.js';
export const CLASSIC_TARGET={dirt:4,mile:6,middle:6,long:6};
export function trainingTargets(card){if(card.aptitudeDirt===card.aptitudeTurf)return {...CLASSIC_TARGET,turf:7,dirt:7};const primary=card.aptitudeDirt>card.aptitudeTurf?'dirt':'turf';return {...CLASSIC_TARGET,turf:primary==='turf'?7:4,dirt:primary==='dirt'?7:4};}
export const FACTORS={turf:'잔디',dirt:'더트',short:'단거리',mile:'마일',middle:'중거리',long:'장거리',runner:'도주',leader:'선행',betweener:'선입',chaser:'추입'};
export const foundationEligible=(card,type)=>card.aptitudeTurf>=7&&aptitude(card,type)>=7;
export const aptitude=(card,type)=>card['aptitude'+type[0].toUpperCase()+type.slice(1)];
export const raceTypes=race=>[race.surface||'turf',distanceType(race.distance),({'1':'runner',escape:'runner','2':'leader','3':'betweener','4':'chaser'})[race.style]||'leader'];
export function starsNeeded(card,targets){return Object.fromEntries(Object.entries(targets).map(([k,v])=>[k,requiredStars(aptitude(card,k),v)]));}
export function allocateFactors(need,count,fixed=[],filler='middle'){
 if(Object.values(need).some(v=>v===null))return null;const result=[];
 for(const [type,stars] of Object.entries(need)){let left=stars-fixed.filter(f=>f.type===type).reduce((n,f)=>n+f.stars,0);while(left>0){if(result.length>=count)return null;result.push({type,stars:3});left-=3;}}
 while(result.length<count)result.push({type:filler,stars:3});return result;
}
export const farmingTargets=(target,output)=>({...target,[output]:Math.max(target[output]||0,7)});
// Advisory only: never used as a search filter or feasibility constraint.
export function preparationAdvice(card,factors=[]){return Object.fromEntries(Object.entries(CLASSIC_TARGET).map(([type,target])=>{const needed=requiredStars(aptitude(card,type),target),applied=factors.filter(f=>f.type===type).reduce((sum,f)=>sum+f.stars,0);return [type,{target,needed,applied,shortage:needed===null?null:Math.max(0,needed-applied)}];}));}
export function actualStart(card,factors){return Object.fromEntries(Object.keys(FACTORS).map(k=>[k,startGrade(aptitude(card,k),factors.filter(f=>f.type===k).reduce((n,f)=>n+f.stars,0))]));}
function permutations(items){const out=[];function rec(rest,path){if(!rest.length){out.push(path);return;}const used=new Set();for(let i=0;i<rest.length;i++){const key=JSON.stringify(rest[i]);if(used.has(key))continue;used.add(key);rec(rest.filter((_,j)=>i!==j),[...path,rest[i]])}}rec(items,[]);return out;}
// Tree indices: root 0; children 2*i+1,2*i+2. Each start reads only its next TWO generations.
export const lineageNode=(nodes,index)=>nodes.find(n=>n?.index===index);
export function sixSources(index,nodes){const a=index*2+1,b=a+1;return [a,b,a*2+1,a*2+2,b*2+1,b*2+2].filter(i=>lineageNode(nodes,i));}
export function validateTrainingOwnership(nodes,owned,rentals=[],{allowUnownedRunner=false}={}){
 const fail=error=>({passed:false,error,stages:[]});
 if(rentals.some(r=>!lineageNode(nodes,r.position)||r.position<1||r.trainingIndex!==Math.floor((r.position-1)/2))||new Set(rentals.map(r=>r.trainingIndex)).size!==rentals.length)return fail('같은 육성 단계에서 대여는 최대 1명이며 대여 위치는 실제 부모 칸이어야 합니다.');
 const borrowed=index=>{while(index>0){if(rentals.some(r=>r.position===index))return true;index=Math.floor((index-1)/2);}return false;};
 const stages=[];
 for(const n of nodes){if(borrowed(n.index))continue;
  if(!owned.includes(n.cardId)&&!(allowUnownedRunner&&n.index===0))return fail('#'+n.index+' 육성 대상 의상이 미보유입니다. 미보유 말은 직접 육성할 수 없습니다.');
  const parents=[n.index*2+1,n.index*2+2].map(i=>lineageNode(nodes,i)).filter(Boolean);
  if(!parents.length){stages.push({index:n.index,own:[],rental:[],boundary:true,status:'초기 인자 이력 미등록 · 보유 의상만 확인'});continue;}
  const rental=parents.filter(p=>rentals.some(r=>r.position===p.index)),own=parents.filter(p=>!rental.includes(p)&&owned.includes(p.cardId));
  if(parents.length!==2||own.length<1||rental.length>1||own.length+rental.length!==2)return fail('#'+n.index+' 육성은 자체 인자 1명 이상과 대여 최대 1명으로 구성해야 합니다.');
  stages.push({index:n.index,own:own.map(p=>p.index),rental:rental.map(p=>p.index),boundary:false,status:rental.length?'자체 1명 + 대여 1명 · 대여 이력 확인 필요':'자체 2명 · 인자 준비 필요'});
 }return {passed:true,stages};
}
export function buildLineage(top,cards,owned,target,race,output,affinity,rentalRecord=null,designLocks={},preferredBranch=1,searchControl={}){
 const stopped=()=>Boolean(searchControl.shouldStop?.()),interrupted=()=>({error:'윗세대 검사를 중단했습니다. 성립 여부는 아직 확인하지 못했습니다.',interrupted:true});
 if(stopped())return interrupted();
 const allowed=raceTypes(race);if(!allowed.includes(output))return {error:'대회 거리·각질·마장과 다른 목표 적인자입니다.'};

 const selfBranch=rentalRecord?.selfBranch||preferredBranch,rentedBranch=selfBranch===1?2:1,locks=Object.fromEntries([...new Set([...Object.keys(designLocks),...Object.keys(rentalRecord?.locks||{})])].map(i=>[i,{...designLocks[i],...rentalRecord?.locks?.[i]}]));
 const isOwned=i=>owned.includes(String(top[i].id)),selfGP=[selfBranch*2+1,selfBranch*2+2];
 if(!isOwned(selfBranch)||!selfGP.some(isOwned))return {error:'자가 부모와 그쪽 조부모 최소 1명의 보유 의상이 필요합니다.'};
 const rentalStages=[];
 const addRental=position=>rentalStages.push({position,trainingIndex:Math.floor((position-1)/2),stage:position<3?'최종 주자 육성에서 부모 대여':position<7?'이전 부모 육성 단계에서 조부모 개체 대여':'#'+Math.floor((position-1)/2)+' 육성에서 기반 인자 대여',status:position===rentalRecord?.position?rentalRecord.status:'탐색 목표 · 미확보'});
 for(const branch of [1,2]){
  const gps=[branch*2+1,branch*2+2];
  if(!isOwned(branch)||rentalRecord?.position===branch||branch!==selfBranch&&rentalRecord?.branch!==branch&&!gps.some(isOwned)){addRental(branch);continue;}
  if(!gps.some(i=>isOwned(i)&&rentalRecord?.position!==i))return {error:'#'+branch+' 직접 육성에는 자체 조부모 인자 1명 이상이 필요합니다.'};
  for(const i of gps)if(!isOwned(i)||rentalRecord?.position===i)addRental(i);
 }
 if(new Set(rentalStages.map(r=>r.trainingIndex)).size!==rentalStages.length)return {error:'같은 육성 단계에서는 대여 1명만 사용할 수 있습니다.'};

 const rentalFor=i=>{while(i>0){const r=rentalStages.find(r=>r.position===i);if(r)return r;i=Math.floor((i-1)/2);}return null;};
 const acquisition=i=>{const r=rentalFor(i);return r?r.stage+' · '+r.status:'직접 육성 목표';};
 const isRegistered=i=>Boolean(rentalRecord?.confirmed&&rentalRecord?.locks?.[i]);
 const targets=(c,type=output)=>farmingTargets(trainingTargets(c),type);
 const topRed=Array.from({length:6},()=>({type:output,stars:3}));for(const [key,n]of Object.entries(locks))if(Number(key)<=6)n.factor&&(topRed[Number(key)-1]={...n.factor});if(topRed.some(f=>!allowed.includes(f.type)))return {error:'등록 대여 이력의 부모·조부모 적인자가 대회용 종류가 아닙니다. 이력은 임의 변경하지 않습니다.'};
 const mainStart=actualStart(top[0],topRed);if(allowed.some(type=>mainStart[type]<7))return {error:'최종 주자의 대회 적성을 시작 A로 맞출 수 없습니다. 목표 적인자 종류를 바꾸거나 주자를 확인하세요.'};
 const nodes=top.map((card,i)=>({index:i,depth:i===0?0:i<3?1:2,cardId:String(card.id),characterId:card.characterId,skills:locks[i]?.skills||[],factor:i?topRed[i-1]:null,acquisition:acquisition(i)}));
 const get=n=>cards.find(c=>String(c.id)===n.cardId);
 // A great-grandparent can reach its output aptitude through the two visible parents.
 // At the outer boundary no invisible correcting ancestors are assumed.
 const pairCache=new Map();
 const foundationPairs=function*(types,child,indices,ancestor,inRental,canCorrect){
 const cacheKey=[types.join(),child.id,indices.join(),inRental,canCorrect].join("|");
  if(!pairCache.has(cacheKey))pairCache.set(cacheKey,types.map((type,k)=>(locks[indices[k]]?.cardId?cards.filter(c=>String(c.id)===locks[indices[k]].cardId):cards).filter(c=>c.aptitudeTurf>=7&&c.characterId!==child.characterId&&(isRegistered(indices[k])||(canCorrect?(requiredStars(aptitude(c,type),7)!==null&&requiredStars(aptitude(c,type),7)<=6):aptitude(c,type)>=7))).sort((a,b)=>Number(owned.includes(String(b.id)))-Number(owned.includes(String(a.id)))||(affinity([child.characterId,b.characterId])||0)-(affinity([child.characterId,a.characterId])||0)||String(a.id).localeCompare(String(b.id)))));
  const choices=pairCache.get(cacheKey);let yielded=0;
  for(const a of choices[0])for(const b of choices[1]){if(stopped())return;if(a.characterId===b.characterId||!inRental&&![a,b].some(c=>owned.includes(String(c.id))))continue;yield [a,b];if(++yielded>=(searchControl.pairLimit??Infinity))return;}
 };
 for(const parentIndex of [1,2]){
 if(stopped())return interrupted();
 const gpIndices=[parentIndex*2+1,parentIndex*2+2],fixed=gpIndices.map(i=>nodes[i].factor);
 const farIndices=gpIndices.flatMap(i=>[i*2+1,i*2+2]),lockedFactors=farIndices.filter(i=>locks[i]?.factor).map(i=>locks[i].factor);const free=allocateFactors(isRegistered(parentIndex)?{}:starsNeeded(top[parentIndex],targets(top[parentIndex],nodes[parentIndex].factor.type)),4-lockedFactors.length,[...fixed,...lockedFactors],null);const factors=free; 
 if(!factors)return {error:'부모의 인자작 최소 적성과 목표 적인자 A를 증조부 4칸으로 보정할 수 없습니다.'};
 let found=false,foundationFailure='';
 const useful=[...new Set([output,...gpIndices.flatMap(i=>Object.entries(starsNeeded(top[i],targets(top[i],nodes[i].factor.type))).filter(([,stars])=>stars>0).map(([type])=>type))])];
 const expanded=[];function fill(k,arr){if(k===factors.length){expanded.push(arr);return;}for(const type of factors[k].type?[factors[k].type]:useful)fill(k+1,[...arr,{type,stars:3}]);}fill(0,[]);
 const seen=new Set();const variants=expanded.flatMap(permutations).map(p=>{let j=0;return farIndices.map(i=>locks[i]?.factor||p[j++])}).filter(p=>{const key=p.map(f=>f.type).join();if(seen.has(key))return false;seen.add(key);return true;});
 for(const permutation of variants){
 if(stopped())return interrupted();
 const assignments=[],pendingLoans=[];let valid=true;
 for(let g=0;g<2&&valid;g++){
 const gpIndex=gpIndices[g],gp=top[gpIndex],two=permutation.slice(g*2,g*2+2);
 const ggpIndices=[gpIndex*2+1,gpIndex*2+2],finalIndices=ggpIndices.flatMap(i=>[i*2+1,i*2+2]),gpNeed=isRegistered(gpIndex)?{}:starsNeeded(gp,targets(gp,nodes[gpIndex].factor.type));
 let gpFound=false;
 for(const ggp of foundationPairs(two.map(f=>f.type),gp,ggpIndices,top[parentIndex],Boolean(rentalFor(gpIndex)),true)){
  const local=[],loans=[];const rentedGGP=ggp.map(c=>Boolean(rentalFor(gpIndex))||!owned.includes(String(c.id)));
  for(let k=0;k<2;k++)if(!rentalFor(gpIndex)&&rentedGGP[k])loans.push(ggpIndices[k]);
  const needsGGP=ggp.map((c,k)=>isRegistered(ggpIndices[k])?{}:{[two[k].type]:requiredStars(aptitude(c,two[k].type),7)});
  const needsFarther=Object.entries(gpNeed).some(([type,stars])=>stars===null||stars>two.filter(f=>f.type===type).reduce((n,f)=>n+f.stars,0))||needsGGP.some(n=>Object.values(n).some(v=>v>0))||finalIndices.some(i=>locks[i]);
  const baseFar=[];let feasible=true;
  if(needsFarther)for(let k=0;k<2;k++){const half=finalIndices.slice(k*2,k*2+2),known=half.filter(i=>locks[i]?.factor).map(i=>locks[i].factor),free=allocateFactors(needsGGP[k],2-known.length,known,null);if(!free){feasible=false;break;}let j=0;baseFar.push(...half.map(i=>locks[i]?.factor||free[j++]));}
  if(!feasible)continue;
  const fixedFar=baseFar.filter(f=>f.type),freeFar=needsFarther?allocateFactors(gpNeed,baseFar.filter(f=>!f.type).length,[...two,...fixedFar],output):[];if(!freeFar)continue;
  // Keep the existing cheap allocation first, then explore other positions and
  // harmless turf fillers instead of declaring an otherwise valid tree impossible.
  const variantsFar=function*(){
   if(!needsFarther){yield [];return;}
   const seen=new Set();
   for(const p of permutations(freeFar)){let next=0;const factors=baseFar.map(f=>f.type?f:p[next++]);seen.add(JSON.stringify(factors));yield factors;}
   if(searchControl.expandFactors===false)return;
   const allowedTypes=i=>{const c=locks[i]?.cardId&&cards.find(c=>String(c.id)===locks[i].cardId);return c&&!isRegistered(i)?Object.keys(FACTORS).filter(t=>aptitude(c,t)>=7):null;};
   for(const factors of foundationFactorAssignments(gpNeed,needsGGP,two,finalIndices,locks,output,{shouldStop:stopped,allowedTypes})){const key=JSON.stringify(factors);if(!seen.has(key)){seen.add(key);yield factors;}}
  };
  for(const farther of variantsFar()){if(stopped())return interrupted();const farNodes=[],farLoans=[];let validFar=true;
   if(needsFarther)for(let k=0;k<2;k++){const indices=finalIndices.slice(k*2,k*2+2),pair=foundationPairs(farther.slice(k*2,k*2+2).map(f=>f.type),ggp[k],indices,gp,rentedGGP[k],false).next().value;if(!pair){validFar=false;break;}
    for(let j=0;j<2;j++){const i=indices[j],card=pair[j];if(!rentedGGP[k]&&!owned.includes(String(card.id)))farLoans.push(i);farNodes.push({index:i,depth:4,cardId:String(card.id),characterId:card.characterId,factor:farther[k*2+j],phase:'seed',skills:locks[i]?.skills||[]});}
   }
   if(!validFar)continue;
   for(let k=0;k<2;k++){const i=ggpIndices[k],card=ggp[k];local.push({index:i,depth:3,cardId:String(card.id),characterId:card.characterId,factor:two[k],phase:'seed',skills:locks[i]?.skills||[]});}
   assignments.push(...local,...farNodes);pendingLoans.push(...loans,...farLoans);gpFound=true;break;
  }
  if(gpFound)break;
 }
 if(!gpFound){valid=false;foundationFailure='조부모 #'+gpIndex+'의 증조부·현조부 준비 불가: 적인자 보정 후 목표 적성 A, 각 육성 자체 인자 1명 이상·대여 최대 1명, 같은 캐릭터 중복 제한을 함께 만족하는 후보를 찾지 못했습니다.';}

 }
 if(valid){for(const n of assignments)nodes[n.index]=n;for(const i of pendingLoans)addRental(i);found=true;break;}
 }
 if(!found)return stopped()?interrupted():{error:foundationFailure||'조건을 충족하는 보유 증조부·현조부 조합을 찾지 못했습니다. 시작 적성과 목표 적인자 A를 기본 적성으로 충족하는 기반마 또는 대여 인자가 필요합니다.'};
 }
 for(const n of nodes.filter(Boolean))n.acquisition=rentalFor(n.index)?acquisition(n.index):n.depth>=3?'보유 기반마 · 직접 육성 목표':'보유 의상 · 직접 육성 목표';
 const ownership=validateTrainingOwnership(nodes.filter(Boolean),owned,rentalStages,{allowUnownedRunner:true});if(!ownership.passed)return {error:ownership.error};
 const rentalSide=!!rentalStages.length;
 const checks=nodes.map((n,i)=>{const card=get(n),sources=sixSources(i,nodes),factors=sources.map(j=>nodes[j].factor),start=actualStart(card,factors);const needs=n.depth>=3?{turf:7,...(isRegistered(i)?{}:{[n.factor.type]:7})}:isRegistered(i)?{}:i===0?Object.fromEntries(allowed.map(k=>[k,7])):n.depth>=3?{[n.factor.type]:7}:targets(card,n.factor.type);return {index:i,sources,start,targets:needs,passed:(n.depth<3||card.aptitudeTurf>=7)&&Object.entries(needs).every(([k,v])=>start[k]>=v),boundary:n.depth>=3,phase:isRegistered(i)?'registered':n.depth>=3?'seed':i?'classic':'final',method:isRegistered(i)?'등록된 완성 개체 · 과거 육성 시작 조건은 미검증':n.depth>=3?'최초 씨앗 확보: 클래식 루트 제외, 목표 인자 적성 A 확보':'그 말의 부모 2명·조부모 4명 합산'};});
 if(checks.some(c=>c&&!c.passed))return {error:'세대별 적성 검증 실패'};
 return {version:3,nodes:nodes.filter(Boolean),checks:checks.filter(Boolean),red:topRed,output,allowed,target:CLASSIC_TARGET,race,selfBranch,rentalStages,ownership,rentalSide,rentalRecord:!!rentalRecord,rentalLocks:rentalRecord?.locks||{},registeredIndices:Object.keys(locks).filter(i=>isRegistered(Number(i))).map(Number),rentalStage:rentalRecord?.stage,boundary:'부모·조부모는 주력 마장 A/반대 마장 D·마일/중거리/장거리 B를 육성 시작에 충족합니다. 증조부·현조부는 기본 잔디 A 이상인 기반마를 사용합니다. 최초 씨앗 확보 단계로 클래식 루트를 강제하지 않습니다. 목표 빨간 인자는 육성 종료 적성 A 이상에서 추첨됩니다. 증조부는 표시된 현조부로 목표 적성 A를 보정할 수 있습니다. 가장 바깥 기반마는 미표시 조상을 가정하지 않으며, 대여 인자는 실제 이력 확인 전 탐색 목표입니다. 흰 인자 더트 유전자는 요구하지 않습니다. 가까운 세대는 직접 육성·품질 우선이며 모든 생성 인자는 미확보 목표입니다.'};
}

export function restoreLineage(saved,cards,owned=null){
 if(saved?.version!==3||!Array.isArray(saved.nodes)||(saved.nodes.length<(saved.manualEdited?0:7)||saved.nodes.length>31)||![saved.target?.dirt,saved.target?.mile].every(v=>Number.isInteger(v)&&v>=1&&v<=7)||!['turf','dirt'].includes(saved.race?.surface)||!Number.isFinite(saved.race?.distance)||!['1','2','3','4','escape'].includes(saved.race?.style))throw Error('Invalid lineage');
 const allowed=raceTypes(saved.race),nodes=saved.nodes.map(n=>{const i=n?.index;const card=cards.find(c=>String(c.id)===n.cardId);if(card&&i>=7&&card.aptitudeTurf<7&&!saved.manualEdited)throw Error('기반마 기본 잔디 A 미달');if(!card||!Number.isInteger(i)||i<0||i>30||(i&&(!FACTORS[n.factor?.type]||![1,2,3].includes(n.factor?.stars))))throw Error('Invalid node');return {instanceId:n.instanceId,mode:n.mode,factorLocked:Boolean(n.factorLocked),note:n.note,badge:n.badge,index:i,depth:Math.floor(Math.log2(i+1)),cardId:String(card.id),characterId:card.characterId,factor:i?{type:n.factor.type,stars:n.factor.stars}:null,phase:i>=7?'seed':undefined,skills:Array.isArray(n.skills)?n.skills.filter(x=>typeof x==='string'):[],acquisition:n.acquisition}});
 if(!saved.manualEdited&&nodes.slice(1,7).some(n=>!allowed.includes(n.factor.type)))throw Error('Off-course red factor');
 if(new Set(nodes.map(n=>n.index)).size!==nodes.length||!saved.manualEdited&&!Array.from({length:7},(_,i)=>lineageNode(nodes,i)).every(Boolean))throw Error('Missing core nodes');
 for(const n of nodes.filter(n=>n.depth<4)){const [a,b]=[lineageNode(nodes,n.index*2+1),lineageNode(nodes,n.index*2+2)];if(n.depth>=3&&!a&&!b)continue;if(!a||!b){if(saved.manualEdited)continue;throw Error('Missing parent');}if(!saved.manualEdited&&new Set([n.characterId,a.characterId,b.characterId]).size!==3)throw Error('Duplicate character');}
 const checks=nodes.map(n=>{const card=cards.find(c=>String(c.id)===n.cardId),sources=sixSources(n.index,nodes),start=actualStart(card,sources.map(i=>lineageNode(nodes,i).factor)),targets=n.depth>=3?{turf:7,...(saved.registeredIndices?.includes(n.index)?{}:{[n.factor.type]:7})}:saved.registeredIndices?.includes(n.index)?{}:n.index?(n.depth>=3?{[n.factor.type]:7}:farmingTargets(trainingTargets(card),n.factor.type)):Object.fromEntries(allowed.map(k=>[k,7]));const passed=(n.depth<3||card.aptitudeTurf>=7)&&Object.entries(targets).every(([k,v])=>start[k]>=v);if(!saved.manualEdited&&!passed)throw Error('Unmet start requirement');return {index:n.index,sources,start,targets,passed,boundary:n.depth>=3,phase:saved.registeredIndices?.includes(n.index)?'registered':n.depth>=3?'seed':n.index?'classic':'final',method:saved.registeredIndices?.includes(n.index)?'등록된 완성 개체 · 과거 육성 시작 조건은 미검증':n.depth>=3?'최초 씨앗 확보 · 클래식 루트 제외':'그 말의 부모 2명·조부모 4명 합산'}});
 const ownership=owned?validateTrainingOwnership(nodes,owned,saved.rentalStages||[],{allowUnownedRunner:true}):saved.ownership;if(ownership&&!ownership.passed&&!saved.manualEdited)throw Error(ownership.error);
 return {version:3,treeConstraints:saved.treeConstraints,constraintPlacements:saved.constraintPlacements,manualEdited:Boolean(saved.manualEdited),originalRegisteredIndices:saved.originalRegisteredIndices,recordEdits:saved.recordEdits,nodes,checks,ownership,red:Array.from({length:6},(_,k)=>lineageNode(nodes,k+1)?.factor),output:lineageNode(nodes,1)?.factor?.type||saved.output,allowed,target:{...saved.target},race:{...saved.race},selfBranch:saved.selfBranch||1,rentalStages:saved.rentalStages||[],rentalLocks:saved.rentalLocks||{},registeredIndices:saved.registeredIndices||[],rentalStage:saved.rentalStage,rentalSide:Boolean(saved.rentalSide),rentalRecord:Boolean(saved.rentalRecord),boundary:saved.boundary||'최초 씨앗 확보와 클래식 루트 인자작을 구분한 미확보 목표입니다.'};
}
