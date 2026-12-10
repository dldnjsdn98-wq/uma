// Local OCR verification only. Inputs and results remain under data/private.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {countGoldStars,countStripStars,factorStarBands,factorNamePixels} from '../dist/factor-recognition.js';
const require=createRequire(import.meta.url);
const sharp=require(path.resolve(path.dirname(process.execPath),'../node_modules/sharp'));
const {createWorker}=require('../data/private/factor-tests/ocr-runtime/node_modules/tesseract.js');
const input=process.argv[2];if(!input)throw Error('Pass a local screenshot path');
const regionArg=process.argv.indexOf('--region'),region=regionArg<0?[98,292,477,189,870]:process.argv[regionArg+1].split(',').map(Number);
if(region.length!==5||region.some(v=>!Number.isInteger(v)||v<0))throw Error('--region left1,left2,top,columnWidth,height');
const outArg=process.argv.indexOf('--out'),output=outArg<0?'real-photo':process.argv[outArg+1];
if(!/^[a-z0-9-]+$/.test(output))throw Error('Invalid output label');
const languageArg=process.argv.indexOf('--language'),language=languageArg<0?'kor':process.argv[languageArg+1];
if(!['kor','kor+eng'].includes(language))throw Error('Invalid OCR language');
const worker=await createWorker(language,1,{langPath:path.resolve('dist/vendor/factor-ocr'),corePath:path.resolve('dist/vendor/factor-ocr/tesseract-core-simd-lstm.wasm.js'),gzip:false,cacheMethod:'none'});
try{
 await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
 const rows=[];
 for(let col=0;col<2;col++){
  const {data,info}=await sharp(input).extract({left:region[col],top:region[2],width:region[3],height:region[4]}).resize({width:region[3]*2}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(process.argv.includes('--cards')){
   await worker.setParameters({tessedit_pageseg_mode:'7'});
   const bands=factorStarBands({data,width:info.width,height:info.height});
   for(const band of bands){const top=Math.max(0,band.top-Math.round(info.width*.13)),height=band.top-top-3;
    if(height<8)continue;
    const pixels=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).extract({left:Math.round(info.width*.12),top,width:Math.round(info.width*.83),height}).raw().toBuffer();
    const p=4*(Math.floor(top+height/2)*info.width+Math.floor(info.width*.9)),bg=[data[p],data[p+1],data[p+2]],whiteText=Math.max(...bg)-Math.min(...bg)>65;
    const out=factorNamePixels({data:pixels,width:Math.round(info.width*.83),height},whiteText);
    const png=await sharp(out.data,{raw:{width:out.width,height,channels:4}}).resize({width:out.width*2}).extend({top:10,bottom:10,left:10,right:10,background:'white'}).png().toBuffer();
    const {data:ocr}=await worker.recognize(png);
    const starTop=Math.max(0,band.top-3),starHeight=Math.min(info.height,band.bottom+3)-starTop,starPixels=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).extract({left:0,top:starTop,width:info.width,height:starHeight}).raw().toBuffer();
    rows.push({col,text:ocr.text.trim(),stars:countStripStars({data:starPixels,width:info.width,height:starHeight}),band});
   }continue;
  }
  const copy=Buffer.from(data);for(let p=0;p<copy.length;p+=4){const r=copy[p],g=copy[p+1],b=copy[p+2];if(r>160&&g>100&&r>b*1.3&&g>b*1.2&&r-g<135)copy.fill(255,p,p+3);}
  const png=await sharp(copy,{raw:{width:info.width,height:info.height,channels:4}}).png().toBuffer();
  const {data:ocr}=await worker.recognize(png,{}, {text:true,blocks:true});
  const lines=(ocr.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[])).sort((a,b)=>a.bbox.y0-b.bbox.y0);
  for(let i=0;i<lines.length;i++){const l=lines[i];if(!/[가-힣A-Za-z]/.test(l.text))continue;const y=Math.max(0,l.bbox.y0-3),next=lines.slice(i+1).find(l=>/[가-힣A-Za-z]/.test(l.text)),height=Math.min(140,(next?.bbox.y0??l.bbox.y1+50)-y,info.height-y);const pixels=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).extract({left:0,top:y,width:info.width,height}).raw().toBuffer();rows.push({col,text:l.text.trim(),stars:countGoldStars({data:pixels,width:info.width,height})});}
 }
 await fs.writeFile('data/private/factor-tests/'+output+'-'+(process.argv.includes('--cards')?'cards':'baseline')+'.json',JSON.stringify(rows,null,2));console.log(JSON.stringify(rows));
}finally{await worker.terminate();}
