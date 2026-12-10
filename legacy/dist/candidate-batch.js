// Evaluate every supplied candidate, including those invalid under the old layout:
// moving other automatic slots can make those candidates feasible.
export function runCandidateBatch(ids,{prepare,evaluate,emit,now=()=>performance.now(),budgetMs=60000,candidateBudgetMs=1500}){
 const started=now();let checked=0;
 for(const id of ids){
  if(now()-started>=budgetMs)break;
  emit({kind:'candidate-start',id,checked,total:ids.length,elapsedMs:now()-started});
  let prepared;
  try{
   prepared=prepare(id);
   const out=evaluate(prepared,{budgetMs:Math.max(1,Math.min(candidateBudgetMs,budgetMs-(now()-started))),onProgress:out=>emit({kind:'candidate-result',id,prepared,out,finished:false,checked,total:ids.length,elapsedMs:now()-started})});
   checked++;emit({kind:'candidate-result',id,prepared,out,finished:true,checked,total:ids.length,elapsedMs:now()-started});
  }catch(error){checked++;emit({kind:'candidate-result',id,prepared,out:{alternatives:[],error:error.message},finished:true,checked,total:ids.length,elapsedMs:now()-started});}
 }
 return {kind:'batch-end',checked,total:ids.length,elapsedMs:now()-started,complete:checked===ids.length};
}
