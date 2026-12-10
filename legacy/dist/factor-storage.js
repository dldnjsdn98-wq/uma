import {validateFactorState,validFactorCrop} from './factor-engine.js';
export const DRAFT_KEY='factor-current-draft';
export const OPEN_DRAFT_KEY='factor-open-draft';
export function newFactorDraft(id=crypto.randomUUID(),name='새 개체'){
 return {draft:{id,name,complete:false,factors:[]},files:[],composite:null,crop:{top:0,bottom:0,left:0,right:0},columns:2};
}
export function resetFactorDraft(snapshot,createId=()=>crypto.randomUUID()){return newFactorDraft(createId(),'새 개체');}
export function recognitionMedia(snapshot){return snapshot.composite?[snapshot.composite.file]:snapshot.files;}
export function returnFromReceipt(payload,createId=()=>crypto.randomUUID()){
 const s=payload.context?.snapshot?structuredClone(payload.context.snapshot):newFactorDraft(createId(),'영수증에서 가져온 개체');
 s.files=payload.files;s.composite=payload.composite||null;
 if(payload.crops)s.receiptCrops=payload.crops;
 return s;
}
async function encodeFile(file){
 const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length>48000000)throw Error('사진 한 장이 48MB를 넘습니다. 사진 제외 JSON으로 저장하거나 원본 크기를 줄이세요.');let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return {name:file.name||'사진.png',type:file.type,data:btoa(binary)};
}
function decodeFile(file){
 if(!file||typeof file.name!=='string'||file.name.length>300||!['image/png','image/jpeg','image/webp','image/gif','image/bmp'].includes(file.type)||typeof file.data!=='string'||file.data.length>64000000||!/^[A-Za-z0-9+/]*={0,2}$/.test(file.data)||file.data.length%4)throw Error('사진 백업 형식이 올바르지 않습니다.');
 const binary=atob(file.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));return new File([bytes],file.name,{type:file.type});
}
export async function exportFactorData(model,read,{includePhotos=true}={}){
 if(!validateFactorState(model))throw Error('평가 데이터 형식 오류');
 const media=[];
 if(includePhotos)for(const individual of model.individuals){const files=await read('factor-images:'+individual.id)||[],composite=await read('factor-composite:'+individual.id);media.push({id:individual.id,files:await Promise.all(files.map(encodeFile)),composite:composite?{...composite,file:await encodeFile(composite.file)}:null});}
 return {kind:'factor-evaluation-backup',version:1,createdAt:new Date().toISOString(),includesPhotos:includePhotos,model:structuredClone(model),media};
}
// Imported records always get new IDs; unrelated owned data and existing records
// are never replaced by the factor-only importer.
export function importFactorData(data,createId=()=>crypto.randomUUID()){
 if(!data||data.kind!=='factor-evaluation-backup'||data.version!==1||!data.model||!validateFactorState(data.model)||typeof data.includesPhotos!=='boolean'||!Array.isArray(data.media)||data.media.length>200)throw Error('지원하지 않는 평가 백업입니다.');
 const mediaById=new Map();for(const m of data.media){if(!m||typeof m.id!=='string'||mediaById.has(m.id)||!data.model.individuals.some(i=>i.id===m.id)||!Array.isArray(m.files)||m.files.length>10)throw Error('사진 연결 데이터 오류');mediaById.set(m.id,m);}
 if(data.includesPhotos&&mediaById.size!==data.model.individuals.length||!data.includesPhotos&&mediaById.size)throw Error('사진 포함 범위가 일치하지 않습니다.');
 const model=structuredClone(data.model),media=[];
 for(const record of model.individuals){const oldId=record.id;record.id=createId();const m=mediaById.get(oldId);if(!m)continue;const composite=m.composite?{...m.composite,file:decodeFile(m.composite.file)}:null;
  if(composite&&!validFactorCrop(composite.crop))throw Error('합성 사진 영역 오류');
  media.push({id:record.id,files:m.files.map(decodeFile),composite});
 }
 if(new Set(model.individuals.map(i=>i.id)).size!==model.individuals.length)throw Error('가져온 개체 ID 충돌');
 return {model,media};
}
