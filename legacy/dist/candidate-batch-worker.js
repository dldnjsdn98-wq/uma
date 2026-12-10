import {runCandidateBatch} from './candidate-batch.js';
import {prepareCandidateRedesign} from './candidate-redesign.js';
import {preciseSearch} from './precise-search.js';
onmessage=({data:d})=>{
 try{postMessage(runCandidateBatch(d.ids,{
  budgetMs:d.budgetMs,
  prepare:id=>prepareCandidateRedesign(d.draft,d.index,id,{cards:d.allCards,base:d.base,settings:d.settings}),
  evaluate:(prepared,limits)=>preciseSearch({id:prepared.runnerId,style:d.race.style},null,d.cards,d.owned,d.affinity,{
   ...limits,treeDraft:prepared.treeDraft,rentalRecord:prepared.rentalRecord,race:d.race,output:d.output,
   requiredSkills:d.requiredSkills,parentRequiredSkills:d.parentRequiredSkills,skillCatalog:d.skillCatalog
  }),emit:message=>postMessage(message)
 }));}catch(error){postMessage({kind:'batch-error',error:error.message});}
};
