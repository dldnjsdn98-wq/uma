// Download pinned OCR assets once during development. Runtime is same-origin only.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const root='dist/vendor/factor-ocr';
await fs.mkdir(root,{recursive:true});
const assets=[
 ['tesseract.min.js','https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js'],
 ['worker.min.js','https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js'],
 ['TESSERACT-LICENSE','https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/LICENSE.md'],
 ['tesseract.min.js.LICENSE.txt','https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js.LICENSE.txt'],
 ['worker.min.js.LICENSE.txt','https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js.LICENSE.txt'],
 ['CORE-LICENSE','https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0/LICENSE'],
 ['DATA-LICENSE','https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/LICENSE'],
 ...['tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js'].map(n=>[n,'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0/'+n]),
 ...['kor','eng'].map(n=>[n+'.traineddata','https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd/'+n+'.traineddata'])
];
const manifest=[];
for(const [name,url] of assets){const r=await fetch(url);if(!r.ok)throw Error(url+' '+r.status);const data=Buffer.from(await r.arrayBuffer());await fs.writeFile(root+'/'+name,data);manifest.push({name,url,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});console.log(name,data.length);}
await fs.writeFile(root+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
