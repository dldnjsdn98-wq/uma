const preferences=new Map();
const normalize=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,'');
export function filterSupports(cards,{query='',type='all',rarity='all',ownership='all'}={},label,isOwned){
 return cards.filter(c=>normalize(label(c)+' '+c.id).includes(normalize(query))&&(type==='all'||String(c.command)===type)&&(rarity==='all'||String(c.rarity)===rarity)&&(ownership==='all'||(ownership==='owned')===isOwned(c)));
}
export function installSupportSearch(root,{cards,catalog,label,isOwned,selectedDecks}){
 for(const select of root.querySelectorAll('select[data-main],select[data-factor]')){
  const kind=select.hasAttribute('data-main')?'main':'factor',slot=Number(select.dataset[kind]),key=kind+slot;
  const title=(kind==='main'?'본육성':'인자작')+' 카드 '+(slot+1)+(slot===5?' · 대여 가능':'');
  const pref=preferences.get(key)||{query:'',type:'all',rarity:'all',ownership:'all'};preferences.set(key,pref);
  const selected=selectedDecks?.[kind]?.[slot]??select.value,base=cards.filter(c=>slot===5||isOwned(c));
  // A saved card outside the current release/ownership filter must remain selected.
  const current=catalog.find(c=>String(c.id)===selected);
  const field=document.createElement('fieldset');field.className='support-picker';
  const legend=document.createElement('legend');legend.textContent=title;
  const input=document.createElement('input');input.type='search';input.placeholder='서포트 캐릭터명 · 카드명 검색';input.value=pref.query;input.setAttribute('aria-label',title+' 검색');
  const clear=document.createElement('button');clear.type='button';clear.textContent='검색 초기화';clear.setAttribute('aria-label',title+' 검색 초기화');
  const controls=document.createElement('div');controls.className='support-filters';
  const makeFilter=(name,key,entries)=>{const node=document.createElement('select');node.setAttribute('aria-label',title+' '+name);for(const [value,text]of entries)node.add(new Option(text,value));node.value=pref[key];node.onchange=()=>{pref[key]=node.value;draw()};controls.append(node);};
  makeFilter('유형','type',[['all','모든 유형'],...['스피드','스태미나','파워','근성','지능','친구','그룹'].map((x,i)=>[String(i),x])]);
  makeFilter('등급','rarity',[['all','모든 등급'],['3','SSR'],['2','SR'],['1','R']]);
  makeFilter('보유','ownership',[['all',slot===5?'보유·미보유 전체':'보유 카드 전체'],['owned','보유만'],...(slot===5?[['unowned','미보유 · 대여']]:[])]);
  const status=document.createElement('small');status.id='support-status-'+key;status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  select.id='support-select-'+key;input.setAttribute('aria-controls',select.id);select.setAttribute('aria-describedby',status.id);
  const selectedLabel=document.createElement('small');selectedLabel.className='support-current';selectedLabel.textContent=current?'현재 선택: '+label(current):'현재 선택 없음';
  const old=select.parentElement;old.replaceWith(field);field.append(legend,input,clear,controls,status,select,selectedLabel);
  function draw(){
   const hits=filterSupports(base,pref,label,isOwned),keep=current&&!hits.some(c=>String(c.id)===selected);
   select.replaceChildren(new Option('선택 안 함',''));
   if(keep)select.add(new Option('현재 선택 유지 · '+label(current),selected));
   for(const c of hits)select.add(new Option(label(c),String(c.id)));
   select.value=selected;
   status.textContent=(hits.length?hits.length+'개 검색됨':'검색 결과 없음 · 검색어 또는 필터를 바꿔 주세요.')+(keep?' · 현재 선택은 필터 밖에서도 유지됩니다.':'')+(slot<5?' · 보유 카드만 선택 가능':'');
  }
  input.oninput=()=>{pref.query=input.value;draw()};
  clear.onclick=()=>{input.value='';pref.query='';draw();input.focus()};
  input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Escape'){clear.click();e.preventDefault();}else if(e.key==='ArrowDown'||e.key==='Enter'){e.preventDefault();select.focus();}};
  draw();
 }
}
