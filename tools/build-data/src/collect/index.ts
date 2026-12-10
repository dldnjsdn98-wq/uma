/**
 * 신규 데이터 수집 골격(GOAL-02 코스, TRN-04 육성 이벤트, GOAL-03 스킬 효과).
 *
 *   pnpm --filter @uma/build-data collect -- <courses|training-events|skill-effects> [--out <폴더>] [--raw <data/raw>]
 *   pnpm --filter @uma/build-data collect -- training-events --source inven [--refresh|--refresh-all|--offline]
 *
 * 원칙
 * - 네트워크 수집 결과는 바로 generated에 쓰지 않는다. --out 폴더(저장소 밖 권장)에 초안을 만들고,
 *   사람이 확인한 뒤 tools/build-data/sources/ 스냅숏으로 옮겨 커밋한다 → build는 항상 오프라인·결정적.
 * - 요청 간격 1초 이상, User-Agent는 일반 이름, 출처·수집일을 파일에 남긴다(docs: tools/build-data/README.md).
 */
import { collectCourses } from './courses';
import { collectTrainingEvents } from './training-events';
import { collectSkillEffects } from './skill-effects';

export interface CollectOptions {
  out?: string;
  raw?: string;
  /** training-events 출처: 'inven'(기본, 출력 sources/training-events-kr) */
  source?: string;
  refresh?: boolean;
  refreshAll?: boolean;
  offline?: boolean;
}

export async function collect(name: string | undefined, opts: CollectOptions): Promise<void> {
  switch (name) {
    case 'courses':
      return collectCourses(opts);
    case 'training-events':
      return collectTrainingEvents(opts);
    case 'skill-effects':
      return collectSkillEffects(opts);
    default:
      throw new Error('수집 대상: courses | training-events | skill-effects');
  }
}
