import fs from 'node:fs';
const read=n=>JSON.parse(fs.readFileSync('data/raw/gametora/'+n+'.json','utf8'));
const base=read('skills'),over=new Map(read('ko-skills').map(s=>[s.id,s]));
const merged=new Map();for(const s of base){const row={...s,...over.get(s.id)};merged.set(row.id,row);if(row.gene_version)merged.set(row.gene_version.id,{...row.gene_version,name_ko:row.gene_version.name_ko||row.name_ko,desc_ko:row.gene_version.desc_ko,inherited:true,parent_skills:[row.id]})}
for(const s of over.values())if(!merged.has(s.id))merged.set(s.id,s);
const flat=a=>Array.isArray(a)?a.flat(Infinity).filter(x=>typeof x==='number').map(String):[];
const rows=[...merged.values()].map(s=>({id:String(s.id),name:s.name_ko||'한국어 명칭 미확인 · '+s.id,localized:Boolean(s.name_ko),description:s.desc_ko||'',rarity:s.rarity,inherited:Boolean(s.inherited),versions:(s.versions||[]).map(String),parents:(s.parent_skills||[]).map(String),conditions:(s.condition_groups||[]).map(g=>[g.precondition,g.condition].filter(Boolean).join('&')),hint:flat((s.loc?.ko||s).sup_hint),event:flat((s.loc?.ko||s).sup_e)}));
const sources=read('support-cards').map(c=>({id:String(c.support_id),characterId:c.char_id,type:c.type,skills:[...new Set([...rows.filter(s=>s.hint.includes(String(c.support_id))||s.event.includes(String(c.support_id))).map(s=>s.id)])]}));
fs.writeFileSync('dist/data/skills.json',JSON.stringify({source:'https://gametora.com/ko/umamusume/skills',collectedAt:new Date().toISOString(),skills:rows,supports:sources}));
console.log('skills',rows.length,'Korean',rows.filter(s=>s.localized).length,'hint/event',rows.filter(s=>s.hint.length||s.event.length).length);
const tracks=read('racetracks');
const cm=read('ko-events-champions-meeting').find(e=>e.id===39);
const banned='혜안|전개 살피기|넋이 나가는 트릭|트릭(앞)|트릭(뒤)|도주 심리전|선행 심리전|선입 심리전|추입 심리전|도주 견제|도주 긴장|도주 주저|선행 견제|선행 긴장|선행 주저|선입 견제|선입 긴장|선입 주저|추입 견제|추입 긴장|추입 주저|뇌쇄술|후방 못박기|앞지르기 금지|스피드 이터|포진|포석|독점력|속박|매혹적인 속삭임|속삭임|스태미나 그리드|스태미나 이터|요술사|눈속임|리스타트|현혹의 교란|교란|사방팔방 째려보기|날카로운 눈빛|뜨거운 시선|시선|사나운 회오리바람|기백을 담아서|흙먼지|압박감|위풍당당|중압감|무너뜨리기|소름 끼치게|당신을・뒤쫓아서|최상이어라|Adventure of 564|Drain for rose|Spooky-Scary-Happy'.split('|');
const events=[{id:'cm39',kind:'cm',name:'11월 챔피언스 미팅 CLASSIC',status:'confirmed',start:'2026-11-13',end:'2026-11-19',trackName:'한신',...cm.race,source:'https://kakaogames.oqupie.com/portals/1576/articles/57861',banned,guide:'https://gall.dcinside.com/mgallery/board/view/?id=umamusu&no=6084775',note:'공식 확정 · 내주로 · 낮 · 디버프 금지'},
{id:'loh12',kind:'loh',name:'다음 리그 오브 히어로스 (예상)',status:'estimated',start:'2026-12-04',end:'2026-12-13',track:10001,trackName:'삿포로',distance:2600,ground:1,turn:1,season:2,weather:null,condition:null,source:'https://www.namu.moe/w/우마무스메 프리티 더비/이벤트/리그 오브 히어로스',banned:[],note:'일섭 과거 조건 기반 예상 · 한섭 공지 미확인 · 날씨/마장 무작위 가정'}];
for(const e of events)e.course=tracks.find(t=>t.id===String(e.track))?.courses.find(c=>c.length===e.distance&&c.terrain===e.ground)||null;
fs.writeFileSync('dist/data/events.json',JSON.stringify({checkedAt:'2026-10-26',events}));

await import('./enrich-recommendation-data.mjs');
