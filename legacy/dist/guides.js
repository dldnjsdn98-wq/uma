import {getCampaign,selectCampaignRunner} from './campaign.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function renderGuides({root,state,save,catalog,label,navigate}){
 root.innerHTML='<p>공략 모음을 불러오는 중입니다…</p>';
 const guide=await getCampaign();if(document.body.dataset.view!=='guides')return;
 if(!guide){root.innerHTML='<p>공략을 불러오지 못했습니다. 다른 탭으로 이동한 뒤 다시 열어주세요.</p>';return;}
 const names={escape:'대도주',leader:'선행'};
 root.innerHTML='<section class="panel"><h2>11월 챔피언스 미팅 CLASSIC</h2><div class="toolbar"><input type="search" id="guide-search" aria-label="공략 검색" placeholder="주자 · 스킬 이름 검색"><label>각질 <select id="guide-style"><option value="">전체</option value="escape">대도주</option><option value="leader">선행</option></select></label></div><p>저장된 공략 · 세부 내용은 각 공략을 눌러 확인하세요.</p></section><section class="guide-library" id="guide-list"></section><section class="panel"><h3>공통 참고 자료</h3>'+guide.sources.map((u,i)=>'<a class="button" href="'+esc(u)+'" target="_blank" rel="noopener">'+(['인자작 공략','대도주 공략','선행 공략'][i]||'참고 공략')+' ↗</a> ').join('')+' <a class="button" href="'+esc(guide.scenario.source)+'" target="_blank" rel="noopener">무인도 도움말 ↗</a></section>';
 const list=root.querySelector('#guide-list');
 function draw(){const q=root.querySelector('#guide-search').value.trim().toLowerCase(),style=root.querySelector('#guide-style').value;
 const rows=guide.runners.filter(r=>{const g=guide.groups[r.pace];return(!style||r.pace===style)&&[r.name,names[r.pace],g.note,...g.required.map(s=>s.name),...g.recommended.map(s=>s.name)].join(' ').toLowerCase().includes(q);});
 list.innerHTML=rows.map(r=>'<button class="guide-cover" data-guide="'+esc(r.id)+'"><img src="assets/cards/'+esc(r.id)+'.png" alt="'+esc(r.name)+'"><span><small>'+esc(names[r.pace])+'</small><strong>'+esc(r.name)+'</strong><small>필수 스킬 · 계승기 · 본육성 편성</small></span><span aria-hidden="true">›</span></button>').join('')||'<p>일치하는 공략이 없습니다.</p>';
 list.querySelectorAll('[data-guide]').forEach(b=>b.onclick=()=>open(b.dataset.guide));}
 function open(id){const runner=guide.runners.find(r=>r.id===id),g=guide.groups[runner.pace],d=document.createElement('dialog');d.className='guide-dialog';d.setAttribute('aria-label',runner.name+' 공략');
 const skills=(title,items)=>'<h3>'+title+'</h3><p>'+items.map(s=>esc(typeof s==='string'?s:s.name)).join(' · ')+'</p>';
 d.innerHTML='<header><h2>'+esc(runner.name)+' · '+esc(names[runner.pace])+'</h2><button data-close aria-label="공략 닫기">닫기</button></header><div class="guide-dialog-body"><p>'+esc(g.note)+'</p><p>'+esc(runner.condition||'')+'</p>'+skills('필수 스킬',g.required)+skills('추천 스킬',g.recommended)+skills('조건부 후보',g.conditional)+skills('계승기',g.parentSkills)+(runner.mainDeckPresets||[]).map(p=>'<h3>'+esc(p.label)+'</h3><div class="guide-deck">'+p.cards.map(id=>{const c=catalog.supports.find(c=>String(c.id)===id);return '<figure><img src="assets/supports/'+esc(id)+'.png" alt="'+esc(c?label(c):id)+'"><figcaption>'+esc(c?label(c):id)+'</figcaption></figure>';}).join('')+'</div><p>'+esc(p.note)+'</p>').join('')+'<a href="'+esc(g.source)+'" target="_blank" rel="noopener">공략 원문 ↗</a></div><footer><button class="primary" data-apply>이 주자로 인자작 덱 열기</button></footer>';
 document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();d.querySelector('[data-apply]').onclick=async()=>{await selectCampaignRunner(state,id);await save();d.close();navigate('deck');};d.showModal();}
 root.querySelector('#guide-search').oninput=draw;root.querySelector('#guide-style').onchange=draw;draw();
}
