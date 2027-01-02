/**
 * 육성 끝 `인자획득` 화면(D504). 실기기 사진은 저장소에 둘 수 없어, 공개된 재획득 캡처(폴드)를 태블릿 화면비로 옮긴 뒤
 * 제목과 아래 단추를 바꿔 같은 배치로 만든다. 줄 카드와 글자는 진짜 캡처의 것이다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCapturePipeline,
  createRecognizerRegistry,
  factorNamesOf,
  loadScreenProfiles,
  localAnalyzer,
  arraySource,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import { normalizeFactorName } from '@uma/domain/factors';
import {
  entryFromRecognition,
  replay,
  resultFactors,
  type TrainingEntry,
} from '@uma/domain/training';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { nodeOcr, ROOT } from './harness.ts';
import { FOLD_REROLL, reframe, type Image } from './reframe.ts';

const json = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const truth = json('fixtures/capture/fold/reroll-truth.json') as {
  rounds: Record<string, { name: string; stars: number }[]>;
  frames: Record<string, { round: number; first: number; last: number }>;
};
const factorNames = factorNamesOf(
  json('packages/data/generated/skills/index.json').items,
  json('packages/data/generated/factor-catalog.json'),
  json('packages/data/generated/factor-details.json').items,
);
const profiles = loadScreenProfiles();
const TABLET = { aspect: 1904 / 3040 };

/** 9:16 기준 자리를 넓은 화면의 픽셀로 */
const box = (img: Image, [x0, y0, x1, y1]: readonly [number, number, number, number]) => {
  const unit = (img.height * 9) / 16;
  const x = (v: number) => Math.round(img.width / 2 + (v - 0.5) * unit);
  return { x0: x(x0), x1: x(x1), y0: Math.round(y0 * img.height), y1: Math.round(y1 * img.height) };
};
type Area = Parameters<typeof box>[1];
function fill(img: Image, area: Area, color: readonly [number, number, number]) {
  const r = box(img, area);
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) img.data.set([...color, 255], (y * img.width + x) * 4);
}
/** from의 자리를 up만큼 위로 옮겨 그린다 */
function lift(img: Image, from: Image, area: Area, up: number) {
  const r = box(img, area);
  const dy = Math.round(up * img.height);
  for (let y = r.y0; y < r.y1; y++) {
    const o = (y * img.width + r.x0) * 4;
    img.data.set(from.data.subarray(o, o + (r.x1 - r.x0) * 4), ((y - dy) * img.width + r.x0) * 4);
  }
}
const WHITE = [255, 255, 255] as const;
const LIST: Area = [0.03, 0.1818, 0.97, 0.7256];

const reroll = async (name: string) =>
  (await reframe(`fold/${name}.jpg`, FOLD_REROLL, TABLET)).image;
const copy = (img: Image): Image => ({ ...img, data: new Uint8ClampedArray(img.data) });

/** 육성 랭크: 같은 틀에 목록 대신 가운데 휘장. 아래는 가운데 단추 하나 */
async function rankScreen(): Promise<Image> {
  const img = copy(await reroll('fold_reroll_r1_1'));
  fill(img, [0.03, 0.12, 0.99, 0.79], [243, 247, 255]);
  fill(img, [0.26, 0.15, 0.74, 0.47], [150, 120, 210]);
  return img;
}
/** 인자획득: 회차 제목과 쪽 점이 없고 목록이 위에서 시작한다. 아래는 [인자 재획득]과 [인자 확정] */
async function resultScreen(name: string): Promise<Image> {
  const from = await reroll(name);
  const img = copy(from);
  fill(img, [0.03, 0.09, 0.99, 0.79], WHITE);
  lift(img, from, LIST, 0.05);
  lift(img, from, [0.5, 0.73, 0.97, 0.785], 0.032);
  fill(img, [0.1, 0.885, 0.9, 0.96], [250, 250, 250]);
  fill(img, [0.08, 0.89, 0.47, 0.955], [238, 236, 242]);
  fill(img, [0.53, 0.89, 0.92, 0.955], [148, 214, 8]);
  return img;
}

const analyzer = () =>
  createFrameAnalyzer({
    matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
    templates: async () => [],
  });
/** occlusions = 우리 버블·패널이 덮은 자리(화면 비율) */
const kindOf = async (img: Image, occlusions: NormRect[] = []) => {
  const shown = copy(img);
  for (const o of occlusions) paint(shown, o);
  return (await analyzer().ingest(shown, { profiles, manualArea: null, occlusions })).kind;
};
/** 버블은 어두운 바탕에 밝은 글자라 덮은 자리의 무늬가 목록처럼 뚜렷하다 */
function paint(img: Image, [x, y, w, h]: NormRect) {
  const [x0, x1] = [Math.round(x * img.width), Math.round((x + w) * img.width)];
  const [y0, y1] = [Math.round(y * img.height), Math.round((y + h) * img.height)];
  for (let py = y0; py < y1; py++)
    for (let px = x0; px < x1; px++) {
      const text = (py - y0) % 16 < 5 && px - x0 > 4 && x1 - px > 4;
      img.data.set(text ? [240, 240, 245, 255] : [30, 32, 40, 255], (py * img.width + px) * 4);
    }
}
/** 목록의 왼쪽·오른쪽 가장자리에 붙인 버블 */
const BUBBLES: NormRect[] = [
  [0.02, 0.2, 0.12, 0.08],
  [0.86, 0.2, 0.12, 0.08],
];

describe('육성 끝 화면 가르기(D504)', () => {
  it('육성 랭크 화면은 같은 틀이어도 재획득이 아니다', async () => {
    expect(await kindOf(await rankScreen())).toBe('other');
  });

  it('인자획득 화면은 재획득과 다른 화면이다. 목록을 내려도 같다', async () => {
    for (const name of ['fold_reroll_r1_1', 'fold_reroll_r1_2', 'fold_reroll_r1_4'])
      expect(await kindOf(await resultScreen(name)), name).toBe('factor-result');
  });

  it('버블이 목록의 한쪽 가장자리를 덮어도 똑같이 가른다', async () => {
    for (const bubble of BUBBLES) {
      expect(await kindOf(await rankScreen(), [bubble])).toBe('other');
      expect(await kindOf(await resultScreen('fold_reroll_r1_1'), [bubble])).toBe('factor-result');
      expect(await kindOf(await reroll('fold_reroll_r1_1'), [bubble])).toBe('factor-reroll');
    }
  });

  it('재획득 화면은 태블릿에서도 그대로 재획득이다', async () => {
    for (const name of Object.keys(truth.frames))
      expect(await kindOf(await reroll(name)), name).toBe('factor-reroll');
  });
});

describe('인자획득 화면 읽기(D504)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  let screens: Image[];
  beforeAll(async () => {
    screens = await Promise.all(
      ['fold_reroll_r1_1', 'fold_reroll_r1_2'].map((name) => resultScreen(name)),
    );
  });

  it('육성 도우미가 읽은 줄이 본인의 결과 인자 한 묶음이 된다', async () => {
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const events: RecognitionEvent[] = [];
    await createCapturePipeline({
      source: arraySource(
        screens.flatMap((img) => Array.from({ length: 3 }, () => async () => copy(img))),
        { intervalMs: 500 },
      ),
      analyzer: localAnalyzer(analyzer()),
      profiles,
      registry,
      ocr,
      recognizer: { factorNames },
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => events.push(e),
    }).run();

    const log = new Map<string, TrainingEntry>();
    for (const e of events) {
      const entry = entryFromRecognition(e);
      if (!entry) continue;
      const seq = log.get(entry.key)?.seq ?? log.size + 1;
      log.set(entry.key, { key: entry.key, at: 0, seq, ...entry.body } as TrainingEntry);
    }
    const entries = [...log.values()];
    const { people, dropped } = resultFactors(replay(entries).factors, entries);
    expect(people).toHaveLength(1);
    expect(dropped).toBe(0);
    const last = Math.max(
      ...['fold_reroll_r1_1', 'fold_reroll_r1_2'].map((n) => truth.frames[n]!.last),
    );
    const want = truth.rounds['1']!.slice(0, last + 1);
    const got = new Map(people[0]!.map((f) => [normalizeFactorName(f.name!), f.stars]));
    // 틀리게 읽은 칸은 없어야 한다
    for (const [name, stars] of got)
      expect(want.find((w) => normalizeFactorName(w.name) === name)?.stars, name).toBe(stars);
    for (const w of want.slice(0, 3))
      expect(got.has(normalizeFactorName(w.name)), w.name).toBe(true);
    expect(got.size).toBeGreaterThanOrEqual(want.length - 2);
  }, 120_000);
});
