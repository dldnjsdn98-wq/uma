import fs from 'node:fs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const path='dist/data/skills.json',bundle=read(path);
const raw=read('data/raw/gametora/skills.json'),ko=new Map(read('data/raw/gametora/ko-skills.json').map(s=>[String(s.id),s]));
const source=new Map(raw.map(s=>[String(s.id),{...s,...ko.get(String(s.id))}]));
const categories=new Map();
for(const dir of ['cards','supports'])for(const file of fs.readdirSync('dist/data/'+dir)){
 const visit=v=>{if(!v||typeof v!=='object')return;if(v.id!=null&&v.skillCategory!=null)categories.set(String(v.id),v.skillCategory);for(const x of Object.values(v))if(typeof x==='object')visit(x)};
 visit(read('dist/data/'+dir+'/'+file));
}
for(const s of bundle.skills){
 const raw=source.get(s.id),data=raw?{...raw,...raw.loc?.ko}:null;
 s.category=categories.get(s.id)??null;
 s.scenarioEvidence=Array.isArray(data?.sce_e)?data.sce_e:[];
 s.passive=s.category!=null?s.category===0:data?.condition_groups?.some(g=>g.base_time===-1)?true:null;
 s.conditionGroups=data?.condition_groups?.map(g=>({precondition:g.precondition||'',condition:g.condition||''}))||null;
 if(s.conditionGroups)s.conditions=s.conditionGroups.map(g=>[g.precondition,g.condition].filter(Boolean).join('&'));
 s.factorEligible=s.rarity===1&&!s.inherited&&typeof data?.cost==='number'&&data.cost>0;
}
bundle.characters=read('data/raw/gametora/character-cards.json').map(c=>({id:String(c.card_id),characterId:c.char_id,
 innate:(c.skills_innate||[]).map(String),awakening:(c.skills_awakening_ko||c.skills_awakening||[]).map(String),
 event:(c.skills_event_ko||c.skills_event||[]).map(String),unique:(c.skills_unique||[]).map(String),
 evolution:(c.skills_evo_ko||c.skills_evo||[]).map(x=>String(x.new)),awakeningRegionConfirmed:Boolean(c.skills_awakening_ko),evolutionRegionConfirmed:Boolean(c.skills_evo_ko),eventRegionConfirmed:Boolean(c.skills_event_ko)}));
bundle.comparisonSource='Saved GameTora Korean character skills; u-tools explicit skillCategory; event unlocks and scenario availability require verification';
fs.writeFileSync(path,JSON.stringify(bundle));
console.log(`Enriched ${bundle.skills.length} skills and ${bundle.characters.length} outfits`);
