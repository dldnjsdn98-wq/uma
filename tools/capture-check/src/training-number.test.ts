/**
 * 육성 HUD 숫자(D86·D107)를 태블릿 실기기 프레임으로 지킨다. 안드로이드의 ML Kit은 여기서 돌릴 수 없으므로,
 * 글자 인식 엔진이 엉뚱한 답만 해도 남은 턴·스탯·Pt가 모두 맞아야 한다(모양으로 읽는다).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadPhoneProfiles,
  loadScreenProfiles,
  localAnalyzer,
  mergeProfiles,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import {
  binarizeForOcr,
  createFrameAnalyzer,
  createPooledOrbMatcher,
  readDigits,
  type OcrEngine,
  type RgbaImage,
} from '@uma/vision';
import {
  buildEventIndex,
  buildSkillDictionary,
  entryFromRecognition,
  replay,
  type TrainingEntry,
} from '@uma/domain/training';
import { loadCv, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture/tablet');
interface Hud {
  hp: number;
  hpMax: number;
  /** 훈련을 고른 화면: hp가 훈련 뒤의 값 */
  preview?: boolean;
  turnsLeft: number | null;
  stats: number[];
  skillPt: number;
}
const truth = (
  JSON.parse(fs.readFileSync(path.join(DIR, 'truth.json'), 'utf8')) as { hud: Record<string, Hud> }
).hud;
const names = Object.keys(truth);
/** '실전' 메인은 남은 턴이 없고 스탯 줄이 아래에 있다(D96) */
const RACE = 'tablet_hud_race.jpg';
const plain = names.filter((n) => n !== RACE);

async function load(name: string, width?: number): Promise<RgbaImage> {
  const s = sharp(path.join(DIR, name));
  const { data, info } = await (width ? s.resize({ width }) : s)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** 숫자를 늘 틀리게 읽는 엔진. 가장 넓은 칸인 시기 줄만 화면대로 읽는다(데뷔 전 턴 나누기에 쓰인다) */
const wrongOcr: OcrEngine = {
  recognize: async (image) => {
    const text = (image as RgbaImage).width > 300 ? '주니어급 데뷔 이전' : '7777';
    return { text, lines: [{ text, confidence: 99, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }] };
  },
  dispose: async () => undefined,
};

async function runEvents(frames: RgbaImage[]): Promise<RecognitionEvent[]> {
  const { cv } = await loadCv();
  const matcher = createPooledOrbMatcher(cv);
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  await createCapturePipeline({
    source: arraySource(
      frames.map((f) => async () => f),
      { intervalMs: 1000 / 3 },
    ),
    analyzer: localAnalyzer(createFrameAnalyzer({ matcher, templates: async () => [] })),
    profiles: mergeProfiles(loadScreenProfiles(), loadPhoneProfiles()),
    registry,
    ocr: wrongOcr,
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  matcher.dispose();
  return events;
}
const run = async (frames: RgbaImage[]) =>
  (await runEvents(frames)).flatMap((e) =>
    e.type === 'training-hud'
      ? [{ turnsLeft: e.turnsLeft, stats: e.stats, skillPt: e.skillPt }]
      : [],
  );
const wanted = ({ turnsLeft, stats, skillPt }: Pick<Hud, 'turnsLeft' | 'stats' | 'skillPt'>) => ({
  turnsLeft,
  stats,
  skillPt,
});

describe('육성 HUD 숫자: 태블릿 실기기 프레임', () => {
  it.each(names)('%s: 글자 인식과 상관없이 첫 프레임에 모두 맞는다', async (name) => {
    expect(await run([await load(name)])).toEqual([wanted(truth[name]!)]);
    // 받는 프레임이 더 작아도 같다
    expect(await run([await load(name, 540)])).toEqual([wanted(truth[name]!)]);
  });

  it.each(names)('%s: 체력 비율도 1 안에서 맞는다(D119)', async (name) => {
    const [e] = (await runEvents([await load(name)])).filter((x) => x.type === 'training-hud');
    const { hp, hpMax, preview } = truth[name]!;
    // 훈련을 고른 화면의 글자는 훈련 뒤의 값이다. 막대는 끝까지 차 있었으므로 지금 체력은 100(D114)
    const want = preview ? 100 : Math.round((hp / hpMax) * 100);
    expect(Math.abs((e!.energy ?? -100) - want)).toBeLessThanOrEqual(1);
  });

  it('턴이 이어지는 동안 틀린 값을 한 번도 내지 않고, 다음 프레임까지는 맞는 값이 된다', async () => {
    const order = [10, 9, 6, 5, 2].map((n) => `tablet_hud_left${String(n).padStart(2, '0')}.jpg`);
    const images = await Promise.all(order.map((n) => load(n)));
    const got = await run(images.flatMap((f) => [f, f]));
    const last = truth[order.at(-1)!]!;
    expect(got.at(-1)).toEqual(wanted(last));
    for (const e of got) {
      expect(order.map((n) => truth[n]!.turnsLeft)).toContain(e.turnsLeft);
      expect(order.map((n) => truth[n]!.skillPt)).toContain(e.skillPt);
      e.stats.forEach((v, i) => expect(order.map((n) => truth[n]!.stats[i])).toContain(v));
    }
  });
});

describe('인식기 → 상태 계산: 태블릿 실기기 프레임', () => {
  it('데뷔 전 턴마다 한 줄씩, 스탯과 Pt가 게임과 같다', async () => {
    const order = [10, 9, 6, 5, 2].map((n) => `tablet_hud_left${String(n).padStart(2, '0')}.jpg`);
    const images = await Promise.all(order.map((n) => load(n)));
    // 멈춘 화면처럼 같은 그림이 이어진다
    const events = await runEvents(images.flatMap((f) => [f, f, f]));
    const log: TrainingEntry[] = [];
    for (const e of events) {
      const x = entryFromRecognition(e);
      if (x) log.push({ ...x.body, key: x.key, seq: log.length + 1, at: e.at });
    }
    const state = replay(log, {
      skills: buildSkillDictionary([]),
      events: buildEventIndex({ supports: [], chara: null, common: null }),
    });
    const rows = state.turns
      .map(({ turnsLeft, stats, skillPt }) => ({ turnsLeft, stats, skillPt }))
      .sort((a, b) => b.turnsLeft! - a.turnsLeft!);
    expect(rows).toEqual(order.map((n) => wanted(truth[n]!)));
  });
});

describe('readDigits: 화면이 움직이는 순간', () => {
  // 태블릿 프레임(720×1148)의 스피드·파워·Pt 칸
  const cells = [
    { left: 98, top: 764, width: 62, height: 31, of: (h: Hud) => h.stats[0]! },
    { left: 306, top: 764, width: 58, height: 31, of: (h: Hud) => h.stats[2]! },
    { left: 580, top: 768, width: 72, height: 36, of: (h: Hud) => h.skillPt },
  ];
  const cut = async (name: string, { left, top, width, height }: (typeof cells)[0]) => {
    const data = await sharp(path.join(DIR, name))
      .extract({ left, top, width, height })
      .ensureAlpha()
      .raw()
      .toBuffer();
    return { width, height, data: new Uint8ClampedArray(data) };
  };
  const mix = (a: RgbaImage, b: RgbaImage, t: number): RgbaImage => ({
    ...a,
    data: a.data.map((v, i) => v * (1 - t) + b.data[i]! * t) as Uint8ClampedArray,
  });

  it('멈춘 칸은 확실하게 읽고, 두 값이 겹쳐 보이면 틀린 값을 확실하다고 하지 않는다', async () => {
    let mixed = 0;
    for (const cell of cells)
      for (const name of plain) {
        const a = await cut(name, cell);
        const want = String(cell.of(truth[name]!));
        // 48: 처음 읽을 때, 64: 같은 그림을 다시 읽어 확인할 때
        for (const height of [48, 64])
          expect(readDigits(binarizeForOcr(a, height)), name).toMatchObject({
            text: want,
            sure: true,
          });
        for (const other of plain) {
          const b = await cut(other, cell);
          for (const t of [0.2, 0.35, 0.5]) {
            const r = readDigits(binarizeForOcr(mix(a, b, t)));
            mixed++;
            if (r.sure) expect([want, String(cell.of(truth[other]!))]).toContain(r.text);
          }
        }
      }
    expect(mixed).toBe(cells.length * plain.length ** 2 * 3);
  }, 60_000);
});
