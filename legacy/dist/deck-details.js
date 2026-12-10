const sessions=new WeakMap();
const pendingFocus=new WeakMap();
let serial=0;
export function disposeDeckDetails(root){sessions.get(root)?.dispose();}
// Move the original nodes, preserving search controls and their event listeners.
export function installDeckDetails(root){
 disposeDeckDetails(root);
 const originalHeight=document.documentElement.scrollHeight;
 let active=null,previousOverflow='';const buttons=[];
 function release(){if(!active)return;const old=active;active=null;document.body.style.overflow=previousOverflow;if(old.button.isConnected)old.button.focus();}
 function wrap(node,title,{summary='',compact=false}={}){
  if(!node||node.closest('dialog'))return;
  const launcher=document.createElement(compact?'div':'section');launcher.className=compact?'deck-detail-launch':'panel deck-detail-launch';
  const button=document.createElement('button');button.type='button';button.textContent=title.endsWith('보기')?title:title+' 보기';button.setAttribute('aria-haspopup','dialog');buttons.push(button);
  launcher.append(button);if(summary){const p=document.createElement('p');p.textContent=summary;launcher.append(p);}
  const dialog=document.createElement('dialog');dialog.className='deck-detail-dialog';const id='deck-detail-'+(++serial);dialog.id=id;button.setAttribute('aria-controls',id);
  const header=document.createElement('header'),heading=document.createElement('h2'),close=document.createElement('button');heading.id=id+'-title';heading.textContent=title;dialog.setAttribute('aria-labelledby',heading.id);close.type='button';close.textContent='닫기';close.setAttribute('aria-label',title+' 닫기');header.append(heading,close);
  const body=document.createElement('div');body.className='deck-detail-body';
  node.before(launcher);body.append(node);dialog.append(header,body);root.append(dialog);
  // Keep selections and results first; preserve full reference prose on demand.
  const explanations=[...node.children].filter(e=>e.tagName==='P'&&e.textContent.length>120&&!e.matches('[role=alert],.error')&&!e.querySelector('input,select,button'));
  if(explanations.length){const help=document.createElement('details'),label=document.createElement('summary');help.className='dialog-help';label.textContent='표시 기준·데이터 안내';help.append(label);explanations[0].before(help);explanations.forEach(p=>help.append(p));}
  let search=null;
  if(!node.querySelector('input[type="search"]')){
   search=document.createElement('input');search.type='search';search.placeholder='상세 내용에서 검색';search.setAttribute('aria-label',title+' 내용 검색');
   const status=document.createElement('small');status.setAttribute('role','status');header.after(search,status);
   search.oninput=()=>{const needle=search.value.normalize('NFKC').toLocaleLowerCase().replace(/\s/g,'');let count=0;
    const candidates=[...node.querySelectorAll('p,tbody tr,.skill-item,.recommend-card')].filter(e=>!e.parentElement.closest('.skill-item,.recommend-card')&&!e.querySelector('input,select,button,textarea'));
    for(const e of candidates){const match=!needle||e.textContent.normalize('NFKC').toLocaleLowerCase().replace(/\s/g,'').includes(needle);e.classList.toggle('deck-search-hidden',!match);if(match)count++;}
    if(needle)node.querySelectorAll('details').forEach(d=>{d.open=true;});status.textContent=needle?count+'개 항목 일치':'';
   };
  }
  button.onclick=()=>{if(active)active.dialog.close();previousOverflow=document.body.style.overflow;active={dialog,button};document.body.style.overflow='hidden';
   if(node.tagName==='DETAILS')node.open=true;
   dialog.showModal();(node.querySelector('input[type="search"]')||search||close).focus();
  };
  close.onclick=()=>dialog.close();dialog.addEventListener('close',release);
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dialog.close();}},true);
  return launcher;
 }
 // Compact the card selectors while keeping the selected card visible.
 root.querySelectorAll('.support-picker').forEach(field=>{
  const select=field.querySelector('select[data-main],select[data-factor]'),id=select?.value;
  const title=field.querySelector('legend').textContent;
  const launch=wrap(field,title,{compact:true,summary:field.querySelector('.support-current')?.textContent});
  launch.classList.add('deck-slot-tile');const button=launch.querySelector('button');button.textContent='';button.setAttribute('aria-label',title+' 변경');button.title=title+' 변경';launch.querySelector('p')?.remove();
  const image=document.createElement('img');image.alt=field.querySelector('.support-current')?.textContent||title;
  if(id){image.src='assets/supports/'+encodeURIComponent(id)+'.png';image.onerror=()=>{image.hidden=true;};button.append(image);}
  else{const empty=document.createElement('span');empty.className='deck-slot-empty';empty.textContent='＋';button.append(empty);}
  const caption=document.createElement('strong');caption.textContent=(field.querySelector('.support-current')?.textContent||'카드 선택').replace(/^현재 선택: /,'');button.append(caption);if(select?.dataset.main==='5'||select?.dataset.factor==='5'){const rental=document.createElement('small');rental.textContent='대여';button.append(rental);}
  const preview=image.cloneNode();preview.className='support-picker-preview';if(id)field.prepend(preview);
 });
 // Character portraits use the same image-to-picker interaction as support cards.
 for(const [id,title] of [['rec-runner','본육성 우마무스메'],['factor-runner','인자작 우마무스메']]){
  const select=root.querySelector('#'+id);if(!select)continue;
  const field=select.parentElement,selected=select.value,name=select.selectedOptions[0]?.textContent||'선택 안 함';
  const input=document.createElement('input');input.type='search';input.placeholder='캐릭터명 · 의상 검색';input.setAttribute('aria-label',title+' 검색');field.prepend(input);
  const options=[...select.options].map(o=>({value:o.value,text:o.textContent}));
  input.oninput=()=>{const q=input.value.replace(/\s/g,'').toLowerCase();select.replaceChildren();for(const o of options)if(!o.value||o.value===selected||o.text.replace(/\s/g,'').toLowerCase().includes(q))select.add(new Option(o.text,o.value));select.value=selected;};
  const launch=wrap(field,title,{compact:true});launch.classList.add('deck-slot-tile','deck-character-tile');
  const button=launch.querySelector('button');button.textContent='';button.setAttribute('aria-label',title+' 변경');button.title=title+' 변경';
  if(selected){const img=document.createElement('img');img.src='assets/cards/'+encodeURIComponent(selected)+'.png';img.alt=name;button.append(img);const preview=img.cloneNode();preview.className='support-picker-preview';field.prepend(preview);}
  else{const empty=document.createElement('span');empty.className='deck-slot-empty';empty.textContent='＋';button.append(empty);}
  const role=document.createElement('small');role.textContent=title;const caption=document.createElement('strong');caption.textContent=name;button.append(role,caption);
 }
 const warnings=root.querySelector('#main-warnings');if(warnings?.textContent.trim())wrap(warnings,'편성 확인',{compact:true});
 wrap(root.querySelector('#coverage'),'필수 스킬 확보 상세',{compact:true});
 wrap(root.querySelector('.deck-picture'),'인자작 카드별 추천 근거',{compact:true});
 const skillPanel=root.querySelector('#skills-results')?.closest('.panel');
 wrap(skillPanel,'스킬 검색 · 북마크 · 필수 지정',{summary:root.querySelector('#skills-results > p')?.textContent});
 const comparison=root.querySelector('.factor-comparison');
 wrap(comparison,'인자 추천 결과 · 획득 경로 비교',{summary:root.querySelector('#comparison-results > p')?.textContent});
 wrap(root.querySelector('#leader-revision'),'선행 개정 공략 · 편성 비교',{summary:'4가지 인자작 편성 · 풀돌 성능표 · 획득 경로'});
 for(const panel of [...root.querySelectorAll('.panel')]){
  if(panel.closest('dialog'))continue;
  const title=panel.querySelector(':scope > h3')?.textContent;
  if(title?.includes('공략 기본값')||title==='자동 추천 성능 기준'||title==='본육성 편성 비교')wrap(panel,title,{summary:title==='자동 추천 성능 기준'?'SSR 풀돌 Lv50 · 가중치 설정':undefined});
 }
 // Score breakdown belongs beside the detailed contribution list.
 root.querySelectorAll('.deck-picture-card').forEach(card=>{
  const details=card.querySelector('details');if(!details)return;
  for(const p of [...card.querySelectorAll(':scope > p')])if(p.textContent.includes('성능 중복 보정')){const total=p.textContent.match(/가중 합계 [\d.]+/);if(total){const brief=document.createElement('p');brief.textContent=total[0];p.before(brief);}details.append(p);}
 });
 root.querySelectorAll('#coverage .route-info,#coverage .special-route-info').forEach(info=>{const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='획득 경로 상세';info.before(details);details.append(summary,info);});
 for(const details of [...root.querySelectorAll('details')]){
  if(details.closest('dialog')||details.parentElement.closest('details'))continue;
  const title=details.querySelector(':scope > summary')?.textContent||'상세 내용';
  const card=details.closest('.deck-picture-card');
  wrap(details,card?card.querySelector('h4').textContent+' · '+title:title,{compact:true});
 }
 // Removal by tab navigation must also release the body scroll lock.
 const observer=new MutationObserver(()=>{if(active&&!active.dialog.isConnected)release();});observer.observe(root,{childList:true});
 root.dataset.deckExpandedHeight=String(originalHeight);root.dataset.deckCompactHeight=String(document.documentElement.scrollHeight);
 const restore=pendingFocus.get(root);if(restore){buttons.find(b=>b.textContent===restore)?.focus();pendingFocus.delete(root);}
 sessions.set(root,{dispose(){if(active){pendingFocus.set(root,active.button.textContent);active.dialog.close();release();}observer.disconnect();sessions.delete(root);}});
}
