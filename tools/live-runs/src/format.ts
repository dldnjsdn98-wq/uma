/** 파일 여섯 개의 칸. 형식은 docs/live-runs-format.md가 정한다 */
export interface FileSpec {
  /** 없으면 읽을 수 없는 칸 */
  need: readonly string[];
  /** 없으면 '모름'으로 읽는 칸 */
  more: readonly string[];
}

const STATS = ['스피드', '스태미나', '파워', '근성', '지능'] as const;
export const STAT_NAMES: readonly string[] = STATS;

export const FILES = {
  육성정보: {
    need: ['육성번호', '시나리오', '목적', '육성마'],
    more: [
      '링크',
      '채널',
      '서버',
      '목표대회',
      '목표스탯',
      '핵심스킬',
      ...[1, 2, 3, 4, 5, 6].map((n) => `서포트${n}`),
      '최종스탯',
      '편집',
      '분석모델',
    ],
  },
  턴: {
    need: ['육성번호', '턴', '남은턴', '체력', '의욕', ...STATS, '스킬Pt', '행동', '대상'],
    more: [
      '시각',
      '목표칸',
      '평가회남은턴',
      '섬특훈권',
      '섬특훈우정',
      '섬특훈힌트',
      '이유',
      '이유시각',
      '확신',
      '비고',
    ],
  },
  훈련: {
    need: ['육성번호', '턴', '남은턴', '훈련', '눌러봄', ...STATS, '스킬Pt', '실패율'],
    more: [
      '우정훈련',
      '우정인원',
      '쌓을인원',
      '서포트수',
      '힌트',
      '힌트카드',
      '건설Pt',
      '건설남은Pt',
      '건설목표',
    ],
  },
  이벤트: {
    need: ['육성번호', '턴', '이벤트', '고른번호'],
    more: [
      '남은턴',
      '시각',
      '카드',
      '체력',
      '의욕',
      ...[1, 2, 3, 4, 5].map((n) => `선택지${n}`),
      '결과',
      '이유',
    ],
  },
  스킬: {
    need: ['육성번호', '턴', '종류', '스킬'],
    more: ['남은턴', '시각', '힌트Lv', '쓴Pt', '출처'],
  },
  판단기준: {
    need: ['시나리오', '권하는행동'],
    more: ['링크', '시각', '채널', '서버', '목적', '시기', '상황', '하지말것', '이유', '확신'],
  },
} as const satisfies Record<string, FileSpec>;
export type FileName = keyof typeof FILES;
export const FILE_NAMES = Object.keys(FILES) as FileName[];
