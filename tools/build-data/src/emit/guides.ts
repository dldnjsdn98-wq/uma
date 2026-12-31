/** 공략(T08): guides/*, 매니페스트, 시나리오 기믹 */
import path from 'node:path';
import * as S from '@uma/schema/data';
import { guidePath } from '@uma/data';
import { SOURCES } from '../paths';
import {
  checkGuide,
  convertLegacyCampaign,
  convertLegacyRevision,
  guideEntry,
  readAuthoredGuides,
  type GuideRefs,
} from '../steps/guides';
import { cmpStr } from '../util';
import { formatIssues, legacy, optionalSource, type BuildContext } from './context';

/**
 * legacy 공략 2종은 변환하고, sources/guides/{eventId}/{slug}.json(직접 작성)을 모은다.
 * 같은 키면 직접 작성한 파일이 이긴다.
 */
function readGuideInputs(): Map<string, { value: unknown; where: string }> {
  const guideInputs = new Map<string, { value: unknown; where: string }>();
  for (const [f, convert] of [
    ['cm39-guide.json', convertLegacyCampaign],
    ['leader-guide-6191261.json', convertLegacyRevision],
  ] as const) {
    const g = convert(legacy(f));
    guideInputs.set(g.key, { value: g, where: `legacy/${f}` });
  }
  for (const a of readAuthoredGuides(path.join(SOURCES, 'guides')))
    guideInputs.set(a.key, { value: a.value, where: path.relative(SOURCES, a.file) });
  return guideInputs;
}

/** 공략 본문과 매니페스트(키 순서) */
export function emitGuides({ emit }: BuildContext, refs: GuideRefs): void {
  const guides: S.GuideFile[] = [];
  for (const [key, { value, where }] of [...readGuideInputs()].sort(([a], [b]) => cmpStr(a, b))) {
    const parsed = S.GuideFile.safeParse(value);
    if (!parsed.success) throw new Error(`공략 형식 오류: ${where}\n${formatIssues(parsed.error)}`);
    if (parsed.data.key !== key) throw new Error(`공략 ${where}: key는 파일 경로와 같은 '${key}'`);
    const errors = checkGuide(parsed.data, refs);
    if (errors.length) throw new Error(errors.join('\n'));
    guides.push(parsed.data);
    emit(guidePath(key), S.GuideFile, parsed.data, { items: null });
  }
  emit(
    'guides/manifest.json',
    S.GuidesManifest,
    {
      schemaVersion: 1,
      meta: {
        sources: [{ name: '커뮤니티 공략(디시 우마무스메 갤러리 등)' }],
        notes: [
          '공략 본문은 GuideFile v3(v2도 읽힘). 새 공략은 tools/build-data/sources/guides/{eventId}/{slug}.json에 추가(packages/features/guides/README.md)',
        ],
      },
      items: guides.map((g) => guideEntry(g, guidePath(g.key))),
    },
    { pretty: true },
  );
}

/**
 * 시나리오 기믹 공략(GDE-04, T08). 원본은 sources/scenario-gimmicks.json(직접 작성). 없으면 빈 목록.
 * 시나리오 순서 → 시점 순서로 정렬
 */
export function emitScenarioGimmicks({ emit }: BuildContext): void {
  const src = optionalSource('scenario-gimmicks.json');
  // 파일이 있는데 items가 없으면 빈 목록으로 넘기지 않고 실패한다
  const gimmicks: S.ScenarioGimmick[] = src ? src.items : [];
  emit(
    'guides/scenario-gimmicks.json',
    S.ScenarioGimmicksFile,
    {
      schemaVersion: 1,
      meta: {
        sources: [{ name: '공개 공략 요약(인벤·나무위키 등, 항목마다 원문 링크)' }],
        notes: [
          '원문 문장을 옮기지 않고 항목으로 요약. 기믹마다 source·checkedAt 필수. 작성법은 packages/features/guides/README.md',
        ],
      },
      items: [...gimmicks].sort((a, b) => cmpStr(a.scenarioId, b.scenarioId) || cmpStr(a.id, b.id)),
    },
    { pretty: true },
  );
}
