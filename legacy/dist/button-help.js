// Native tooltips work without a network connection and follow dynamic dialogs.
const hints={
 'data-keep-mode':'선택한 칸만 교체합니다. 다른 칸과 적인자는 유지하며 최종 주자 상성순으로 비교합니다.',
 'data-rebuild-mode':'모드에 들어가면 모든 후보를 자동 계산합니다. 각 후보를 이 위치에 고정하고 기존 잠금을 유지해 나머지 자동 칸을 재설계합니다.',
 'data-rebuild-start':'남은 후보를 자동 계산하고 최종 주자 상성순으로 정렬합니다. 모두 검사한 뒤에는 전체를 다시 계산합니다. 적용 전에는 가계도가 바뀌지 않습니다.',
 'data-rebuild-stop':'계산을 중단합니다. 이미 찾은 결과는 남아 있어 적용할 수 있습니다.',
 'data-apply-selected':'다른 칸 유지 모드는 이 칸만 변경합니다. 재설계 모드는 계산된 가계도 전체를 반영합니다. 되돌리기로 복구할 수 있습니다.',
 'data-recommend':'이 칸의 후보를 최종 주자 상성순으로 비교하거나, 후보를 고정하여 다른 자동 칸을 재설계합니다.',
 'data-detail':'이 개체의 상성·보정 상세와 위치 고정, 메모, 계통 복사 설정을 엽니다.',
 'data-pick':'이 칸에 넣을 캐릭터를 검색하고 선택합니다.',
 'data-undo':'직전 가계도 편집을 취소하고 당시 입력으로 되돌립니다.',
 'data-redo':'되돌리기로 취소한 편집을 다시 적용합니다.',
 'data-original':'이 편집기를 열었을 때의 입력과 가계도로 복귀합니다.',
 'data-blank':'가계도를 비워 직접 배치할 수 있게 합니다. 되돌리기로 복구할 수 있습니다.',
 'data-inspect':'모든 개체의 적인자·보정·검사 결과를 별도 창에서 확인합니다.',
 'data-save-tree':'현재 가계도와 입력을 저장합니다.',
 'data-tree-svg':'가계도 범위와 형식을 선택해 SVG 또는 PNG 그림으로 저장합니다.',
 'data-library':'저장한 가계도와 임시 보관한 계통을 관리합니다.',
 'data-feature-audit':'지원 기능과 아직 구현하지 않은 기능을 확인합니다.',
 'data-zoom-fit':'가계도 전체가 보기 영역에 들어오도록 배율을 맞춥니다.',
 'data-zoom-width':'가계도의 가로 너비를 보기 영역에 맞춥니다.',
 'data-zoom-reset':'가계도를 원래 크기인 100%로 표시합니다.',
 'data-zoom-in':'가계도를 확대합니다.', 'data-zoom-out':'가계도를 축소합니다.',
 'data-close':'현재 창을 닫고 가계도로 돌아갑니다.',
 'data-copy-one':'선택한 대상 칸에 이 개체와 인자·메모를 복사합니다.',
 'data-copy-branch':'선택한 대상 칸에 이 개체와 그 아래 계승원 계통을 복사합니다.',
 'data-swap-branch':'겹치지 않는 두 계통의 위치를 서로 교환합니다.',
 'data-stock':'이 계통을 나중에 재사용할 수 있도록 임시 보관합니다.'
};
function describe(event){const button=event.target.closest?.('button');if(!button||button.title)return;const key=Object.keys(hints).find(k=>button.hasAttribute(k));if(key)button.title=hints[key];else if(button.dataset.tab)button.title=(button.dataset.title||button.textContent.trim())+' 화면으로 이동합니다.';}
document.addEventListener('mouseover',describe);
document.addEventListener('focusin',describe);
