import {plannerPreset} from './planner-preset.js';
import {initializeCampaignProfile} from './campaign-profiles.js';
import {generalPlanner} from './general-planner.js';
import {makeAffinity,affinityBreakdown} from './campaign-engine.js';
let guide,affinityData;
export async function getCampaign(){
 if(guide)return guide;
 try{const response=await fetch('data/cm39-guide.json');if(!response.ok)throw Error('Guide unavailable');const data=await response.json();
 if(!Array.isArray(data.runners)||!Array.isArray(data.sources)||!Array.isArray(data.inherited)||!Array.isArray(data.factorSupports)||!data.scenario||!['escape','leader'].every(k=>['required','recommended','conditional','parentSkills'].every(key=>Array.isArray(data.groups?.[k]?.[key]))))throw Error('Invalid guide');
 guide=data;return guide;}catch{return null;}
}
export async function campaignPanel({root,state,save,catalog,available,label,apply}){
 const anchor=root.firstElementChild;affinityData??=await fetch('data/affinity.json').then(r=>r.json());if(!anchor?.isConnected)return;const section=document.createElement('div');section.className='panel';root.prepend(section);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const name=id=>label(catalog.cards.find(c=>String(c.id)===id)||{id});
 generalPlanner({root,state,save,catalog,available,label,apply,affinityData});
 await renderScore();
 section.textContent='선택 공략 프리셋을 불러오는 중입니다.';
 const g=await getCampaign();if(!section.isConnected)return;
 if(!g){section.textContent='공략 프리셋을 불러오지 못했습니다. 범용 가계도 생성은 그대로 사용할 수 있습니다.';return;}
 section.innerHTML='<details><summary>11월 챔미 공략 프리셋</summary><p>가계도를 미리 확정하지 않고 주자·각질·필수 부모 조건을 입력합니다. 생성 버튼으로 윗세대까지 다시 계산하세요.</p>'+g.runners.map(r=>'<p>'+esc(r.name)+' · '+(r.pace==='escape'?'대도주':'선행')+' <button data-preset="'+r.id+'">가계도 조건 입력</button> <button data-campaign-runner="'+r.id+'">스킬·덱 추천</button></p>').join('')+'<p>'+g.sources.map((url,i)=>'<a href="'+url+'" target="_blank" rel="noopener">'+['인자작 공략','대도주 공략','선행 공략'][i]+'</a>').join(' · ')+'</p></details>';
 section.querySelectorAll('[data-preset]').forEach(b=>b.onclick=async()=>{const r=g.runners.find(r=>r.id===b.dataset.preset);state.generalPlanner=plannerPreset(state.generalPlanner,r,g);await save();apply('planner')});
 section.querySelectorAll('[data-campaign-runner]').forEach(b=>b.onclick=async()=>{await selectCampaignRunner(state,b.dataset.campaignRunner);await save();apply('deck')});
 async function renderScore(){
  const nodes=state.slots.map(id=>catalog.cards.find(c=>String(c.id)===id));if(nodes.some(x=>!x))return;
  const score=affinityBreakdown(nodes,makeAffinity(affinityData));const box=document.createElement('div');box.className='panel';section.after(box);
  box.innerHTML='<h2>선택 가계도 기본 상성</h2><strong data-score>기본 상성(GⅠ 보정 제외): '+(score.complete?score.base+'점':'관계 데이터 부족')+'</strong><p>예정 GⅠ은 전승하는 것을 설계 전제로 합니다. 우승 횟수나 실제 기록을 입력할 필요가 없으며 추천 순위에도 사용하지 않습니다. 캐릭터별 목표와 시나리오에 따라 공통 출주 가능한 경주는 달라질 수 있어 GⅠ 보정은 이 점수에 합산하지 않습니다.</p><details><summary>기본 상성 7항 계산 근거</summary>'+score.terms.map(t=>'<p>'+t.slots.map(i=>esc(name(state.slots[i]))).join(' ↔ ')+': '+(t.points??'자료 없음')+'</p>').join('')+'</details><p><a href="https://xn--gck1f423k.xn--1bvt37a.tools/announcements/4" target="_blank" rel="noopener">기본 상성 산식</a> · <a href="https://gametora.com/ko/umamusume/compatibility" target="_blank" rel="noopener">관계 데이터 출처</a></p>';

 }

}
export async function selectCampaignRunner(state,id){const g=await getCampaign(),runner=g?.runners.find(x=>x.id===id);if(!runner)return false;
 state.campaignProfiles??={};if(state.recommendations?.runner)state.campaignProfiles[state.recommendations.runner]=structuredClone(state.recommendations);
 const group=g.groups[runner.pace];state.recommendations=state.campaignProfiles[id]||{event:'cm39',style:runner.style,runner:id,pace:runner.pace,mainDeck:Array(6).fill(''),bookmarks:group.recommended.filter(s=>s.id).map(s=>s.id),required:group.required.filter(s=>s.id).map(s=>s.id)};
 initializeCampaignProfile(state.recommendations,g,state.ownedSupports);return true;
}
