/**
 * APK 143 태블릿 점검(D330~D334)을 실기기 원본 캡처로 지킨다. 원본을 앱처럼 필터 없는 겹선형으로 줄이고, 1픽셀 미만으로 밀고,
 * JPEG 90을 거친다: 고치기 전 코드는 이 조건에서만 못 읽었다. 정답은 truth-143.json. APK 148의 작은 추가 상승량(D371)도
 * 같은 조건으로 본다(truth-148.json).
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type OcrEngine, type RgbaImage } from '@uma/vision';
import { deviceFrames, type Phase } from './device-frames.ts';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
interface Menu {
  selected: string;
  gains: number[] | null;
  /** 큰 숫자 위의 작은 추가분 */
  extraGains: number[] | null;
  extraSkillPt: number;
  skillPt: number;
  failRate: number | null;
  occlusions: string[];
}
const readTruth = (file: string) =>
  JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')) as {
    occlusions: Record<string, NormRect>;
    menus: Record<string, Menu>;
  };
const truth = readTruth('truth-143.json');
const PHASES: Phase[] = [
  [0, 0],
  [0.25, 0],
  [0.5, 0.5],
  [0.75, 0.5],
];

async function run(
  images: RgbaImage[],
  occlusions: NormRect[],
  ocr: OcrEngine | null,
): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  await createCapturePipeline({
    source: arraySource(
      images.map((image) => async () => image),
      { intervalMs: 400 },
    ),
    analyzer: localAnalyzer(
      createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      }),
    ),
    profiles: loadScreenProfiles(),
    registry,
    ocr,
    occlusions: () => occlusions,
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}
const still = (image: RgbaImage) => [image, image, image];
const bubble = truth.occlusions['bubble']!;

describe('APK 143·148 훈련 메뉴(D330·D334·D371)', () => {
  it.each(Object.entries({ ...truth.menus, ...readTruth('truth-148.json').menus }))(
    '%s: 틀린 값이 없고, 실패율과 상승량을 읽는다',
    async (name, want) => {
      const covered = want.occlusions.map((o) => truth.occlusions[o]!);
      const cells = [
        ...(want.gains?.map((v, i) => v + want.extraGains![i]!) ??
          Array.from({ length: 5 }, () => null)),
        want.skillPt + want.extraSkillPt,
        want.failRate,
      ];
      let empty = 0;
      for (const image of await deviceFrames(path.join(DIR, name), PHASES)) {
        const events = await run(still(image), covered, null);
        const got = events.findLast((e) => e.type === 'training-menu')!;
        expect(got.selected).toBe(want.selected);
        [...got.gains, got.skillPt, got.failRate].forEach((v, i) => {
          if (v === null && cells[i] !== null) empty++;
          else expect(v, `${i}`).toBe(cells[i]);
        });
      }
      expect(empty).toBeLessThanOrEqual(1);
    },
    60_000,
  );
});

describe('APK 143 목표 칸(D331)', () => {
  it('앞으로 3,798명', async () => {
    for (const image of await deviceFrames(path.join(DIR, 'tablet_main143_fans.jpg'), PHASES)) {
      const hud = (await run(still(image), [bubble], null)).findLast(
        (e) => e.type === 'training-hud',
      )!;
      expect(hud.turnsLeft).toBe(13);
      expect(hud.goal).toMatchObject({ status: 'short', fansLeft: 3798 });
    }
  }, 60_000);
});

describe.skipIf(!hasKoreanFont)('APK 143 글자(D332·D333)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());

  it("왼쪽 위 칸이 '실전'이면 남은 턴은 0이다", async () => {
    for (const image of await deviceFrames(path.join(DIR, 'tablet_main143_raceday.jpg'), PHASES)) {
      const hud = (await run(still(image), [bubble], ocr)).findLast(
        (e) => e.type === 'training-hud',
      )!;
      expect(hud.turnsLeft).toBe(0);
    }
  }, 120_000);

  it('확인 창의 두 스킬을 완료 창에서 배운 것으로 낸다', async () => {
    const one: Phase[] = [[0.25, 0.5]];
    const [skills] = await deviceFrames(path.join(DIR, 'tablet_skill_buy_selected.jpg'), [[0, 0]]);
    const [confirm] = await deviceFrames(path.join(DIR, 'tablet_learn143_confirm.jpg'), one);
    const [done] = await deviceFrames(path.join(DIR, 'tablet_learn143_done.jpg'), one);
    const events = await run([skills!, confirm!, confirm!, done!, done!], [bubble], ocr);
    const learned = events.flatMap((e) =>
      e.type === 'training-skill' && e.acquired ? [e.name?.replace(/\s/g, '')] : [],
    );
    expect(learned).toEqual(['한줄기질풍', '투쟁심']);
  }, 120_000);
});
