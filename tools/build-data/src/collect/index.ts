/**
 * 신규 데이터 수집 골격(GOAL-02 코스, TRN-04 육성 이벤트, GOAL-03 스킬 효과).
 *
 *   pnpm --filter @uma/build-data collect -- <courses|training-events|skill-effects> [--out <폴더>] [--raw <data/raw>]
 *   pnpm --filter @uma/build-data collect -- training-events --source inven [--refresh-all|--offline]
 *   pnpm --filter @uma/build-data collect -- choiceless-events --owners <서포트 id,…>   (새 서포트의 선택지 없는 이벤트, GameTora)
 *   pnpm --filter @uma/build-data collect -- kr-presence [--offline]   (인벤 목록으로 한국 출시 여부)
 *   pnpm --filter @uma/build-data collect -- races   (GameTora 레이스 목록·육성 일정 → sources/races.json)
 *   pnpm --filter @uma/build-data collect -- releases   (GameTora 카드·서포트 출시일 → sources/releases.json)
 *   pnpm --filter @uma/build-data collect -- skill-evolutions   (GameTora 진화 스킬 → 원래 스킬 → sources/skill-evolutions.json)
 *   pnpm --filter @uma/build-data collect -- fan-goals   (GameTora 육성마의 팬 수 목표 → sources/fan-goals.json)
 *   pnpm --filter @uma/build-data collect -- skill-groups [--check]   (GameTora 스킬 조건·시간·효과의 한국 서버 지금 값 → sources/skill-groups.json. --check는 다른 수만 알린다)
 *   pnpm --filter @uma/build-data collect -- support-skill-bonus   (GameTora 가진 스킬의 수만큼 강해지는 고유 효과 → sources/support-skill-bonus.json)
 *   pnpm --filter @uma/build-data collect -- race-events   (GameTora 챔피언스 미팅·리그 오브 히어로스 일정 → sources/race-events.json)
 *   pnpm --filter @uma/build-data collect -- utools-margins [--refresh]   (u-tools 코스별 마신차, 2초 간격·이어받기)
 *   pnpm --filter @uma/build-data collect -- future-sheet --src <시트.xlsx> | future-news   (미래시, T14)
 *
 * 원칙
 * - 네트워크 수집 결과는 바로 generated에 쓰지 않는다. --out 폴더(저장소 밖 권장)에 초안을 만들고,
 *   사람이 확인한 뒤 tools/build-data/sources/ 스냅숏으로 옮겨 커밋한다 → build는 항상 오프라인·결정적.
 * - 요청 간격 1초 이상, User-Agent는 일반 이름, 출처·수집일을 파일에 남긴다(docs: tools/build-data/README.md).
 */
import { collectCourses } from './courses';
import { collectTrainingEvents } from './training-events';
import { collectSkillEffects } from './skill-effects';
import { collectUtoolsMargins } from './utools-margins';
import type { CollectOptions } from './types';

export type { CollectOptions } from './types';

export async function collect(name: string | undefined, opts: CollectOptions): Promise<void> {
  switch (name) {
    case 'future-sheet': {
      if (!opts.src) throw new Error('--src <미래시 계산기 xlsx>가 필요합니다');
      const { convertSheet } = await import('../future/sheet');
      return convertSheet(opts.src, { out: opts.out });
    }
    case 'future-news': {
      const { collectFutureNews } = await import('../future/collect-news');
      return collectFutureNews({ out: opts.out });
    }
    case 'courses':
      return collectCourses(opts);
    case 'training-events':
      return collectTrainingEvents(opts);
    case 'skill-effects':
      return collectSkillEffects(opts);
    case 'utools-margins':
      return collectUtoolsMargins(opts);
    case 'support-skill-bonus': {
      const { collectSupportSkillBonus } = await import('./support-skill-bonus');
      return collectSupportSkillBonus();
    }
    case 'skill-groups': {
      const { collectSkillGroups } = await import('./skill-groups');
      return collectSkillGroups(opts);
    }
    case 'fan-goals': {
      const { collectFanGoals } = await import('./fan-goals');
      return collectFanGoals();
    }
    case 'races': {
      const { collectRaces } = await import('./races');
      return collectRaces();
    }
    case 'releases': {
      const { collectReleases } = await import('./releases');
      return collectReleases();
    }
    case 'skill-evolutions': {
      const { collectSkillEvolutions } = await import('./skill-evolutions');
      return collectSkillEvolutions();
    }
    case 'race-events': {
      const { collectRaceEvents } = await import('./race-events');
      return collectRaceEvents();
    }
    case 'choiceless-events': {
      const { collectChoicelessEvents } = await import('./choiceless-events');
      return collectChoicelessEvents(opts);
    }
    case 'kr-presence': {
      const { collectKrPresence } = await import('./kr-presence');
      await collectKrPresence(opts);
      return;
    }
    default:
      throw new Error(
        '수집 대상: courses | training-events | choiceless-events | skill-effects | utools-margins | kr-presence | races | fan-goals | releases | support-skill-bonus | skill-groups | skill-evolutions | race-events | future-sheet | future-news',
      );
  }
}
