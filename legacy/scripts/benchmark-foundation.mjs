import fs from 'node:fs';
import {buildLineage,CLASSIC_TARGET} from '../dist/lineage.js';
import {preciseSearch} from '../dist/precise-search.js';
import {foundationFixtures} from '../tests/helpers/foundation-fixtures.mjs';
const rows=[];
for(const f of foundationFixtures()){
 const started=performance.now();
 const result=buildLineage(f.top,f.cards,f.cards.map(c=>c.id),CLASSIC_TARGET,{surface:'turf',distance:2200,style:'2'},'middle',()=>10,null,f.locks);
 rows.push({name:f.name,elapsedMs:performance.now()-started,found:!result.error,error:result.error||null,nodeCount:result.nodes?.length});
}
if(process.argv[3]){
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')),profile=read(process.argv[3]),g=profile.generalPlanner;
 const catalog=read('dist/data/catalog.json'),ko=read('dist/data/ko.json'),cards=catalog.cards.filter(c=>ko.cards[c.id]?.release<='2026-10-28');
 const options={...g,race:{surface:g.surface,distance:g.distance,style:g.style},skillCatalog:read('dist/data/inherited-skills.json').skills,budgetMs:15000};
 const started=performance.now();const result=preciseSearch({id:g.runner,style:g.style},null,cards,profile.ownedCards,read('dist/data/affinity.json'),options);
 rows.push({name:'current-user-profile',elapsedMs:performance.now()-started,found:!!result.alternatives.length,score:result.alternatives[0]?.score.base,scope:result.scope,error:result.error});
}
const report={measuredAt:new Date().toISOString(),runtime:process.version,rows};
console.log(JSON.stringify(report,null,2));
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2));
