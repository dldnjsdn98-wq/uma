// Four visible ancestors serve two children and their shared descendant.
// Search positions together: fixing a child's correction in the left slot can
// wrongly reject a valid locked card in that slot. Unlocked factors use 3★;
// locked factors keep their exact type and stars.
export function* foundationFactorAssignments(globalNeed,childNeeds,fixedSources,indices,locks,output,{shouldStop=()=>false,allowedTypes=()=>null}={}){
 const requirements=[{positions:[0,1,2,3],need:globalNeed,sources:fixedSources},{positions:[0,1],need:childNeeds[0],sources:[]},{positions:[2,3],need:childNeeds[1],sources:[]}];
 if(requirements.some(r=>Object.values(r.need).some(v=>v===null)))return;
 const useful=[...new Set([...childNeeds.flatMap(n=>Object.keys(n).filter(t=>n[t]>0)),...Object.keys(globalNeed).filter(t=>globalNeed[t]>0),output,'turf'])];
 const domains=indices.map(i=>locks[i]?.factor?[{...locks[i].factor}]:useful.filter(type=>!allowedTypes(i)||allowedTypes(i).includes(type)).map(type=>({type,stars:3})));
 const assigned=[];
 const possible=()=>requirements.every(({positions,need,sources})=>{
  for(const [type,stars] of Object.entries(need)){
   const available=sources.filter(f=>f.type===type).reduce((s,f)=>s+f.stars,0)+positions.reduce((s,i)=>s+(assigned[i]?(assigned[i].type===type?assigned[i].stars:0):Math.max(0,...domains[i].filter(f=>f.type===type).map(f=>f.stars))),0);
   if(available<stars)return false;
  }
  return true;
 });
 function* walk(slot){
  if(shouldStop()||!possible())return;
  if(slot===4){yield assigned.map(f=>({...f}));return;}
  for(const factor of domains[slot]){if(shouldStop())return;assigned[slot]=factor;yield* walk(slot+1);assigned[slot]=undefined;}
 }
 yield* walk(0);
}
