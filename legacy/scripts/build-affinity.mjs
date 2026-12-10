import fs from 'node:fs';
const rows=JSON.parse(fs.readFileSync('data/raw/gametora/succession_relation.json')),members=JSON.parse(fs.readFileSync('data/raw/gametora/succession_relation_member.json'));
const groups=rows.map(r=>({id:r.relation_type,point:r.relation_point,members:[...new Set(members.filter(m=>m.relation_type===r.relation_type).map(m=>m.chara_id))]}));
const data={source:'https://gametora.com/ko/umamusume/compatibility',checked:'2026-10-26',groups,validation:{relationRows:rows.length,membershipRows:members.length,orphanMemberships:members.filter(m=>!groups.some(g=>g.id===m.relation_type)).length,nonemptyGroups:groups.filter(g=>g.members.length).length,characters:new Set(members.map(m=>m.chara_id)).size}};
if(data.validation.orphanMemberships)throw Error('Unmatched relation membership');
fs.writeFileSync('dist/data/affinity.json',JSON.stringify(data));console.log(data.validation);
