import {originalFactorCrop} from './factor-photo-layout.js';
import {checkSequencePair,matchOverlap,orderScreens} from './receipt-matcher.js';
let entries=[],activeRoot,notify=()=>{};
let transferContext=null,handlers={};const workspaces=new Map();let workspaceKey='standalone';
export async function setReceiptTransfer(context){
 workspaces.set(workspaceKey,{entries,context:transferContext});
 workspaceKey=context.snapshot.draft.id;const old=workspaces.get(workspaceKey);if(old&&old.entries!==entries)old.entries.forEach(e=>e.bitmap.close());
 entries=[];transferContext=context;await addReceiptFiles(context.snapshot.files);
 if(entries.length!==context.snapshot.files.length)throw Error('영수증으로 전달할 사진을 일부 읽지 못했습니다. 평가 원본은 저장되어 있습니다.');
 entries.forEach((e,i)=>Object.assign(e,context.snapshot.receiptCrops?.[i]||context.snapshot.crop));
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function addReceiptFiles(files){for(const f of files){if(!f.type.startsWith('image/'))continue;try{const bitmap=await createImageBitmap(f);const probe=document.createElement('canvas');probe.width=1;probe.height=1;const pc=probe.getContext('2d');pc.drawImage(bitmap,bitmap.width*.5,bitmap.height*.14,1,1,0,0,1,1);const color=pc.getImageData(0,0,1,1).data;const preset=Math.abs(bitmap.height/bitmap.width-2340/1080)<.01&&color[1]>color[0]*1.15&&color[1]>color[2]*1.5;
 entries.push({bitmap,file:f,name:f.name||'붙여넣은 이미지',top:preset?1140/2340*100:0,bottom:preset?422/2340*100:0,left:preset?30/1080*100:0,right:preset?45/1080*100:0});}catch{notify('읽을 수 없는 이미지입니다.')}}if(activeRoot&&document.body.dataset.view==='receipts')paint();}
export function renderReceipts(root,say,options={}){activeRoot=root;notify=say;handlers=options;paint();}
function sample(e,width=640){
 const sy=Math.round(e.bitmap.height*e.top/100),sh=Math.round(e.bitmap.height*(100-e.top-e.bottom)/100);
 if(sh<100)throw Error('목록 영역이 너무 작습니다. 자르기 비율을 조절하세요.');
 const sx=Math.round(e.bitmap.width*e.left/100),sw=Math.round(e.bitmap.width*(100-e.left-e.right)/100);
 if(sw<100)throw Error('목록 너비가 너무 작습니다.');
 const c=document.createElement('canvas');c.width=width;c.height=Math.round(sh*width/sw);
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(e.bitmap,sx,sy,sw,sh,0,0,c.width,c.height);
 const rgba=ctx.getImageData(0,0,c.width,c.height).data,data=new Uint8Array(c.width*c.height);
 for(let i=0;i<data.length;i++)data[i]=Math.round(rgba[i*4]*.299+rgba[i*4+1]*.587+rgba[i*4+2]*.114);
 return {width:c.width,height:c.height,data,sy,sh,sx,sw};
}
function paint(){
 if(!activeRoot||document.body.dataset.view!=='receipts')return;
 const root=activeRoot;root.innerHTML=`<div class="panel"><h2>영수증 이어붙이기</h2><p>${transferContext?`평가 개체: <strong>${esc(transferContext.snapshot.draft.name)}</strong> · 원본 연결 유지`:"독립 영수증 작업 · 평가로 보내면 새 개체로 작성합니다."}</p><button id="receipt-new">새 영수증 작업</button><p>같은 목록을 아래로 스크롤하며 촬영한 사진을 순서와 상관없이 추가하세요. 공통 내용으로 위→아래 순서를 자동으로 찾습니다. 앞 사진의 아래 내용이 다음 사진의 위쪽에 <strong>20~60% 겹치도록</strong> 촬영하면 좋습니다. 목록 크기와 화면 배율은 동일해야 합니다.</p><p>위·아래·좌우 자르기로 고정 제목, 버튼, 캐릭터 정보 등을 제외하고 <strong>스크롤되는 목록만</strong> 남겨 주세요. 공통 내용이 없거나 불확실하면 연결과 저장을 차단합니다. 이 기능은 글자를 읽는 OCR이 아니며, 실제 사진에서도 검출에 실패할 수 있습니다.</p><p>이미지는 기기 안에서 처리합니다. 작업 목록은 새로고침하면 초기화됩니다. Ctrl+V로도 추가할 수 있습니다.</p><button id="receipt-factor-preset">원본 계승 인자 목록 영역 적용</button><button id="receipt-skill-preset">상세 스킬 목록 영역 적용 (1080×2340 기준)</button><p>습득 스킬 목록과 계승 인자 목록을 구분하세요. 연결 결과는 보유 인자로 자동 등록하지 않습니다.</p><input id="receipt-files" type="file" accept="image/*" multiple><div id="receipt-items">${entries.map((e,i)=>`<div class="receipt-item"><canvas data-thumb="${i}"></canvas><div><strong>${i+1}. ${esc(e.name)}</strong><p><label>위 자르기 (%) <input type="number" min="0" max="90" value="${e.top}" data-top="${i}"></label> <label>아래 자르기 (%) <input type="number" min="0" max="90" value="${e.bottom}" data-bottom="${i}"></label> <label>왼쪽 (%) <input type="number" min="0" max="90" step="0.01" value="${e.left}" data-left="${i}"></label> <label>오른쪽 (%) <input type="number" min="0" max="90" step="0.01" value="${e.right}" data-right="${i}"></label></p><button data-up="${i}" ${i===0?'disabled':''}>앞으로</button> <button data-down="${i}" ${i===entries.length-1?'disabled':''}>뒤로</button> <button data-remove="${i}">목록에서 빼기</button></div></div>`).join('')}</div><p><label><input id="receipt-region-confirm" type="checkbox"> 모든 사진에서 고정 UI를 제외하고 스크롤 목록만 남겼습니다.</label></p><div class="toolbar"><button id="receipt-preview">겹침 검사 후 이어붙이기</button><button id="receipt-save" disabled>PNG 저장</button><button id="receipt-to-factor" disabled>합친 사진을 자동평가로 보내기</button>${transferContext?'<button id="receipt-back-factor">합치기 전 평가로 돌아가기</button>':''}</div><p id="receipt-status" role="status"></p><canvas id="receipt-output" style="max-width:100%;height:auto"></canvas></div>`;
 const output=root.querySelector('#receipt-output'),status=root.querySelector('#receipt-status'),save=root.querySelector('#receipt-save');
 const send=root.querySelector('#receipt-to-factor');let resultCrop=null;
 const returnToEvaluation=async(composite=null)=>{if(!handlers.onEvaluate)return;await handlers.onEvaluate({context:transferContext,files:entries.map(e=>e.file),crops:entries.map(({top,bottom,left,right})=>({top,bottom,left,right})),composite});};
 root.querySelector('#receipt-back-factor')?.addEventListener('click',()=>returnToEvaluation().catch(e=>notify(e.message)));
 root.querySelector('#receipt-new').onclick=()=>{workspaces.set(workspaceKey,{entries,context:transferContext});workspaceKey='standalone';entries=[];transferContext=null;paint();};
 const invalidate=()=>{send.disabled=true;resultCrop=null;save.disabled=true;output.width=0;output.height=0;status.textContent='영역 또는 순서를 바꾸면 다시 검사하세요.'};invalidate();
 const thumb=i=>{const c=root.querySelector(`[data-thumb="${i}"]`),e=entries[i];c.width=150;c.height=Math.round(e.bitmap.height/e.bitmap.width*150);const ctx=c.getContext('2d');ctx.drawImage(e.bitmap,0,0,c.width,c.height);ctx.fillStyle='rgba(220,30,30,.5)';ctx.fillRect(0,0,c.width,c.height*e.top/100);ctx.fillRect(0,c.height*(1-e.bottom/100),c.width,c.height*e.bottom/100);ctx.fillRect(0,0,c.width*e.left/100,c.height);ctx.fillRect(c.width*(1-e.right/100),0,c.width*e.right/100,c.height)};
 entries.forEach((_,i)=>thumb(i));
 root.querySelector('#receipt-files').onchange=e=>addReceiptFiles([...e.target.files]);
 root.querySelector('#receipt-region-confirm').onchange=invalidate;
 root.querySelector('#receipt-factor-preset').onclick=()=>{for(const e of entries)Object.assign(e,originalFactorCrop());paint();};root.querySelector('#receipt-skill-preset').onclick=()=>{for(const e of entries){e.top=1140/2340*100;e.bottom=(2340-1918)/2340*100;e.left=30/1080*100;e.right=45/1080*100;}paint()};
 for(const key of ['top','bottom','left','right'])root.querySelectorAll('[data-'+key+']').forEach(el=>el.oninput=()=>{const i=Number(el.dataset[key]);entries[i][key]=Math.max(0,Math.min(90,Number(el.value)||0));root.querySelector('#receipt-region-confirm').checked=false;invalidate();thumb(i)});
 for(const [key,delta]of [['up',-1],['down',1]])root.querySelectorAll('[data-'+key+']').forEach(el=>el.onclick=()=>{const i=Number(el.dataset[key]);[entries[i],entries[i+delta]]=[entries[i+delta],entries[i]];paint()});
 root.querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>{entries.splice(Number(el.dataset.remove),1)[0].bitmap.close();paint()});
 root.querySelector('#receipt-preview').onclick=()=>{invalidate();try{
  if(entries.length<2)throw Error('연속 스크롤 사진을 2장 이상 추가하세요.');
  if(!root.querySelector('#receipt-region-confirm').checked)throw Error('먼저 고정 UI를 제외하고 목록 영역 확인에 체크하세요.');
  let samples=entries.map(e=>sample(e));const ordered=orderScreens(samples);if(!ordered.ok)throw Error(ordered.reason+' 연결 확인 필요: '+(ordered.unconnected||[]).map(i=>entries[i].name).join(', '));
  const orderedEntries=ordered.order.map(i=>entries[i]);samples=ordered.order.map(i=>samples[i]);const matches=[];
  for(let i=1;i<samples.length;i++){
   const match=checkSequencePair(samples[i-1],samples[i]);
   if(!match.ok){const why=match.reason==='reverse'?'촬영 순서가 반대인 것으로 보입니다.':match.reason==='ambiguous'?'반복 무늬 때문에 연결 위치를 확정할 수 없습니다.':'충분한 공통 내용을 찾지 못했습니다.';throw Error(`${i}번 → ${i+1}번: ${why} 순서와 목록 영역을 확인하거나 내용이 충분히 겹치도록 다시 촬영하세요. 저장하지 않았습니다.`)}
   const wa=samples[i-1].sw,na=sample(orderedEntries[i-1],wa),nb=sample(orderedEntries[i],wa),center=match.shift*wa/640;
   const precise=matchOverlap(na,nb,{min:Math.max(24,Math.floor(center)-5),max:Math.ceil(center)+5});
   if(!precise.ok)throw Error(i+'번 → '+(i+1)+'번: 원본 해상도에서 겹침을 확정하지 못했습니다. 영역을 확인하세요.');
   matches.push({...match,sourceCut:precise.overlap/nb.height*nb.sh});
  }
  const preserve=orderedEntries.every(e=>e.bitmap.width===orderedEntries[0].bitmap.width);const width=Math.min(1080,preserve?orderedEntries[0].bitmap.width:Math.min(...samples.map(s=>s.sw)));
  const strips=samples.map((s,i)=>{const cut=i?matches[i-1].sourceCut:0;return {sy:s.sy+cut,sh:s.sh-cut,sx:s.sx,sw:s.sw}});
  const heights=strips.map((s,i)=>Math.round(s.sh*width/(preserve?orderedEntries[i].bitmap.width:s.sw))),top=preserve?samples[0].sy*width/orderedEntries[0].bitmap.width:0,bottom=preserve?(orderedEntries.at(-1).bitmap.height-samples.at(-1).sy-samples.at(-1).sh)*width/orderedEntries.at(-1).bitmap.width:0,height=Math.round(top+bottom+heights.reduce((a,b)=>a+b,0));
  const scale=Math.min(1,16000/height,Math.sqrt(24000000/(width*height)));output.width=Math.round(width*scale);output.height=Math.round(height*scale);
  const ctx=output.getContext('2d');let y=Math.round(top*scale);if(preserve)ctx.drawImage(orderedEntries[0].bitmap,0,0,orderedEntries[0].bitmap.width,samples[0].sy,0,0,output.width,y);
  strips.forEach((s,i)=>{const end=Math.round((top+heights.slice(0,i+1).reduce((a,b)=>a+b,0))*scale);ctx.drawImage(orderedEntries[i].bitmap,preserve?0:s.sx,s.sy,preserve?orderedEntries[i].bitmap.width:s.sw,s.sh,0,y,output.width,end-y);y=end});
  if(preserve){const last=orderedEntries.at(-1).bitmap,sy=samples.at(-1).sy+samples.at(-1).sh;ctx.drawImage(last,0,sy,last.width,last.height-sy,0,y,output.width,output.height-y)}
  status.textContent='자동 순서: '+orderedEntries.map(e=>e.name).join(' → ')+' · '+matches.map((m,i)=>Math.round(m.sourceCut)+'px 중복 제거').join(' / ')+(ordered.duplicates.length?' · 동일 사진 '+ordered.duplicates.length+'장 제외':'')+' · '+output.width+'×'+output.height+'px. 상단·하단은 한 번씩 유지합니다. 경계의 누락·반복을 확인하세요.';save.disabled=false;send.disabled=!handlers.onEvaluate;resultCrop=preserve?{top:top/height*100,bottom:bottom/height*100,left:samples[0].sx/orderedEntries[0].bitmap.width*100,right:(orderedEntries[0].bitmap.width-samples[0].sx-samples[0].sw)/orderedEntries[0].bitmap.width*100}:{top:0,bottom:0,left:0,right:0};
 }catch(e){status.textContent=e.message}};
 send.onclick=async()=>{if(send.disabled)return;send.disabled=true;try{const blob=await new Promise(resolve=>output.toBlob(resolve,'image/png'));if(!blob)throw Error('합성 사진 생성 실패');await returnToEvaluation({file:new File([blob],'인자-합성.png',{type:'image/png'}),crop:resultCrop,sourceCount:entries.length});}catch(e){notify(e.message);send.disabled=false;}};
 save.onclick=()=>{if(save.disabled)return;output.toBlob(blob=>{if(!blob){notify('이미지 생성에 실패했습니다.');return;}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;let number=1;try{number=Math.max(1,(Number(localStorage.getItem('receiptNumber'))||0)+1);localStorage.setItem('receiptNumber',String(number));}catch{}a.download='영수증'+number+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},'image/png')};
}

export function receiptSnapshot(){
 const all=new Map(workspaces);all.set(workspaceKey,{entries,context:transferContext});
 return {active:workspaceKey,workspaces:[...all].map(([key,w])=>[key,{context:w.context,entries:w.entries.map(({file,name,top,bottom,left,right})=>({file,name,top,bottom,left,right}))}])};
}
export async function restoreReceiptSnapshot(snapshot){
 if(!snapshot?.workspaces)return;
 for(const [key,w] of snapshot.workspaces){entries=[];for(const item of w.entries){await addReceiptFiles([item.file]);if(entries.length)Object.assign(entries.at(-1),{top:item.top,bottom:item.bottom,left:item.left,right:item.right});}workspaces.set(key,{entries,context:w.context});}
 workspaceKey=snapshot.active;const current=workspaces.get(workspaceKey);entries=current?.entries||[];transferContext=current?.context||null;
}
