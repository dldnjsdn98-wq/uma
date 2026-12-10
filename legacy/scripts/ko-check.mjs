import fs from 'node:fs';
const read=n=>JSON.parse(fs.readFileSync('data/raw/gametora/'+n+'.json','utf8'));
for(const [file,key]of [['character-cards','card_id'],['support-cards','support_id']]){
const rows=read(file);console.log(file,rows.length,'ko names',rows.filter(x=>x.name_ko).length,'titles',rows.filter(x=>x.title_ko).length,'released',rows.filter(x=>x.release_ko&&x.release_ko<='2026-10-26').length);console.log(rows.filter(x=>x.release_ko&&x.release_ko<='2026-10-26'&&(!x.name_ko||!x.title_ko)).map(x=>x[key]));
}
