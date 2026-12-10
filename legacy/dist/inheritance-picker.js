const normalize=s=>s.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,'');
export function inheritanceChoices(skills,cards,owned,label){
 const byId=new Map(cards.map(c=>[String(c.id),c])), merged=new Map();
 for(const s of skills){if(!s.inherited)continue;const entry=merged.get(s.id)||{id:s.id,name:s.name,candidates:[]};
  for(const id of s.cards){const card=byId.get(id);if(card&&!entry.candidates.some(c=>c.id===id))entry.candidates.push({id,label:label(card),owned:owned.includes(id),image:'assets/cards/'+id+'.png'});}
  if(entry.candidates.length)merged.set(s.id,entry);
 }return [...merged.values()];
}
export const searchInheritance=(items,q)=>items.filter(s=>normalize(s.name+' '+s.candidates.map(c=>c.label).join(' ')).includes(normalize(q)));
export function mountInheritancePickers(box,{skills,cards,owned,label,config,onChange}){
 if(!document.querySelector('link[data-inheritance-style]')){const css=document.createElement('link');css.rel='stylesheet';css.href='inheritance-picker.css';css.dataset.inheritanceStyle='';document.head.append(css);}
 const items=inheritanceChoices(skills,cards,owned,label),selects=[...box.querySelectorAll('[data-required]')];
 const pins=new Set(config.parentRequiredSkills||[]),views=[];
 const status=document.createElement('p');status.setAttribute('role','status');selects[0].parentElement.parentElement.after(status);
 function owners(item){const list=document.createElement('span');list.className='inheritance-owners';
  for(const c of item.candidates){const row=document.createElement('span');row.className='inheritance-owner';const portrait=document.createElement('span');portrait.className='inheritance-portrait';
   const image=document.createElement('img');image.src=c.image;image.alt=c.label;image.loading='lazy';image.width=54;image.height=60;
   image.onerror=()=>{portrait.textContent='이미지 없음';portrait.setAttribute('aria-label',c.label+' 이미지 없음');};portrait.append(image);
   const text=document.createElement('span');text.textContent=c.label;const badge=document.createElement('small');badge.textContent=c.owned?'보유 의상':'미보유 · 대여 필요';badge.className=c.owned?'owned':'rental';text.append(badge);row.append(portrait,text);list.append(row);
  }return list;
 }
 function sync(){const selected=selects.map(s=>s.value);for(const id of pins)if(!selected.includes(id))pins.delete(id);config.parentRequiredSkills=[...pins];
  for(const v of views){const item=items.find(s=>s.id===v.select.value);v.open.replaceChildren();const name=document.createElement('strong');name.textContent=item?.name||'계승기 선택';v.open.append(name);if(item)v.open.append(owners(item));
   v.pin.checked=pins.has(v.select.value);v.pin.disabled=!item;v.open.setAttribute('aria-label',v.title+' 선택: '+(item?.name||'선택 안 함')+(v.pin.checked?' · 부모 고정':''));
   v.badge.textContent=v.pin.checked?'부모 고정':'';
  }
 }
 for(const select of selects){select.hidden=true;select.dataset.imagePicker='';const old=select.parentElement,slot=document.createElement('div');slot.className='inheritance-slot';old.replaceWith(slot);slot.append(select);
  const title='필수 계승기 '+(Number(select.dataset.required)+1),heading=document.createElement('span');heading.textContent=title;slot.append(heading);
  const open=document.createElement('button');open.type='button';open.className='inheritance-open';open.setAttribute('aria-haspopup','dialog');slot.append(open);
  const pinLabel=document.createElement('label'),pin=document.createElement('input');pin.type='checkbox';pin.setAttribute('aria-label',title+' 부모 고정');pinLabel.append(pin,' 부모 고정 (최대 2개)');const badge=document.createElement('small');badge.className='inheritance-pin';slot.append(pinLabel,badge);
  pin.onchange=()=>{status.textContent='';if(pin.checked&&pins.size>=2&&!pins.has(select.value)){status.textContent='부모 고정은 최대 2개입니다. 기존 고정을 해제한 뒤 선택하세요.';}else if(pin.checked)pins.add(select.value);else pins.delete(select.value);sync();onChange();};
  const dialog=document.createElement('dialog');dialog.className='inheritance-dialog';dialog.setAttribute('aria-label',title+' 이미지 선택');slot.append(dialog);
  const h=document.createElement('h3');h.textContent=title+' 선택';const close=document.createElement('button');close.type='button';close.textContent='닫기';
  const search=document.createElement('input');search.type='search';search.placeholder='계승기·캐릭터·의상 검색';search.setAttribute('aria-label',title+' 검색');
  const count=document.createElement('p');count.setAttribute('role','status');const results=document.createElement('div');results.className='inheritance-options';
  const clear=document.createElement('button');clear.type='button';clear.textContent='선택 해제';const header=document.createElement('header'),body=document.createElement('div');body.className='inheritance-body';header.append(h,close);body.append(search,count,clear,results);dialog.append(header,body);close.setAttribute('aria-label',title+' 선택창 닫기');
  function choose(id){const old=select.value;select.value=id;if(old!==id)pins.delete(old);sync();select.dispatchEvent(new Event('change',{bubbles:true}));onChange();dialog.close();open.focus();}
  function render(){const hits=searchInheritance(items,search.value);count.textContent=hits.length?hits.length+'개 계승기':'검색 결과가 없습니다.';results.replaceChildren();
   for(const item of hits){const b=document.createElement('button');b.type='button';b.className='inheritance-option';b.setAttribute('aria-pressed',String(select.value===item.id));const selectedElsewhere=selects.some(s=>s!==select&&s.value===item.id);b.disabled=selectedElsewhere;
    const name=document.createElement('strong');name.textContent=item.name+(selectedElsewhere?' · 다른 칸에서 선택됨':'');b.append(name,owners(item));b.onclick=()=>choose(item.id);results.append(b);
   }
  }
  close.onclick=()=>dialog.close();clear.onclick=()=>choose('');dialog.addEventListener('close',()=>open.focus());open.onclick=()=>{search.value='';render();body.scrollTop=0;dialog.showModal();search.focus();};search.oninput=render;
  search.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();dialog.close();return;}if(e.key==='ArrowDown'){e.preventDefault();results.querySelector('button:not(:disabled)')?.focus();}if(e.key==='Enter'){e.preventDefault();results.querySelector('button:not(:disabled)')?.click();}};
  results.onkeydown=e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();const buttons=[...results.querySelectorAll('button:not(:disabled)')],index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();};
  views.push({select,open,pin,badge,title});
 }sync();return {refresh(){pins.clear();for(const id of config.parentRequiredSkills||[])pins.add(id);selects.forEach((s,i)=>s.value=config.requiredSkills[i]||'');sync();}};
}
