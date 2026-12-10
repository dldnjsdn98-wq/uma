// Adds local name/outfit search without changing existing selection handlers.
export function installCharacterSearch(root){
 const installed=new WeakSet();let serial=0;
 const slotNames=['최종 육성마','부모 1','부모 2','조부모 1-1','조부모 1-2','조부모 2-1','조부모 2-2'];
 const normalize=text=>text.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,'');
 function decorate(){for(const select of root.querySelectorAll('select[data-self-pair],select[data-slot],select[data-field="runner"],select[data-required],select#rec-runner,select[data-rental-slot]')){
 if(select.dataset.imagePicker!==undefined||installed.has(select))continue;installed.add(select);
 const title=select.hasAttribute('data-self-pair')?'자가 계통 보유마 '+(Number(select.dataset.selfPair)+1):select.hasAttribute('data-slot')?slotNames[Number(select.dataset.slot)]:select.hasAttribute('data-required')?'필수 계승기 '+(Number(select.dataset.required)+1):select.hasAttribute('data-rental-slot')?'대여 계통 '+(Number(select.dataset.rentalSlot)+1):select.id==='rec-runner'?'본육성 주자':'자동 가계도 주자';
 const options=Array.from(select.options).filter(o=>o.value).map(o=>({value:o.value,text:o.textContent}));
 const wrapper=document.createElement('div');wrapper.className='character-search';
 const input=document.createElement('input');input.type='search';input.placeholder=select.hasAttribute('data-required')?'계승기 이름·캐릭터 검색':'이름·의상으로 검색';input.setAttribute('aria-label',title+' 검색');input.autocomplete='off';
 const result=document.createElement('div');result.className='character-search-results';result.id='character-search-'+(++serial);input.setAttribute('aria-controls',result.id);
 const status=document.createElement('small');status.setAttribute('role','status');status.className='character-search-status';
 wrapper.append(input,status,result);select.before(wrapper);
 // Common nicknames are intentionally limited to unambiguous outfit IDs.
 const aliases={'100202':'수영복 수스즈 수즈카','106601':'터보','113301':'크로노'};
 function choose(item){select.value=item.value;input.value='';render();select.dispatchEvent(new Event('change',{bubbles:true}));}
 function render(){const q=normalize(input.value);result.replaceChildren();status.textContent='';if(!q){result.hidden=true;return;}result.hidden=false;
 const hits=options.filter(o=>normalize(o.text+' '+(aliases[o.value]||'')).includes(q));status.textContent=hits.length?hits.length+'개 검색됨'+(hits.length>20?' · 앞의 20개 표시, 더 입력하면 좁혀집니다.':''):'검색 결과가 없습니다. 다른 이름이나 의상명으로 검색하세요.';
 for(const item of hits.slice(0,20)){const button=document.createElement('button');button.type='button';button.textContent=item.text;button.setAttribute('aria-label',title+' 선택: '+item.text);button.onclick=e=>{e.preventDefault();choose(item)};result.append(button);}
 }
 input.addEventListener('input',render);input.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){input.value='';render();}if(e.key==='Enter'){e.preventDefault();result.querySelector('button')?.click();}if(e.key==='ArrowDown'){e.preventDefault();result.querySelector('button')?.focus();}});render();
 }}
 decorate();new MutationObserver(decorate).observe(root,{childList:true,subtree:true});
}
