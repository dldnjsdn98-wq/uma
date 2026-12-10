// Conservative translation matching on equally scaled, cropped list content.
// Inputs are grayscale pixels; no OCR or semantic identification is implied.
export function matchOverlap(a,b,range){
  if(a.width!==b.width)return {ok:false,reason:'width'};
  const w=a.width,min=Math.max(40,Math.ceil(Math.min(a.height,b.height)*.2));
  const scores=[];
  for(let shift=range?.min??24;shift<=Math.min(a.height-min,range?.max??Infinity);shift++){
    const overlap=Math.min(a.height-shift,b.height);
    if(overlap>=b.height-24)continue;
    let error=0,count=0;const bands=[0,0,0,0],rows=new Set();
    for(let y=1;y<overlap-1;y+=2)for(let x=3;x<w-3;x+=2){
      if(x<w*.10||(x>w*.46&&x<w*.60)||x>w*.94)continue;
      const ai=(y+shift)*w+x,bi=y*w+x;
      const ga=Math.abs(a.data[ai+1]-a.data[ai-1]);
      const gb=Math.abs(b.data[bi+1]-b.data[bi-1]);
      if(Math.max(ga,gb)<24)continue;
      error+=Math.abs(a.data[ai]-b.data[bi]);count++;bands[Math.min(3,Math.floor(y/overlap*4))]++;rows.add(y);
    }
    if(count<overlap*w*.004||bands.filter(n=>n>=count*.08).length<3||rows.size<overlap*.08)continue;
    scores.push({shift,overlap,error:error/count});
  }
  scores.sort((x,y)=>x.error-y.error);
  const best=scores[0];
  if(!best||best.error>18)return {ok:false,reason:'no-overlap'};
  const alternate=scores.find(x=>Math.abs(x.shift-best.shift)>6);
  if(alternate&&alternate.error<Math.max(24,best.error*1.8))return {ok:false,reason:'ambiguous'};
  return {ok:true,...best};
}
export function checkSequencePair(a,b){
  const forward=matchOverlap(a,b),reverse=matchOverlap(b,a);
  if(forward.ok&&reverse.ok)return {ok:false,reason:'ambiguous'};
  if(forward.ok)return forward;
  if(reverse.ok)return {ok:false,reason:'reverse'};
  return forward;
}
export function orderScreens(samples){
 const unique=[],duplicates=[];
 for(let i=0;i<samples.length;i++){const s=samples[i];const same=unique.find(j=>{const t=samples[j];if(s.width!==t.width||s.height!==t.height)return false;let err=0;for(let k=0;k<s.data.length;k+=3)err+=Math.abs(s.data[k]-t.data[k]);return err/(s.data.length/3)<.5});if(same!==undefined)duplicates.push({index:i,sameAs:same});else unique.push(i);}
 if(unique.length<2)return {ok:false,reason:'서로 다른 연속 사진이 2장 이상 필요합니다.',duplicates};
 if(unique.length>10)return {ok:false,reason:'한 번에 최대 10장의 연속 사진을 처리하세요.',duplicates};
 const edges=new Map();for(const a of unique)for(const b of unique)if(a!==b){const m=matchOverlap(samples[a],samples[b]);if(m.ok)edges.set(a+','+b,m)}
 const paths=[];function walk(path){if(paths.length>1)return;if(path.length===unique.length){paths.push(path);return;}for(const next of unique)if(!path.includes(next)&&edges.has(path.at(-1)+','+next))walk([...path,next]);}
 for(const i of unique){walk([i]);if(paths.length>1)break;}
 if(paths.length!==1){const isolated=unique.filter(i=>!unique.some(j=>edges.has(i+','+j)||edges.has(j+','+i)));return {ok:false,reason:paths.length?'연결 순서가 여러 개여서 확정할 수 없습니다.':'모든 사진을 잇는 공통 구간이 없습니다.',unconnected:isolated.length?isolated:unique,duplicates};}
 return {ok:true,order:paths[0],matches:paths[0].slice(1).map((b,i)=>edges.get(paths[0][i]+','+b)),duplicates};
}
