import fs from 'node:fs';
let p='dist/app.js',s=fs.readFileSync(p,'utf8').replace('import {grades,requirements,validatePedigree}', 'import {grades,requirements,validatePedigree,startGrade}');
s=s.replace('function planner(){','function basePlanner(){');
s += `
function planner(){
basePlanner();
state.redFactors??=Array.from({length:6},()=>({type:'other',stars:1}));
const nodes=[...$('#content').querySelectorAll('.node')];
nodes.forEach((node,i)=>{if(!i)return;const f=state.redFactors[i-1];const row=document.createElement('div');row.className='toolbar';row.innerHTML='<label>완성 후 남길 적인자 <select data-red-type="'+(i-1)+'"><option value="other">기타 / 미정</option><option value="dirt">더트</option><option value="mile">마일</option></select></label><select aria-label="적인자 별 수" data-red-stars="'+(i-1)+'"><option value="1">1★</option><option value="2">2★</option><option value="3">3★</option></select>';node.append(row);row.querySelector('[data-red-type]').value=f.type;row.querySelector('[data-red-stars]').value=String(f.stars);row.querySelector('[data-red-type]').onchange=async e=>{f.type=e.target.value;await save();planner()};row.querySelector('[data-red-stars]').onchange=async e=>{f.stars=Number(e.target.value);await save();planner()};});
const main=catalog.cards.find(c=>String(c.id)===state.slots[0]);
if(main){const total=key=>state.redFactors.reduce((n,f,i)=>n+(state.slots[i+1]&&f.type===key?f.stars:0),0);const d=startGrade(main.aptitudeDirt,total('dirt')),m=startGrade(main.aptitudeMile,total('mile'));const p=document.createElement('p');p.className=d>=4&&m>=6?'ok':'error';p.textContent='입력한 6칸의 합계: 더트 '+total('dirt')+'★ / 마일 '+total('mile')+'★ → 최종 육성 시작: 더트 '+grades[d]+' / 마일 '+grades[m];nodes[0].append(p);}
const note=document.createElement('p');note.textContent='부모·조부모 자신을 육성할 때의 필요 합계와, 완성 후 자식에게 넘길 적인자는 별개입니다. 증조부모 인자는 이 도식에 입력하지 않으므로 부모·조부모 육성의 실제 충족 여부는 아직 별도 확인이 필요합니다.';$('#validation').append(note);
}
`;
s=s.replace('state={recommendations:next.recommendations,version:1','if(next.redFactors&&(!Array.isArray(next.redFactors)||next.redFactors.length!==6||!next.redFactors.every(f=>[\'other\',\'dirt\',\'mile\'].includes(f.type)&&[1,2,3].includes(f.stars))))throw Error();state={redFactors:next.redFactors,recommendations:next.recommendations,version:1');
fs.writeFileSync(p,s);
