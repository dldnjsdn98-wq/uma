import {orderScreens} from './receipt-matcher.js';
import {parseText} from './factor-engine.js';
let loading;
export function detectIndividualPanels({data,width,height}){
 const gaps=[];let start=-1;
 for(let x=0;x<=width;x++){let white=0;if(x<width)for(let y=0;y<height;y++){const p=(y*width+x)*4;if(data[p]>=250&&data[p+1]>=250&&data[p+2]>=250)white++;}
  if(x<width&&white/height>=.97){if(start<0)start=x;}else if(start>=0){if(x-start>=Math.max(6,width*.007))gaps.push([start,x]);start=-1;}}
 let left=0;const panels=[];for(const [a,b] of [...gaps,[width,width]]){if(a-left>=Math.max(90,width*.12))panels.push({left,right:a});left=b;}
 // Each individual panel must itself contain TWO star columns. A normal
 // two-column factor list must not become two individuals after upscaling.
 const twoColumns=panel=>[.16,.66].every(ratio=>{let bands=0,active=false,gap=0;const w=panel.right-panel.left;for(let y=0;y<height;y++){let gold=0;for(let x=Math.floor(panel.left+w*ratio);x<panel.left+w*(ratio+.18);x++){const p=(y*width+x)*4,r=data[p],g=data[p+1],b=data[p+2];if(r>180&&g>100&&r>g+10&&r-b>70&&g-b>35)gold++;}if(gold>=3){if(!active)bands++;active=true;gap=0;}else if(++gap>2)active=false;}return bands>=3;});
 return panels.length>=2&&panels.every(twoColumns)?panels:[];
}
async function loadOCR(){
 if(globalThis.Tesseract)return globalThis.Tesseract;
 if(!loading)loading=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=new URL('./vendor/factor-ocr/tesseract.min.js',import.meta.url).href;s.onload=()=>resolve(globalThis.Tesseract);s.onerror=()=>{loading=null;s.remove();reject(Error('로컬 OCR 파일을 불러오지 못했습니다.'));};document.head.append(s);});
 return loading;
}
export function cropImage(bitmap,crop,width=1000){
 const x=Math.round(bitmap.width*crop.left/100),y=Math.round(bitmap.height*crop.top/100),w=Math.round(bitmap.width*(100-crop.left-crop.right)/100),h=Math.round(bitmap.height*(100-crop.top-crop.bottom)/100);
 if(w<60||h<60)throw Error('자르기 후 목록 영역이 너무 작습니다.');
 const scale=Math.min(width/w,2,12000/h);const canvas=document.createElement('canvas');canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);canvas.getContext('2d').drawImage(bitmap,x,y,w,h,0,0,canvas.width,canvas.height);return canvas;
}
function grayscale(canvas){const c=document.createElement('canvas');c.width=320;c.height=Math.round(canvas.height*320/canvas.width);const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,c.width,c.height);const rgba=ctx.getImageData(0,0,c.width,c.height).data,data=new Uint8Array(c.width*c.height);for(let i=0;i<data.length;i++)data[i]=Math.round(rgba[i*4]*.299+rgba[i*4+1]*.587+rgba[i*4+2]*.114);return {width:c.width,height:c.height,data};}
export function joinFactorScreens(canvases){
 if(canvases.length===1)return {canvas:canvases[0],message:'단일 사진 · 겹침 검사 없음'};
 const samples=canvases.map(grayscale),ordered=orderScreens(samples);
 if(!ordered.ok)return {canvas:null,message:ordered.reason+' 사진별로 인식하며 같은 개체 안에서 이름 중복을 검사합니다. 경계 누락을 확인하세요.'};
 const width=1000,parts=ordered.order.map((idx,i)=>{const c=canvases[idx],cut=i?ordered.matches[i-1].overlap*c.height/samples[idx].height:0;return {c,cut,height:Math.round((c.height-cut)*width/c.width)};});
 const height=parts.reduce((n,p)=>n+p.height,0);if(height>16000)return {canvas:null,message:'연결 이미지가 너무 길어 사진별로 인식합니다.'};
 const out=document.createElement('canvas');out.width=width;out.height=height;let y=0;for(const p of parts){out.getContext('2d').drawImage(p.c,0,p.cut,p.c.width,p.c.height-p.cut,0,y,width,p.height);y+=p.height;}
 return {canvas:out,message:`기존 겹침 검사 사용 · ${parts.length}장 연결 · 동일 사진 ${ordered.duplicates.length}장 제외. 경계 확인 필요`};
}
// Count yellow connected components in a row crop. Never treat this as verified OCR.
export function countGoldStars({data,width,height}){
 const mask=new Uint8Array(width*height);for(let i=0;i<mask.length;i++){const r=data[i*4],g=data[i*4+1],b=data[i*4+2];mask[i]=r>160&&g>100&&r>b*1.3&&g>b*1.2&&r-g<135?1:0;}
 const candidates=[];for(let i=0;i<mask.length;i++){if(!mask[i])continue;const stack=[i];mask[i]=0;let count=0,x0=width,x1=0,y0=height,y1=0;while(stack.length){const n=stack.pop(),x=n%width,y=Math.floor(n/width);count++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(const k of [x>0?n-1:-1,x+1<width?n+1:-1,n-width,n+width])if(k>=0&&k<mask.length&&mask[k]){mask[k]=0;stack.push(k);}}
  const w=x1-x0+1,h=y1-y0+1;if(w>=6&&h>=6&&w<=height*1.1&&h<=height*.9&&w/h>.55&&w/h<1.8&&count/(w*h)>.2)candidates.push({x:x0,y:y0,w,h});
 }
 if(candidates.length<1||candidates.length>3)return null;
 const first=candidates[0];if(candidates.some(c=>Math.abs(c.y-first.y)>first.h*.4||Math.abs(c.h-first.h)>first.h*.4))return null;
 return candidates.length;
}
// Factor cards have a centered star strip under their name. Skill icons at the
// left edge and broad gold skill-card backgrounds are not star strips.
export function factorStarBands({data,width,height}){
 const bands=[];let start=-1,last=-1;
 for(let y=0;y<height;y++){
  let n=0;for(let x=Math.floor(width*.32);x<width*.68;x++){const p=(y*width+x)*4,r=data[p],g=data[p+1],b=data[p+2];if(r>180&&g>100&&r>g+10&&r-b>70&&g-b>35)n++;}
  if(n>=3){if(start<0)start=y;last=y;}
  if(start>=0&&(y-last>2||y===height-1)){const h=last-start+1;if(h>=Math.max(5,width*.018)&&h<width*.14)bands.push({top:start,bottom:last+1});start=-1;}
 }
 return bands;
}
export function countStripStars({data,width,height}){
 const runs=[];let start=-1;
 const end=Math.ceil(width*.8);
 for(let x=Math.floor(width*.25);x<=end;x++){let n=0;if(x<end)for(let y=0;y<height;y++){const p=(y*width+x)*4,r=data[p],g=data[p+1],b=data[p+2];if(r>180&&g>100&&r>g+10&&r-b>70&&g-b>35)n++;}
  if(n>=2){if(start<0)start=x;}else if(start>=0){if(x-start>=4)runs.push(x-start);start=-1;}}
 return runs.length>=1&&runs.length<=3&&runs.every(w=>w<width*.17)?runs.length:null;
}
export function factorNamePixels({data,width,height},whiteText=false){
 const out=new Uint8ClampedArray(data.length);for(let p=0;p<data.length;p+=4){const r=data[p],g=data[p+1],b=data[p+2];const ink=whiteText?(r>225&&g>225&&b>225):(r<205&&g<155&&b<145&&r>g*1.15);out[p]=out[p+1]=out[p+2]=ink?0:255;out[p+3]=255;}
 return {data:out,width,height};
}
export function detectFactorColor([r,g,b]){
 if(b>r+25&&g>r+10)return '청인자';
 if(r>g+25&&b>g+5)return '적인자';
 if(g>r+10&&g>b+35)return '녹인자';
 return null;
}
export async function recognizeFactorImages(canvases,{columns=1,onProgress=()=>{},signal,strictPanels=false}={}){
 if(strictPanels)for(const canvas of canvases){const panels=detectIndividualPanels(canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height));if(panels.length>1)throw Error(`가로로 나뉜 목록 ${panels.length}개가 감지되었습니다. 개체 하나의 인자 목록만 잘라 등록하세요.`);}
 const T=await loadOCR(),base=new URL('./vendor/factor-ocr/',import.meta.url).href;
 const worker=await T.createWorker('kor',1,{workerPath:base+'worker.min.js',corePath:base,langPath:base,gzip:false,workerBlobURL:false,logger:m=>onProgress(m.status+' '+Math.round((m.progress||0)*100)+'%')});
 const abort=()=>worker.terminate();signal?.addEventListener('abort',abort,{once:true});
 try{if(signal?.aborted)throw Error('인식을 취소했습니다.');await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});const rows=[],raw=[];
  for(let image=0;image<canvases.length;image++)for(let col=0;col<columns;col++){
   if(signal?.aborted)throw Error('인식을 취소했습니다.');const src=canvases[image],c=document.createElement('canvas');c.width=Math.floor(src.width/columns);c.height=src.height;c.getContext('2d').drawImage(src,col*c.width,0,c.width,c.height,0,0,c.width,c.height);
   const ctx=c.getContext('2d',{willReadFrequently:true}),original=ctx.getImageData(0,0,c.width,c.height),bands=factorStarBands(original);
   if(columns===2&&!bands.length){raw.push(`사진 ${image+1} ${col+1}열: 별 영역 없음 · 습득 스킬 또는 영역 확인 필요`);continue;}
   if(columns===2&&bands.length>=3){
    await worker.setParameters({tessedit_pageseg_mode:'7'});
    for(const [rowIndex,band] of bands.entries()){
     if(signal?.aborted)throw Error('인식을 취소했습니다.');
     const y=Math.max(0,band.top-Math.round(c.width*.13)),h=band.top-y-3;if(h<8)continue;
     const x=Math.round(c.width*.12),w=Math.round(c.width*.83),pixels=ctx.getImageData(x,y,w,h);
     // Inspect the card background away from the icon and lettering.
     const bg=ctx.getImageData(Math.round(c.width*.9),y+Math.floor(h/2),1,1).data;
     const whiteText=Math.max(...bg.slice(0,3))-Math.min(...bg.slice(0,3))>65;
     const prepared=factorNamePixels(pixels,whiteText),small=document.createElement('canvas');small.width=w;small.height=h;small.getContext('2d').putImageData(new ImageData(prepared.data,w,h),0,0);
     const textCanvas=document.createElement('canvas');textCanvas.width=w*2+20;textCanvas.height=h*2+20;const tc=textCanvas.getContext('2d');tc.fillStyle='white';tc.fillRect(0,0,textCanvas.width,textCanvas.height);tc.drawImage(small,10,10,w*2,h*2);
     const {data}=await worker.recognize(textCanvas);const text=data.text.trim();raw.push(text);
     const starTop=Math.max(0,band.top-3),starHeight=Math.min(c.height,band.bottom+3)-starTop,stars=countStripStars(ctx.getImageData(0,starTop,c.width,starHeight));
     rows.push({id:crypto.randomUUID(),name:text||'이름 미인식',stars,reviewed:false,confidence:data.confidence,raw:text,sources:[`사진 ${image+1} · ${col+1}열`],position:{image,column:col,row:rowIndex},colorCategory:detectFactorColor(bg),starMethod:'카드 별 영역 색상 후보'});
    }
    await worker.setParameters({tessedit_pageseg_mode:'11'});continue;
   }
   // Gold star icons are not letters. Mask them for text OCR, count on original pixels.
   const textCanvas=document.createElement('canvas');textCanvas.width=c.width;textCanvas.height=c.height;
   const tc=textCanvas.getContext('2d',{willReadFrequently:true}),pixels=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height);
   for(let p=0;p<pixels.data.length;p+=4){const r=pixels.data[p],g=pixels.data[p+1],b=pixels.data[p+2];if(r>160&&g>100&&r>b*1.3&&g>b*1.2&&r-g<135){pixels.data[p]=255;pixels.data[p+1]=255;pixels.data[p+2]=255;}}
   tc.putImageData(pixels,0,0);
   const {data}=await worker.recognize(textCanvas,{}, {text:true,blocks:true});raw.push(data.text);
   const lines=(data.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[])).sort((a,b)=>a.bbox.y0-b.bbox.y0);
   for(let i=0;i<lines.length;i++){const line=lines[i],text=line.text.trim();if(!/[가-힣A-Za-z]/.test(text))continue;
    const parsed=parseText(text,{source:`사진 ${image+1} · ${col+1}열`})[0];if(!parsed)continue;
    const y0=Math.max(0,line.bbox.y0-3),next=lines.slice(i+1).find(l=>/[가-힣A-Za-z]/.test(l.text));const y1=Math.min(c.height,next?.bbox.y0??line.bbox.y1+Math.max(35,(line.bbox.y1-line.bbox.y0)*2));
    const h=Math.max(1,Math.min(y1-y0,140)),gold=countGoldStars(c.getContext('2d',{willReadFrequently:true}).getImageData(0,y0,c.width,h));
    const conflict=parsed.stars&&gold&&parsed.stars!==gold;rows.push({...parsed,id:crypto.randomUUID(),stars:conflict?null:parsed.stars||gold,reviewed:false,confidence:line.confidence,raw:text,starMethod:gold?'색상 후보':'OCR 문자',...(conflict?{conflict:true,variants:[parsed.stars,gold]}:{})});
   }
  }
  if(!rows.some(r=>r.stars!==null))throw Error('별 수가 표시된 인자 목록을 찾지 못했습니다. 습득 스킬 화면은 인자로 등록할 수 없습니다. 계승 탭의 인자 목록을 잘라 입력하세요.');
  return {rows,raw:raw.join('\n\n')};
 }finally{signal?.removeEventListener('abort',abort);await worker.terminate();}
}
