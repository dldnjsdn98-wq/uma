export const clone=value=>structuredClone(value);
export function createHistory(initial){let present=clone(initial),past=[],future=[];return {read:()=>clone(present),set(value){past.push(clone(present));present=clone(value);future=[];},undo(){if(past.length){future.push(present);present=past.pop();}return clone(present);},redo(){if(future.length){past.push(present);present=future.pop();}return clone(present);},get canUndo(){return !!past.length;},get canRedo(){return !!future.length;}};}
export function branchIndices(root,max=30){const out=[],visit=i=>{if(i>max)return;out.push(i);visit(i*2+1);visit(i*2+2);};visit(root);return out;}
export function copyBranch(draft,source,destination,{single=false,token=Date.now()}={}){const result=clone(draft),from=single?[source]:branchIndices(source),to=single?[destination]:branchIndices(destination),relative=(root,i)=>{let path=[];while(i!==root){path.unshift(i%2?0:1);i=Math.floor((i-1)/2);}return path;};for(const i of to){const path=relative(destination,i);let origin=source;for(const side of path)origin=origin*2+1+side;const n=from.includes(origin)&&draft.find(n=>n.index===origin);const value=n?{...clone(n),index:i,instanceId:'copy-'+token+'-'+i}: {index:i,instanceId:'copy-'+token+'-'+i,cardId:'',mode:'auto',factor:{type:'middle',stars:3},factorLocked:false};if(i===0){value.factor=null;value.mode='auto';value.factorLocked=false;}else if(!value.factor)value.factor={type:'middle',stars:3};if(i>6&&['branch','include'].includes(value.mode))value.mode='exact';const pos=result.findIndex(n=>n.index===i);if(pos<0)result.push(value);else result[pos]=value;}return result.sort((a,b)=>a.index-b.index);}
export function swapBranches(draft,a,b){if(branchIndices(a).includes(b)||branchIndices(b).includes(a))throw Error('서로 포함되는 가지는 교환할 수 없습니다.');let out=copyBranch(draft,a,b);const temp=copyBranch(draft,b,a);for(const i of branchIndices(a)){const n=temp.find(n=>n.index===i);out=out.filter(x=>x.index!==i);if(n)out.push(n);}return out.sort((a,b)=>a.index-b.index);}

// A drag moves the planned individual, including its factor lock and notes;
// ancestors stay in their slots. Positional constraints are never silently relaxed.
export function moveTreeCard(draft,source,destination,{base=null}={}){
 if(!Number.isInteger(source)||!Number.isInteger(destination)||source<1||destination<1||source>30||destination>30)throw Error('최종 주자는 이동 대상이 아닙니다. 부모부터 현조부 칸을 선택하세요.');
 if(source===destination)return clone(draft);
 const from=draft.find(n=>n.index===source),to=draft.find(n=>n.index===destination);
 if(!from?.cardId)throw Error('이동할 캐릭터가 없는 칸입니다.');
 const branch=i=>[1,3,4].includes(i)?1:[2,5,6].includes(i)?2:null;
 const rentalPosition=i=>Object.hasOwn(base?.rentalLocks||{},i)||(base?.rentalStages||[]).some(r=>branchIndices(r.position).includes(i));
 for(const [n,target]of [[from,destination],[to,source]]){
  const position=n?.index??destination;
  if(rentalPosition(position))throw Error('#'+position+' 등록 대여 계통은 이동할 수 없습니다. 대여 원본을 유지합니다.');
  if(!n?.cardId)continue;
  if(n.mode==='exact')throw Error('#'+n.index+' 정확 위치 고정을 먼저 해제하세요.');
  if(n.mode==='branch'&&(!branch(target)||branch(target)!==branch(n.index)))throw Error('#'+n.index+' 같은 계통의 부모·조부모 칸으로만 이동할 수 있습니다.');
  if(n.mode==='include'&&target>6)throw Error('#'+n.index+' 필수 포함 개체는 부모·조부모 6칸 안에서만 이동할 수 있습니다.');
 }
 const empty=to||{index:destination,instanceId:'empty-'+destination,cardId:'',mode:'auto',factor:{type:'middle',stars:3},factorLocked:false};
 const result=clone(draft).filter(n=>n.index!==source&&n.index!==destination);
 result.push({...clone(from),index:destination},{...clone(empty),index:source});
 return result.sort((a,b)=>a.index-b.index);
}
