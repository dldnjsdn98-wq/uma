let loading;
export async function readPurchasePhotos(files,onProgress=()=>{}){
 const base=new URL('./vendor/factor-ocr/',import.meta.url).href;
 if(!globalThis.Tesseract){loading??=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=base+'tesseract.min.js';s.onload=resolve;s.onerror=()=>{loading=null;reject(Error('로컬 OCR 파일을 불러오지 못했습니다.'));};document.head.append(s);});await loading;}
 const worker=await globalThis.Tesseract.createWorker('kor',1,{workerPath:base+'worker.min.js',corePath:base,langPath:base,gzip:false,workerBlobURL:false,logger:m=>onProgress(m.status+' '+Math.round((m.progress||0)*100)+'%')});
 try{await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});const texts=[];for(let i=0;i<files.length;i++){onProgress(`사진 ${i+1}/${files.length} 인식 중`);const {data}=await worker.recognize(files[i]);texts.push(data.text);}return texts;}finally{await worker.terminate();}
}
