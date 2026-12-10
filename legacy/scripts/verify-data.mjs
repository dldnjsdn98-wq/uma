import fs from 'node:fs';
for(const type of ['cards','supports']){
const files=fs.readdirSync('dist/data/'+type).filter(f=>f.endsWith('.json'));
let bad=0;for(const f of files){const obj=JSON.parse(fs.readFileSync('dist/data/'+type+'/'+f));if(String(obj.id)!==f.replace('.json',''))bad++;}
console.log(type,'details',files.length,'images',fs.readdirSync('dist/assets/'+type).length,'id mismatch',bad);
}
