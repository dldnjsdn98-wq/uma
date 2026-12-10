import fs from 'node:fs';
const cat=JSON.parse(fs.readFileSync('dist/data/catalog.json'));
const jobs=[...cat.cards];let count=0,fail=[];
async function worker(){while(jobs.length){const c=jobs.shift();try{const p='dist/assets/cards/'+c.id+'.png';const url='https://static.kouryaku.tools/umamusume/images/cards/'+c.dressId+'/chara_stand.png';const r=await fetch(url);if(!r.ok)throw Error(r.status);fs.writeFileSync(p,Buffer.from(await r.arrayBuffer()));}catch(e){fail.push({id:c.id,error:String(e)})}count++;if(count%50===0)console.log(count);}}
await Promise.all([worker(),worker()]);fs.writeFileSync('data/raw/card-image-result.json',JSON.stringify({count,fail}));console.log('Images',count,'failed',fail.length);
