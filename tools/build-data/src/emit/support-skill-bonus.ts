/** 가진 스킬의 수만큼 강해지는 고유 효과: support-skill-bonus.json (T07 추천 덱, T21 육성 도우미) */
import * as S from '@uma/schema/data';
import type { SupportSkillBonusSource } from '../collect/support-skill-bonus';
import type { PerformanceOutput } from '../steps/performance';
import { buildSkillBonuses } from '../steps/support-skill-bonus';
import { GT, UT, legacy, source, type BuildContext } from './context';

export function emitSupportSkillBonus({ emit }: BuildContext, perf: PerformanceOutput): void {
  const src = source('support-skill-bonus.json') as SupportSkillBonusSource;
  emit(
    'support-skill-bonus.json',
    S.SupportSkillBonusFile,
    {
      schemaVersion: 1,
      meta: {
        sources: [
          { name: `${GT} 서포트 고유 효과`, url: src.source, checkedAt: src.collectedAt },
          {
            name: `${UT} 서포트 효과표`,
            url: 'https://xn--gck1f423k.xn--1bvt37a.tools',
            checkedAt: legacy('support-performance.json').checkedAt,
          },
        ],
        notes: [
          '가진 스킬의 수만큼 강해지는 고유 효과가 있는 서포트만. 두 출처의 스킬 종류·최대 개수·값이 같은지 빌드가 견준다',
          'unlockLevel 30 = SSR 0돌의 최대 레벨. 돌파와 상관없이 30레벨이면 열린다',
          '모름(출처에 없음): 고유 스킬·계승 고유 스킬·진화 스킬을 세는지, 금색과 하위 스킬을 함께 가졌을 때 몇 개로 세는지, 효과가 둘인 스킬(예: 속도와 회복)을 어느 쪽으로 세는지',
        ],
      },
      items: buildSkillBonuses(perf.detail, src.items),
    },
    { pretty: true },
  );
}
