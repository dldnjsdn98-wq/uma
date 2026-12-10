import fs from 'node:fs';
const read=n=>JSON.parse(fs.readFileSync('data/raw/gametora/'+n+'.json','utf8'));
const locale={source:'https://gametora.com/ko/umamusume',collectedAt:new Date().toISOString(),cards:{},supports:{},skills:{}};
for(const [file,key,target]of [['character-cards','card_id','cards'],['support-cards','support_id','supports']])for(const row of read(file))locale[target][row[key]]={name:row.name_ko||null,title:row.title_ko||null,release:row.release_ko||null};
for(const row of read('ko-skills')){locale.skills[row.id]={name:row.name_ko||null,description:row.desc_ko||null};if(row.gene_version)locale.skills[row.gene_version.id]={name:row.gene_version.name_ko||row.name_ko||null,description:row.gene_version.desc_ko||null};}
fs.writeFileSync('dist/data/ko.json',JSON.stringify(locale));
console.log('Korean mappings',Object.fromEntries(['cards','supports','skills'].map(k=>[k,Object.keys(locale[k]).length])));
