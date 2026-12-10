// Typed envelope preserves files and undefined fields without colliding with user data.
export async function pack(value){
 if(value instanceof Blob){const bytes=new Uint8Array(await value.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return ['blob',value.type,value.name||'',value.lastModified||0,btoa(binary)];}
 if(value===undefined)return ['undefined'];
 if(Array.isArray(value))return ['array',await Promise.all(value.map(pack))];
 if(value&&typeof value==='object')return ['object',await Promise.all(Object.entries(value).map(async([k,v])=>[k,await pack(v)]))];
 return ['value',value];
}
export function unpack(node,depth=0){
 if(depth>100||!Array.isArray(node))throw Error('잘못된 프로필 데이터');
 const [type,value]=node;
 if(type==='undefined')return undefined;
 if(type==='value'&&(value===null||['string','number','boolean'].includes(typeof value)))return value;
 if(type==='array'&&Array.isArray(value))return value.map(v=>unpack(v,depth+1));
 if(type==='object'&&Array.isArray(value)){const out={};for(const pair of value){if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||['__proto__','constructor','prototype'].includes(pair[0]))throw Error('잘못된 필드');out[pair[0]]=unpack(pair[1],depth+1);}return out;}
 if(type==='blob'&&typeof node[1]==='string'&&typeof node[2]==='string'&&typeof node[4]==='string'){const bytes=Uint8Array.from(atob(node[4]),c=>c.charCodeAt(0));return node[2]?new File([bytes],node[2],{type:node[1],lastModified:node[3]}):new Blob([bytes],{type:node[1]});}
 throw Error('지원하지 않는 프로필 데이터');
}
export async function exportProfile(db){
 const records=await new Promise((resolve,reject)=>{const t=db.transaction('state'),s=t.objectStore('state'),keys=s.getAllKeys(),values=s.getAll();t.oncomplete=()=>resolve(keys.result.map((k,i)=>[k,values.result[i]]));t.onabort=()=>reject(t.error);});
 return {kind:'inja-workshop-profile',version:1,createdAt:new Date().toISOString(),records:await pack(records)};
}
export function decodeProfile(data){
 if(data.kind!=='inja-workshop-profile'||data.version!==1)throw Error('지원하지 않는 통합 프로필');
 const records=unpack(data.records);if(!Array.isArray(records)||records.length>10000||records.some(r=>!Array.isArray(r)||r.length!==2||typeof r[0]!=='string')||new Set(records.map(r=>r[0])).size!==records.length)throw Error('잘못된 저장 목록');
 const p=records.find(r=>r[0]==='profile')?.[1];
 if(!p||p.version!==1||!['ownedCards','ownedSupports','slots','mandatory','deck'].every(k=>Array.isArray(p[k])&&p[k].every(x=>typeof x==='string'))||p.slots.length!==7||p.deck.length!==6)throw Error('잘못된 보유 프로필');
 return records;
}
export function replaceProfile(db,records){
 return new Promise((resolve,reject)=>{const t=db.transaction('state','readwrite'),s=t.objectStore('state');t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error('복원 실패'));try{s.clear();for(const [key,value]of records)s.put(value,key);}catch(e){t.abort();reject(e);}});
}
