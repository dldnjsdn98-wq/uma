import fs from 'node:fs';
const p='dist/app.js';let s=fs.readFileSync(p,'utf8');
s=s.replace("rarity='3';","rarity='3',supportType='all';\nconst supportTypes=['스피드','스태미나','파워','근성','지능','친구','그룹'];");
s=s.replace('<select id="rarity">','<select id="supportType" aria-label="서포트 유형"><option value="all">모든 유형</option>${supportTypes.map((n,i)=>`<option value="${i}">${n}</option>`).join(\'\')}</select><select id="rarity" aria-label="서포트 등급">');
s=s.replace("const items=available(type).filter(c=>","const items=available(type).filter(c=>(type!=='supports'||supportType==='all'||String(c.command)===supportType)&&");
s=s.replace("if($('#rarity')){","if($('#supportType')){$('#supportType').value=supportType;$('#supportType').onchange=e=>{supportType=e.target.value;paint()}}if($('#rarity')){");
s=s.replace("${type==='supports'?['','R','SR','SSR'][c.rarity]:'육성'}","${type==='supports'?['','R','SR','SSR'][c.rarity]+' · '+supportTypes[c.command]:'육성'}");
fs.writeFileSync(p,s);
