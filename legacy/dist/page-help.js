const manuals={
 cards:['육성 우마무스메','보유한 말과 의상을 등록해 가계도와 덱 추천에 활용합니다.',['이름으로 검색하고 보유한 의상에 체크하세요.','사진으로 등록을 누르면 스크린샷에서 보유 후보를 찾습니다. 인식 결과를 확인한 뒤 반영하세요.','다른 기기로 옮길 때는 통합 프로필을 내보내세요.']],
 supports:['서포트 카드','보유 카드를 정리하고 추천에 사용할 카드 목록을 준비합니다.',['이름·유형·등급으로 카드를 찾고 보유 여부를 체크하세요.','스크린샷은 사진으로 등록에서 확인 후 반영할 수 있습니다.','보유 목록은 인자작 덱 추천에 사용됩니다.']],
 planner:['가계도 설계','지정한 계승기와 보유 조건을 만족하는 가계도를 탐색합니다.',['최종 주자와 필요한 계승기를 선택하세요.','가계도 칸에서 사용할 말·렌탈 위치·고정 조건을 지정하세요.','빠른 결과를 확인한 뒤 정밀검사로 개선 후보를 찾으세요. 탐색 결과는 전체 최적해를 보장하지 않습니다.','적인자를 수정하면 보정 필요량을 다시 확인할 수 있습니다. 한 칸 추천으로 대안을 비교하세요.']],
 deck:['인자작 덱','본육성에서 부족한 스킬을 인자로 남길 수 있도록 인자작 대상을 비교하고 덱을 준비합니다.',['대회·각질·본육성 주자를 정하고 본육성 카드를 선택하세요.','인자작 대상 말과 카드를 선택하거나 추천 구성을 실행하세요. 그림을 누르면 선택창이 열립니다.','인자 추천 결과에서 남길 스킬을 확인하세요. 내장 스킬도 비교에 포함되며 자세한 획득 경로는 상세창에서 확인합니다.']],
 skills:['스킬 도감','스킬을 검색하고 북마크·필수 스킬을 정리합니다.',['대회와 주자 각질을 맞춘 뒤 이름으로 검색하세요.','스킬 이름을 누르면 효과와 조건을 볼 수 있습니다.','북마크·필수를 체크해 관리하세요. 필수여도 마장·각질이 맞지 않으면 추천 점수에서 제외됩니다.']],
 guides:['공략 모음','저장된 공략과 주자별 편성을 모아 봅니다.',['주자·스킬 이름으로 검색하거나 각질로 필터링하세요.','주자 카드를 누르면 필수·추천 스킬, 계승기와 편성을 볼 수 있습니다.','이 주자로 인자작 덱 열기로 해당 주자의 설정을 불러올 수 있습니다. 공략 원문은 링크로 확인하세요.']],
 screens:['스크린샷 보관함','개인 스크린샷을 브라우저에 보관합니다.',['파일을 선택하거나 Ctrl+V로 사진을 붙여넣으세요.','이 사진으로 보유 등록을 누르면 말·카드 인식 후보를 확인할 수 있습니다.','저장한 사진은 통합 프로필 백업에 포함됩니다.']],
 receipts:['인자 영수증','겹치는 부분이 있는 연속 스크린샷을 하나의 긴 이미지로 합칩니다.',['동일 개체의 연속 사진을 추가하세요. 목록이 두 줄 정도 겹치게 찍으면 연결에 도움이 됩니다.','고정 배경을 제외하도록 목록 영역을 맞추고 순서·연결 상태를 확인하세요. 공통 부분이 없으면 이어 붙일 수 없습니다.','완성 이미지를 저장하거나 인자 평가로 보내세요.']],
 skillBudget:['스킬 포인트','구입 후보와 비용을 확인하고 보유 포인트 안에서 스킬 조합을 비교합니다.',['스킬 구입 화면 사진을 추가하고 남은 포인트·마장·각질을 입력하세요.','인식한 이름·힌트 레벨·비용을 확인하세요. 의심 항목은 스킬 상세에서 수정합니다.','금 스킬·계승기는 기본 구매 대상으로 처리합니다. 포인트 배분 계산을 눌러 결과를 확인하세요.','효율은 저장된 마신차 자료를 기준으로 하며 조건이 맞지 않는 스킬은 목록에서 효율을 표시하지 않습니다.']],
 factors:['인자 자동평가','인자를 분류하고 현재 마장에서 유효한 항목과 통과 여부를 비교합니다.',['한 개체의 사진들을 한 번에 등록하세요. 기본적으로 하나의 개체로 묶습니다.','인식한 이름과 별 수를 확인하고 개체 정보를 저장하세요. 임시 입력은 임시저장할 수 있습니다.','마장·각질과 통과 기준을 정해 평가하고, 개체를 선택해 나란히 비교하세요.','사진은 영수증 탭으로 보내 합칠 수 있습니다. 저장한 평가와 사진은 통합 프로필로 옮길 수 있습니다.']]
};
export function installPageHelp(button){
 button.onclick=()=>{const [title,purpose,steps]=manuals[document.body.dataset.view]||manuals.cards;
 const dialog=document.createElement('dialog');dialog.className='page-help-dialog';dialog.setAttribute('aria-labelledby','page-help-title');
 const header=document.createElement('header'),heading=document.createElement('h2'),close=document.createElement('button');heading.id='page-help-title';heading.textContent=title+' · 사용 설명서';close.textContent='닫기';close.setAttribute('aria-label','사용 설명서 닫기');header.append(heading,close);
 const body=document.createElement('div');body.className='page-help-body';const intro=document.createElement('p');intro.className='page-help-purpose';intro.textContent=purpose;const list=document.createElement('ol');for(const step of steps){const li=document.createElement('li');li.textContent=step;list.append(li);}body.append(intro,list);dialog.append(header,body);document.body.append(dialog);
 close.onclick=()=>dialog.close();dialog.onclose=()=>{dialog.remove();button.focus();};dialog.showModal();close.focus();
 };
}
