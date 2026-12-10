import fs from 'node:fs';
for(const page of ['cards','cards-100101','supports-30321']){
const txt=fs.readFileSync('data/raw/utools/'+page+'.rsc.txt','utf8');
function visit(x,path){if(!x||typeof x!=='object')return;if(Array.isArray(x)&&x.length>20)console.log(page,path,x.length,JSON.stringify(x[0]).slice(0,650));for(const [k,v]of Object.entries(x))if(typeof v==='object')visit(v,path+'.'+k)}
for(const line of txt.split('\n')){try{visit(JSON.parse(line.slice(line.indexOf(':')+1)),'')}catch{}}
}

