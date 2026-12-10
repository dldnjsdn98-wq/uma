import {mountFactorInformation} from './factor-information-view.js';
import {classifyFactor,categories,colorCategories,normalizeName,validStars} from './factor-engine.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tones={'청인자':'blue','적인자':'red','녹인자':'green'};
export const courseBadge=classified=>classified.courseFit?.banned?'금지':!['청인자','녹인자'].includes(classified.category)&&classified.courseFit?.valid===false?'비유효':'';
export function receiptRows(factors,catalog,event,style){
 const counters=new Map();
 const rows=factors.map((factor,index)=>{
  const classified=classifyFactor(factor,catalog,event,style),source=factor.sources?.map(s=>s.match(/^사진 (\d+) · (\d+)열$/)).find(Boolean);
  let position=factor.position;
  if(!position&&source){const key=source[1]+':'+source[2],row=counters.get(key)||0;counters.set(key,row+1);position={image:Number(source[1])-1,column:Number(source[2])-1,row};}
  return {factor,index,classified,position};
 });
 // OCR reads one column at a time; restore the left-to-right receipt order.
 return rows.sort((a,b)=>{
  const rank=r=>colorCategories.includes(r.classified.category)?colorCategories.indexOf(r.classified.category):3,diff=rank(a)-rank(b);if(diff)return diff;
  if(a.position&&b.position)return a.position.image-b.position.image||a.position.row-b.position.row||a.position.column-b.position.column||a.index-b.index;
  return Number(!a.position)-Number(!b.position)||a.index-b.index;
 });
}
export function filterReceiptRows(rows,query='',category=''){
 const key=normalizeName(query);return rows.filter(r=>(!category||r.classified.category===category)&&(!key||normalizeName(r.factor.name).includes(key)||normalizeName(r.classified.category).includes(key)));
}
export function mountFactorReceipt({root,draft,catalog,event,style,onChange,isBusy=()=>false}){
 root.innerHTML=`<div class="factor-receipt-tools"><label class="factor-search-label"><span>인자 검색</span><input type="search" aria-label="인자 검색" placeholder="인자명 검색"></label><label class="factor-filter-label"><span>분류</span><select aria-label="인자 분류 필터"><option value="">전체 인자</option>${categories.map(c=>`<option>${c}</option>`).join('')}</select></label><button type="button" data-add-factor>+ 인자</button></div><div class="factor-receipt-caption"><span data-factor-count></span><span>인자를 누르면 수정할 수 있습니다</span></div><div class="factor-receipt-grid" role="group" aria-label="인자 영수증 목록"></div>`;
 const search=root.querySelector('input'),filter=root.querySelector('select'),grid=root.querySelector('.factor-receipt-grid');
 const draw=()=>{
  const rows=filterReceiptRows(receiptRows(draft.factors,catalog,event(),style()),search.value,filter.value);
  root.querySelector('[data-factor-count]').textContent=`${rows.length} / ${draft.factors.length}개`;
  grid.innerHTML=rows.map(({factor:r,index,classified:c})=>`<button type="button" class="factor-chip" data-factor-index="${index}" data-tone="${tones[c.category]||'white'}" aria-label="${esc(r.name)} ${r.stars??'미확인'}성 ${c.category}${courseBadge(c)?' '+courseBadge(c):''} 수정" title="${esc(c.reason)}"><span class="factor-chip-name"><i aria-hidden="true"></i><span>${esc(r.name)}</span></span>${courseBadge(c)?`<span class="factor-chip-invalid">${courseBadge(c)}</span>`:''}<span class="factor-chip-stars" aria-hidden="true">${validStars(r.stars)?`<span>${'★'.repeat(r.stars)}</span><span class="factor-star-empty">${'☆'.repeat(3-r.stars)}</span>`:'별 수 ?'}</span>${!r.reviewed||r.conflict?'<span class="factor-chip-review" title="인식 확인 필요">?</span>':''}</button>`).join('')||'<p class="factor-empty">'+(draft.factors.length?'검색 결과가 없습니다.':'사진을 인식하거나 인자를 추가하세요.')+'</p>';
  grid.querySelectorAll('[data-factor-index]').forEach(el=>{el.disabled=isBusy();el.onclick=()=>edit(Number(el.dataset.factorIndex));});
 };
 const edit=(index)=>{
  if(isBusy())return;const original=draft.factors[index],row={...(original||{name:'',stars:2,reviewed:false})},classified=classifyFactor(row,catalog,event(),style());
  const d=document.createElement('dialog');d.className='factor-dialog factor-chip-dialog';d.setAttribute('aria-label','인자 수정');
  d.innerHTML=`<div class="factor-modal-head"><h2>${original?'인자 수정':'인자 추가'}</h2><button type="button" aria-label="수정 닫기">닫기</button></div><form class="factor-modal-body"><label>인자명<input name="factorName" list="factor-names" maxlength="200" value="${esc(row.name)}" required autofocus></label><div class="factor-field-grid"><label>별 수<select name="stars" aria-label="별 수"><option value="">미확인</option>${[1,2,3].map(n=>`<option value="${n}" ${row.stars===n?'selected':''}>${n}★</option>`).join('')}</select></label><label>분류<select name="category" aria-label="분류"><option value="">자동 (${classified.category})</option>${categories.map(c=>`<option value="${c}" ${row.category===c?'selected':''}>${c}</option>`).join('')}</select></label></div><label class="factor-check"><input type="checkbox" name="reviewed" ${row.reviewed?'checked':''}> 이름·별 수 확인</label><small>${esc(classified.reason)}</small><div data-factor-information></div>${row.conflict?`<p>별 수 충돌 ${esc(row.variants?.join('/'))} · 별 수를 다시 선택하세요.</p>`:''}${row.raw?`<details><summary>인식 원문</summary><p>${esc(row.raw)}</p></details>`:''}<p role="alert"></p><div class="factor-chip-edit-actions"><button type="submit" class="primary">수정 적용</button>${original?'<button type="button" data-remove-factor>이 인자 삭제</button>':''}</div><small>적용 후 개체 저장을 누르면 저장됩니다.</small></form>`;
  document.body.append(d);d.showModal();d.querySelector('[aria-label="수정 닫기"]').onclick=()=>d.close();
  d.addEventListener('close',()=>{d.remove();root.querySelector(`[data-factor-index="${index}"]`)?.focus();},{once:true});
  mountFactorInformation(d.querySelector('[data-factor-information]'),{name:row.name,event:event(),style:style()});const form=d.querySelector('form');form.onsubmit=e=>{
   e.preventDefault();const name=form.elements.factorName.value.trim(),stars=Number(form.elements.stars.value)||null,category=form.elements.category.value;
   if(!name){form.querySelector('[role="alert"]').textContent='인자명을 입력하세요.';return;}
   const changed=name!==row.name||stars!==row.stars||category!==(row.category||'');
   const next={...row,name,stars,reviewed:form.elements.reviewed.checked&&validStars(stars)};
   if(category)next.category=category;else delete next.category;
   if(changed||form.elements.stars.dataset.changed){delete next.conflict;delete next.variants;}
   if(next.conflict)next.reviewed=false;
   if(original)draft.factors[index]=next;else draft.factors.push(next);
   onChange();d.close();draw();
  };
  form.elements.stars.onchange=()=>{form.elements.stars.dataset.changed='true';};
  form.elements.factorName.oninput=()=>mountFactorInformation(d.querySelector('[data-factor-information]'),{name:form.elements.factorName.value.trim(),event:event(),style:style()});
  d.querySelector('[data-remove-factor]')?.addEventListener('click',()=>{draft.factors.splice(index,1);onChange();d.close();draw();});
 };
 search.oninput=draw;filter.onchange=draw;root.querySelector('[data-add-factor]').onclick=()=>edit(draft.factors.length);
 draw();return {draw};
}
