/**
 * 스탯 상한과 양호실(T31 H1·H2)을 저장소의 태블릿·폴드 캡처 전부로 지킨다. 큰 캡처는 앱이 처리하는 크기로 줄인 프레임이다.
 * 둘 다 글자 인식 엔진을 쓰지 않으므로 엔진 없이 읽는다.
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
import type { NormRect } from '@uma/schema/capture';
import {
  createFrameAnalyzer,
  createPooledOrbMatcher,
  type OcrEngine,
  type RgbaImage,
} from '@uma/vision';
import { deviceFrames, WIDTH } from './device-frames.ts';
import { loadCv, ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture');
interface Screen {
  caps: (number | null)[];
  infirmary?: boolean;
}
const { screens } = JSON.parse(fs.readFileSync(path.join(DIR, 'truth-caps.json'), 'utf8')) as {
  screens: Record<string, Screen>;
};
/** 큰 태블릿 캡처를 줄일 때 픽셀이 놓이는 자리 */
const PHASES = [
  [0, 0],
  [0.5, 0.5],
  [0.3, 0.8],
] as const;
/** 접은 화면의 안전 영역(상단 인셋 제외) */
const FOLD_SAFE: NormRect = [0, 101 / 2520, 1, 1 - 101 / 2520];

async function frames(name: string): Promise<RgbaImage[]> {
  const file = path.join(DIR, name);
  const { width } = await sharp(file).metadata();
  if (width === 1904) return deviceFrames(file, PHASES);
  const image = name.startsWith('fold') ? sharp(file).resize({ width: WIDTH }) : sharp(file);
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const shot = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
  return PHASES.map(() => shot);
}

type Hud = Extract<RecognitionEvent, { type: 'training-hud' }>;
interface ReadOptions {
  occlusions?: NormRect[] | undefined;
  fold?: boolean;
  ocr?: OcrEngine;
  /** i번째로 준 화면을 읽기 전에 부른다 */
  onShot?: (i: number) => void;
}
const INTERVAL = 500;
async function read(
  shots: RgbaImage[],
  { occlusions = [], fold = false, ocr, onShot }: ReadOptions = {},
): Promise<Hud[]> {
  const { cv } = await loadCv();
  const matcher = createPooledOrbMatcher(cv);
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const huds: Hud[] = [];
  await createCapturePipeline({
    source: arraySource(
      shots.map((s, i) => async () => {
        onShot?.(i);
        return { ...s, data: new Uint8ClampedArray(s.data) };
      }),
      { intervalMs: INTERVAL },
    ),
    analyzer: localAnalyzer(createFrameAnalyzer({ matcher, templates: async () => [] })),
    profiles: mergeProfiles(loadScreenProfiles(), loadPhoneProfiles()),
    registry,
    ocr: ocr ?? null,
    sampler: { fps: 2, skipSimilar: false },
    occlusions: () => occlusions,
    ...(fold && { areaCandidates: () => [FOLD_SAFE] }),
    onEvent: (e) => {
      if (e.type === 'training-hud') huds.push(e);
    },
  }).run();
  matcher.dispose();
  return huds;
}
const isFold = (name: string) => path.basename(name).startsWith('fold');

describe('스탯 상한과 양호실(T31)', () => {
  it('저장소의 육성 메인·훈련 메뉴 전부: 틀리게 읽은 칸이 없다', async () => {
    const wrong: string[] = [];
    const unread: string[] = [];
    for (const [name, { caps, infirmary }] of Object.entries(screens)) {
      const shots = await frames(name);
      const huds = await read(shots, { fold: isFold(name) });
      for (const e of huds) {
        e.statCaps?.forEach((v, i) => {
          if (v !== null && v !== caps[i]) wrong.push(`${name}/${i}: ${v}`);
        });
        if (e.infirmary !== undefined && e.infirmary !== infirmary)
          wrong.push(`${name}: infirmary ${e.infirmary}`);
      }
      const last = huds.at(-1);
      caps.forEach((v, i) => {
        if (v !== null && last?.statCaps?.[i] !== v) unread.push(`${name}/${i}`);
      });
      if (infirmary !== undefined && last?.infirmary !== infirmary)
        unread.push(`${name}: infirmary`);
    }
    expect(wrong).toEqual([]);
    // 못 읽는 것은 우리 안내의 그림자가 스탯 줄에 드리운 화면과, 심하게 압축된 폴드 캡처의 한 칸이다
    expect(unread).toEqual([
      ...[0, 1, 2, 3, 4].map((i) => `tablet/tablet_main143_raceday.jpg/${i}`),
      'fold/unfold_training_16.jpg/3',
    ]);
  }, 300_000);

  const shot = async (name: string) => (await frames(`tablet/tablet_${name}.jpg`))[0]!;

  /** 턴마다 같은 화면을 세 번씩 보였을 때, 턴이 끝날 때의 스피드 상한. 시기는 정해 준 글자로 읽힌다 */
  async function speedCaps(turns: { date: string; image: RgbaImage }[]) {
    let date = '';
    // 가장 넓은 칸이 시기 줄이다. 다른 글자는 모두 못 읽는다
    const recognize = async (image: { width?: number }) => {
      const text = (image.width ?? 0) > 300 ? date : '';
      return { text, lines: [{ text, confidence: 90, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }] };
    };
    const steps = turns.flatMap((t) => [t, t, t]);
    const huds = await read(
      steps.map((t) => t.image),
      {
        ocr: { recognize, dispose: async () => undefined } as OcrEngine,
        onShot: (i) => (date = steps[i]!.date),
      },
    );
    return turns.map(
      (_, k) => huds.findLast((e) => e.at < (k + 1) * 3 * INTERVAL)?.statCaps?.[0] ?? null,
    );
  }

  it('오른 상한은 받고, 줄어든 값은 받지 않는다. 새 육성이면 처음부터 읽는다', async () => {
    const [low, high, debut] = await Promise.all(
      ['menu132_30_power', 'menu132_33_speed', 'hud_left09'].map(shot),
    );
    expect(
      await speedCaps([
        { date: '클래식급 7월 전반', image: low! },
        { date: '클래식급 7월 후반', image: high! },
        { date: '클래식급 8월 전반', image: low! },
        { date: '주니어급 데뷔 이전', image: debut! },
      ]),
    ).toEqual([1850, 1851, 1851, 1850]);
  }, 120_000);

  it('한 번 읽은 값은 내지 않는다', async () => {
    const huds = await read([await shot('menu132_30_power')]);
    expect(huds[0]!.stats[0]).not.toBeNull();
    expect(huds[0]!.statCaps).toBeUndefined();
  }, 60_000);

  describe('양호실', () => {
    const NAME = 'main152_race_gain';
    /** 양호실 단추가 있는 자리(정규화) */
    const BUTTON: NormRect = [0.09, 0.835, 0.2, 0.1];
    /** 단추 자리의 밝기를 바꾼 화면. 켜진 캡처가 아직 없어, 꺼진 단추를 밝게 해서 본다 */
    const lit = async (gain: number): Promise<RgbaImage> => {
      const img = await shot(NAME);
      const data = new Uint8ClampedArray(img.data);
      const [x, y, w, h] = BUTTON;
      for (let v = Math.round(y * img.height); v < (y + h) * img.height; v++)
        for (let u = Math.round(x * img.width); u < (x + w) * img.width; u++)
          for (let c = 0; c < 3; c++) data[(v * img.width + u) * 4 + c]! *= gain;
      return { ...img, data };
    };
    const last = async (img: RgbaImage, occlusions?: NormRect[]) =>
      (await read([img], { occlusions })).at(-1)!;

    it('옆 단추만큼 밝을 때만 켜졌다고 하고, 어중간하면 모른다고 한다', async () => {
      expect((await last(await lit(1))).infirmary).toBe(false);
      expect((await last(await lit(2))).infirmary).toBe(true);
      expect(await last(await lit(1.25))).not.toHaveProperty('infirmary');
    }, 60_000);

    it('가려졌거나 훈련 메뉴면 칸이 없다', async () => {
      expect(await last(await shot(NAME), [BUTTON])).not.toHaveProperty('infirmary');
      expect(await last(await shot('menu132_30_power'))).not.toHaveProperty('infirmary');
    }, 60_000);
  });
});
