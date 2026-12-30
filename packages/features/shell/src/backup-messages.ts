/** 백업 섹션 문구(docs/05 6장). */
export const bm = {
  section: '백업',
  export: '내보내기',
  exportLabel: '백업 파일',
  exportHelp: '보유 목록, 설정 등 모든 저장 데이터를 ZIP 하나로 저장해요',
  import: '가져오기',
  scope: '백업할 것 고르기',
  /** 고른 수: `16개 모두`, `16개 중 12개` */
  picked: (n: number, total: number) => (n === total ? `${total}개 모두` : `${total}개 중 ${n}개`),
  exported: (n: number) => `백업 파일에 ${n}가지를 담았어요`,
  exportFailed: '내보내지 못했어요. 다시 시도해 주세요',
  nothingSelected: '백업할 것을 하나 이상 골라 주세요',
  badFile: '이 파일은 읽을 수 없어요. 인자 공방 ZIP 백업을 골라 주세요',
  openFailed: '파일을 열지 못했어요. 다시 골라 주세요',
  confirmTitle: '이 백업을 가져올까요?',
  confirmBody: (date: string) => {
    const [y, mm, dd] = date.split('-').map(Number);
    return `고른 내용을 ${y}년 ${mm}월 ${dd}일 백업으로 바꿔요. 바꾸면 되돌릴 수 없어요.`;
  },
  importScope: '가져올 것 고르기',
  notInApp: '이 앱에 없음',
  replace: '백업으로 바꾸기',
  restored: (n: number) => `백업에서 ${n}가지를 가져왔어요`,
  restoreFailed: (msg: string) => `가져오지 못했어요. ${msg}`,
  media: (n: number) => `사진 ${n}`,
  auto: {
    label: '자동 백업',
    help: '앱이 켜져 있을 때 정한 주기로 백업 폴더에 ZIP을 저장해요',
    interval: '주기',
    daily: '매일',
    weekly: '매주',
    keep: '보관 개수',
    keepOption: (n: number) => `${n}개`,
    folderUnset: '폴더를 정하지 않았어요',
    folderUnsetTip: '위의 백업 폴더에서 폴더를 골라 주세요',
    saveFailed: '설정을 저장하지 못했어요',
    runNow: '지금 백업',
    done: (name: string) => `${name} 파일로 저장했어요`,
    failed: '자동 백업을 저장하지 못했어요',
    last: '마지막 자동 백업',
    never: '아직 없어요',
  },
} as const;
