import fs from 'node:fs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const catalog=read('dist/data/catalog.json'),ko=read('dist/data/ko.json');
const gt=new Map(read('data/raw/gametora/support-cards.json').map(c=>[String(c.support_id),c]));
const metrics=[['skillPt',30,'스킬 Pt 보너스','기본 보너스'],['hintLevel',17,'힌트 Lv 증가','Lv'],['hintRate',18,'힌트 발생률 증가','% 증가 효과'],['race',15,'레이스 보너스','%'],['training',8,'트레이닝 효과','%'],['friendship',1,'우정 보너스','%'],['motivation',2,'의욕 효과','%'],['specialty',19,'특기율 증가','효과 수치 (배치 확률 아님)'],['bond',14,'초기 우정도','게이지'],['initialPt',32,'초기 스킬 Pt','Pt']].map(([key,type,label,unit])=>({key,type,label,unit}));
const cards=[],audit={catalogCards:catalog.supports.length,missing:[],invalidTables:[],uniqueLevelDifferences:[],ptEventCards:0};
for(const item of catalog.supports){
 const id=String(item.id),path=`dist/data/supports/${id}.json`,raw=fs.existsSync(path)?read(path):null,g=gt.get(id);
 const complete=Array.isArray(raw?.tables)&&raw.tables.length>0&&raw.tables.every(t=>t.values?.length===50&&t.values.every(Number.isFinite));
 if(!raw)audit.missing.push(id);else if(!complete)audit.invalidTables.push(id);
 const effects=Object.fromEntries(metrics.map(m=>{const t=raw?.tables?.find(t=>t.type===m.type);return [m.key,{type:m.type,unit:m.unit,activeLevel:t?.activeLv??null,status:t?'listed':complete?'absent':'missing',values:Array.from({length:50},(_,i)=>t?(Number.isFinite(t.values?.[i])?t.values[i]:null):complete?0:null)}]}));
 const u=raw?.uniqueEffect&&typeof raw.uniqueEffect==='object'?raw.uniqueEffect:null;
 if(u&&g?.unique&&u.lv!==g.unique.level)audit.uniqueLevelDifferences.push(id);
 const eventPt=[];
 for(const e of raw?.events||[])for(const choice of e.choices||[])for(const result of choice.results||[]){const pt=(result.effects||[]).filter(x=>x.type===301);if(pt.length)eventPt.push({eventId:e.id,title:e.title,choiceId:choice.id,choice:choice.text,resultId:result.id,pattern:result.pattern,probability:result.probability??null,pt:pt.map(x=>({value:x.val,unit:'Pt',sourceType:x.type})),otherEffects:(result.effects||[]).filter(x=>x.type!==301).map(x=>({type:x.type,value:x.val,skillId:x.skillId??null})),conditionStatus:'선택지/분기별 원본 · 발생률/연속 이벤트 완주 미확인 · 단순 합산 금지'});}
 if(eventPt.length)audit.ptEventCards++;
 cards.push({id,name:ko.supports[id]?.name??raw?.name??id,title:ko.supports[id]?.title??raw?.title??'',rarity:item.rarity,type:item.command,maxLevel:({1:40,2:45,3:50})[item.rarity],ownedLevel:null,ownedLimitBreak:null,effects,
 unique:u?{description:u.description,effects:u.effects,sourceLevel:u.lv,sourceLevelSemantics:'원본 lv 필드 의미 미확인; 해금 레벨로 단정하지 않음',secondaryRaw:g?.unique??null,comparisonSourceLevel:g?.unique?.level??null,levelConflict:Boolean(g?.unique&&u.lv!==g.unique.level),aggregation:'never-auto-add',conditionStatus:'원문 보존 · 조건/해금 확인 필요'}:raw?.uniqueEffect==='$undefined'?{status:'none'}:null,
 eventPt:raw?eventPt:null,sourceTables:raw?.tables??null,sourceEffects:g?.effects??null,
 provenance:{source:`${catalog.source}/supports/${id}`,secondary:g?`https://gametora.com/ko/umamusume/supports/${g.url_name}`:null,local:path,checkedAt:'2026-10-26',collectedAt:catalog.collectedAt,region:'일본 원본 · 한섭 효과 개별 검증 미완료',eventPtType:'301; 원본 이벤트 효과 코드 보존'}});
}
const output={schemaVersion:1,checkedAt:'2026-10-26',notes:['총 육성 스킬 Pt 예측 데이터가 아님','values[0]은 Lv1. 등급 최대 레벨 초과 값은 사용 금지','0=완전한 기본 효과표에 해당 효과 없음 또는 해당 레벨 값 0; null=자료 없음','SSR 보유 돌파/레벨 미입력; 비교 레벨은 가정이며 보유 성능 아님','고유효과와 이벤트 Pt는 기본 효과에 합산하지 않음'],metrics,audit,cards};
fs.writeFileSync('dist/data/support-performance.json',JSON.stringify(output));
fs.writeFileSync('dist/data/support-performance-audit.json',JSON.stringify(audit,null,2));
console.log(JSON.stringify({...audit,uniqueLevelDifferences:audit.uniqueLevelDifferences.length}));
