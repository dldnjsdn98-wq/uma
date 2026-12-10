import fs from 'node:fs';
const base='https://xn--gck1f423k.xn--1bvt37a.tools',courseId=10906,outDir='data/raw/utools/performance';fs.mkdirSync(outDir,{recursive:true});
function parse(html){const text=[...html.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)].flatMap(m=>{try{return [JSON.parse(m[1])[1]]}catch{return []}}).filter(x=>typeof x==='string').join('');return text.split('\n').flatMap(line=>{try{return [JSON.parse(line.slice(line.indexOf(':')+1))]}catch{return []}});}
function nodes(records){const all=[];function walk(x){if(!x||typeof x!=='object')return;all.push(x);for(const v of Object.values(x))if(typeof v==='object')walk(v);}records.forEach(walk);return all;}
const rows=[],coverage=[];
for(const [style,slug]of [[1,'runner'],[2,'leader'],[3,'betweener'],[4,'chaser']]){
 const url=`${base}/race/courses/${courseId}/effects/${slug}`,response=await fetch(url);if(!response.ok)throw Error(url+' '+response.status);const html=await response.text();fs.writeFileSync(`${outDir}/${courseId}-${slug}.html`,html);
 const all=nodes(parse(html)),root=all.find(x=>x.course&&x.effectData&&x.typeId===slug);
 if(!root||root.course.id!==courseId||root.course.distance!==2200||root.course.raceTrackId!==10009)throw Error('마장 검증 실패: '+slug);
 const skills=all.filter(x=>Array.isArray(x.skills)).flatMap(x=>x.skills).filter(s=>s?.id&&Number.isFinite(s.expectedEffect)),unique=[...new Map(skills.map(s=>[s.id,s])).values()];
 for(const s of unique)rows.push({skillId:String(s.id),courseId,style:String(style),lengths:s.expectedEffect,basePointCost:s.needSkillPoint??null,lowerSkillPointMap:s.lowerSkillIPtMap??null,source:url});
 coverage.push({style:String(style),rows:unique.length,baseline:root.defaultVt});console.log(slug,unique.length);
}
const result={version:1,checkedAt:'2026-10-28',source:base,course:{id:courseId,track:10009,trackName:'한신',distance:2200,ground:1,turn:1},scope:'일본 u-tools의 코스·각질별 기본 가정 참고치. 한섭 스탯·패치·날씨·계절·출전 구성의 완전 일치를 보장하지 않음.',assumptions:{stats:'페이지에 세부 스탯 미제공',season:null,weather:null,condition:null,unit:'마신',aggregation:'개별 스킬 참고값 · 단순 합산 금지'},coverage,rows};
fs.writeFileSync('dist/data/skill-margins.json',JSON.stringify(result));console.log('총',rows.length);
