/**
 * 전체 코드 점검 3차에서 나온 것(T03 D228~D232)을 태블릿 실기기 캡처로 지킨다: 창이 제목·[돌아간다]를 가린 채 화면이
 * 바뀌는 때.
 */
import path from 'node:path';
import sharp from 'sharp';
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
import { parseHintText } from '@uma/domain/training';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer, type OcrEngine, type RgbaImage } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';

async function load(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .resize({ width: 720, height: 1148, fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
interface Shot {
  image: RgbaImage;
  windows?: NormRect[];
}
const times = (n: number, image: RgbaImage, ...windows: NormRect[]): Shot[] =>
  Array.from({ length: n }, () => ({ image, windows }));

async function run(shots: Shot[], ocr: OcrEngine | null): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let index = -1;
  await createCapturePipeline({
    source: arraySource(
      shots.map(({ image }, k) => async () => {
        index = k;
        return image;
      }),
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
    occlusions: () => shots[index]?.windows ?? [],
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}
const only = <T extends RecognitionEvent['type']>(events: RecognitionEvent[], type: T) =>
  events.filter((e): e is Extract<RecognitionEvent, { type: T }> => e.type === type);
const hangul = (s: string | null) => (s ?? '').replace(/[^가-힣]/g, '');
/** [돌아간다] 위의 버블 */
const ON_BACK: NormRect = [0.005, 0.91, 0.071, 0.045];

describe.skipIf(!hasKoreanFont)('패널이 제목을 조금 가린 채 다음 이벤트로 넘어감(D228)', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  /** 제목 칸의 아랫부분에 걸친 패널 */
  const panel: NormRect = [0.2, 0.2175, 0.5, 0.3];

  it.each([1, 2])(
    '제목을 %i번 읽은 뒤에 열려도 다음 이벤트를 새 key로 낸다. 닫아도 앞 이벤트의 기록은 그대로다',
    async (n) => {
      const [a, b] = [await load('event_support_sr'), await load('event_support_r')];
      const events = only(
        await run(
          [...times(n, a), ...times(3, a, panel), ...times(6, b, panel), ...times(5, b)],
          ocr,
        ),
        'training-event',
      );
      const first = events[0]!.key;
      for (const e of events.filter((e) => e.key === first))
        expect(hangul(e.title)).toBe('프린세스도주');
      expect(new Set(events.map((e) => e.key)).size).toBe(2);
      expect(hangul(events.at(-1)!.title)).toBe('꽃집에서의페이지');
    },
    60_000,
  );
});

describe('버블이 [돌아간다]를 가림(D230)', () => {
  it.each(['train_b_wit', 'train_b_speed', 'menu132_37_camp'])(
    '%s: 결정 화살표로 훈련 메뉴인 것을 안다',
    async (name) => {
      const image = await load(name);
      const plain = await run(times(8, image), null);
      const covered = await run(times(8, image, ON_BACK), null);
      expect(only(plain, 'training-menu').length).toBeGreaterThan(0);
      expect(only(covered, 'training-menu')).toEqual(only(plain, 'training-menu'));
      // 체력도 예고값이 아니다
      expect(only(covered, 'training-hud').map((e) => e.energy)).toEqual(
        only(plain, 'training-hud').map((e) => e.energy),
      );
    },
    30_000,
  );

  it.each(['hud_left02', 'hud_left05', 'hud_left09', 'hud_race', 'island_training_15'])(
    '%s: 훈련 메뉴가 아닌 화면은 가려져도 메뉴로 보지 않는다',
    async (name) => {
      const events = await run(times(6, await load(name), ON_BACK), null);
      expect(only(events, 'training-menu')).toEqual([]);
    },
    30_000,
  );
});

describe('메뉴를 나온 뒤의 체력(D231)', () => {
  it('패널이 [돌아간다]를 가린 채 다음 턴이 되어도 새 체력을 읽는다', async () => {
    const [menu, other, main] = [
      await load('train_a_speed'),
      await load('start'),
      await load('hud_left09'),
    ];
    const panel: NormRect = [0.005, 0.88, 0.4, 0.1];
    const alone = only(await run(times(4, main), null), 'training-hud').at(-1)!.energy;
    const events = await run(
      [...times(4, menu), ...times(2, other), ...times(4, main, panel)],
      null,
    );
    const hud = only(events, 'training-hud');
    expect(hud[0]!.energy).not.toBe(alone);
    expect(hud.at(-1)!.energy).toBe(alone);
  }, 30_000);
});

describe('버블이 [돌아간다]를 가린 채 메뉴에서 바로 메인으로(D235)', () => {
  it('화살표가 이어서 없으면 나온 것으로 보고 새 체력을 읽는다', async () => {
    const [menu, main] = [await load('train_a_speed'), await load('hud_left09')];
    const events = await run([...times(4, menu, ON_BACK), ...times(6, main, ON_BACK)], null);
    expect(events.filter((e) => e.type === 'screen')).toHaveLength(1);
    expect(only(events, 'training-hud').at(-1)!.energy).toBe(58);
  }, 30_000);

  it('훈련을 바꿔 누르는 동안 화살표가 잠깐 없어도 같은 메뉴다', async () => {
    const [speed, wit] = [await load('train_a_speed'), await load('train_a_wit')];
    const data = new Uint8ClampedArray(speed.data);
    for (let y = 975; y < 1045; y++)
      for (let x = 55; x < 140; x++) data.set([90, 140, 60, 255], (y * 720 + x) * 4);
    const between = { ...speed, data };
    const menus = only(
      await run(
        [...times(3, speed, ON_BACK), ...times(2, between, ON_BACK), ...times(3, wit, ON_BACK)],
        null,
      ),
      'training-menu',
    );
    expect(new Set(menus.map((e) => e.key.split(':')[0])).size).toBe(1);
    expect(new Set(menus.map((e) => e.selected))).toEqual(new Set(['speed', 'wit']));
  }, 30_000);

  it('섬 특훈을 고른 메뉴도 메뉴다', async () => {
    const [speed, island] = [await load('train_a_speed'), await load('island_training_15')];
    const menus = only(
      await run(
        [...times(3, speed, ON_BACK), ...times(5, island, ON_BACK), ...times(3, speed, ON_BACK)],
        null,
      ),
      'training-menu',
    );
    expect(new Set(menus.map((e) => e.key))).toEqual(new Set(['m1:speed']));
  }, 30_000);
});

describe('끝까지 못 읽는 칸이 있을 때(D232)', () => {
  it('읽는 횟수를 다 쓴 프레임에서 정해진 우정도 내보낸다', async () => {
    const image = await load('train_b_speed');
    /** 상승량 줄의 x0~x1을 지운 그림 */
    const without = (x0: number, x1: number): RgbaImage => {
      const data = new Uint8ClampedArray(image.data);
      for (let y = 690; y < 742; y++)
        for (let x = x0; x < x1; x++) data.set([120, 120, 120, 255], (y * 720 + x) * 4);
      return { ...image, data };
    };
    // 버블이 스킬 Pt의 상승량을 덮어 끝까지 못 읽는다. 다섯째·여섯째 프레임은 서로 다르게 읽혀 값을 내지 못한다
    const onPt: NormRect = [0.8, 0.6, 0.12, 0.045];
    const shots = [
      ...times(4, image, onPt),
      ...times(1, without(250, 560), onPt),
      ...times(1, without(40, 560), onPt),
      ...times(5, image, onPt),
    ];
    const menus = only(await run(shots, null), 'training-menu');
    expect(menus[0]!.skillPt).toBeNull();
    expect(menus[0]!.friendshipButtons).toEqual([null, null, null, null, null]);
    expect(menus.at(-1)!.friendshipButtons).toEqual([false, false, false, false, false]);
    expect(menus.at(-1)!.gains).toEqual(menus[0]!.gains);
  }, 30_000);
});

describe('인자 계승: 오른 값을 한 번은 못 읽었을 때(D236)', () => {
  const RESULT = /inherit/;
  /** 창 그림마다 정한 글자를 돌려주는 가짜 글자 인식. 창에는 줄이 셋 있다 */
  const reader = (pages: string[][]) => {
    let n = 0;
    return {
      recognize: async () => {
        const text = pages[Math.floor(n / 3)]?.[n % 3] ?? '';
        n++;
        return { text, confidence: 90, lines: [{ text, confidence: 90 }], words: [] };
      },
      dispose: async () => {},
    } as unknown as OcrEngine;
  };
  const [known, unknown] = ['「발판」의 힌트 Lv이 3 올랐다', '「발판」의 힌트 Lv이 올랐다'];
  const first = '지능 상한이 4 올랐다';
  const second = '지능이(가) 17 올랐다';

  it.each([
    ['숫자 먼저', known, unknown],
    ['숫자 없이 먼저', unknown, known],
  ])(
    '%s: 받는 쪽의 힌트는 Lv 3이다',
    async (_name, a, b) => {
      const pages = [
        [first, second, a],
        [second, b, '「페이스 업」의 힌트 Lv이 1 올랐다'],
      ];
      const shots = [
        ...times(2, await load('inherit132_1')),
        ...times(2, await load('inherit132_2')),
      ];
      const hints = only(await run(shots, reader(pages)), 'training-hint').filter((e) =>
        RESULT.test(e.key),
      );
      // 기록은 같은 key를 나중 것으로 바꾼다
      const kept = [...new Map(hints.map((e) => [e.key, parseHintText(e.text)])).values()];
      expect(kept).toEqual([
        { name: '발판', delta: 3 },
        { name: '페이스 업', delta: 1 },
      ]);
    },
    30_000,
  );
});
