/**
 * 훈련 메뉴의 고른 훈련·상승량·실패율(T21 2단계)을 실기기 프레임으로 지킨다. 정답은 truth-121.json의 menus.
 * 글자 인식 엔진은 쓰지 않는다. 틀린 숫자를 내느니 비워야 한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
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
import { createFrameAnalyzer, type RgbaImage } from '@uma/vision';
import { ROOT } from './harness.ts';

const DIR = path.join(ROOT, 'fixtures/capture');
interface Menu {
  hp: number;
  stats: number[];
  skillPt: number;
  turnsLeft: number;
  selected: string;
  gains: number[];
  gainSkillPt: number;
  failRate: number;
}
const { menus } = JSON.parse(fs.readFileSync(path.join(DIR, 'tablet/truth-121.json'), 'utf8')) as {
  menus: Record<string, Menu>;
};
const names = Object.keys(menus);

type Change = 'none' | 'small' | 'jpeg' | 'blur';
async function load(
  name: string,
  change: Change = 'none',
  width = change === 'small' ? 540 : 720,
): Promise<RgbaImage> {
  let s = sharp(path.join(DIR, name)).resize({ width });
  if (change === 'jpeg') s = sharp(await s.jpeg({ quality: 60 }).toBuffer());
  if (change === 'blur') s = sharp(await s.png().toBuffer()).blur(0.7);
  const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** 원본에서 줄어들며 자리가 1픽셀 미만으로 밀리고, 앱의 압축(JPEG 90)을 거친 그림 */
async function shifted(name: string, dx: number, dy: number): Promise<RgbaImage> {
  const moved = await sharp(path.join(DIR, name))
    .removeAlpha()
    .affine(
      [
        [1, 0],
        [0, 1],
      ],
      { odx: -dx, ody: -dy, interpolator: 'bilinear' },
    )
    .png()
    .toBuffer();
  const jpeg = await sharp(moved)
    .resize({ width: 720, height: 1148, fit: 'fill' })
    .jpeg({ quality: 90 })
    .toBuffer();
  const { data, info } = await sharp(jpeg)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** 분홍 스탯 표 머리글(흰 글자·아이콘과 섞인 가장자리까지)을 다른 색으로 바꾼다 */
function recolored(img: RgbaImage, to: readonly number[]): RgbaImage {
  const from = [246, 119, 208];
  const data = new Uint8ClampedArray(img.data);
  for (let i = Math.round(img.height * 0.6) * img.width * 4; i < data.length; i += 4) {
    if (i > img.height * 0.7 * img.width * 4) break;
    const t = Math.min(1, (255 - data[i + 1]!) / (255 - from[1]!));
    const near = [0, 2].every((c) => Math.abs(data[i + c]! - (255 - t * (255 - from[c]!))) <= 20);
    if (near) for (let c = 0; c < 3; c++) data[i + c] = 255 - t * (255 - to[c]!);
  }
  return { width: img.width, height: img.height, data };
}

async function run(
  images: RgbaImage[],
  o: { areaCandidates?: NormRect[]; occlusionsAt?: (frame: number) => NormRect[] } = {},
): Promise<RecognitionEvent[]> {
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  let index = -1;
  await createCapturePipeline({
    source: arraySource(
      images.map((image, k) => async () => {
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
    ocr: null,
    ...(o.areaCandidates ? { areaCandidates: () => o.areaCandidates! } : {}),
    ...(o.occlusionsAt ? { occlusions: () => o.occlusionsAt!(index) } : {}),
    sampler: { fps: 3, skipSimilar: false },
    onEvent: (e) => events.push(e),
  }).run();
  return events;
}
const menusOf = (events: RecognitionEvent[]) =>
  events.flatMap((e) => (e.type === 'training-menu' ? [e] : []));
const valuesOf = (events: RecognitionEvent[]) =>
  menusOf(events).map(({ selected, gains, skillPt, failRate }) => ({
    selected,
    gains,
    skillPt,
    failRate,
  }));
const wanted = (m: Menu) => ({
  selected: m.selected,
  gains: m.gains,
  skillPt: m.gainSkillPt,
  failRate: m.failRate,
});
const file = (name: string) => `tablet/${name}`;

describe('훈련 메뉴: 태블릿 실기기 프레임', () => {
  it.each(names)('%s: 고른 훈련·상승량·실패율이 모두 맞고 한 번만 나온다', async (name) => {
    const image = await load(file(name));
    expect(valuesOf(await run([image, image, image, image]))).toEqual([wanted(menus[name]!)]);
  });

  /** 붉은 머리글(D163): 받은 그림은 600×958이라 앱이 처리하는 크기 등으로 키워서도 본다 */
  const red = JSON.parse(fs.readFileSync(path.join(DIR, 'tablet/truth-125.json'), 'utf8')) as {
    menus: Record<string, Menu>;
  };
  it.each(
    Object.keys(red.menus).flatMap((name) =>
      ([600, 720, 1080] as const).map((width) => [name, width] as const),
    ),
  )('%s 폭 %i: 표 머리글이 붉어도 맞다', async (name, width) => {
    const image = await load(file(name), 'none', width);
    expect(valuesOf(await run([image, image]))).toEqual([wanted(red.menus[name]!)]);
  });

  it.each([
    ['붉은색', [232, 74, 83]],
    ['주황색', [250, 150, 40]],
    ['노란색', [250, 200, 60]],
  ] as const)(
    '머리글을 %s으로 바꿔도 열 훈련이 모두 맞다',
    async (_, color) => {
      for (const name of names) {
        const image = recolored(await load(file(name)), color);
        expect(valuesOf(await run([image, image])), name).toEqual([wanted(menus[name]!)]);
      }
    },
    30_000,
  );

  it('APK 120의 메뉴와 접은 폴드에서도 맞다', async () => {
    const tablet = await load('tablet/tablet_training_menu.jpg');
    expect(valuesOf(await run([tablet, tablet]))).toEqual([
      // 스태미나는 15 + 작은 1이다(D371)
      { selected: 'stamina', gains: [0, 16, 0, 7, 0], skillPt: 9, failRate: 0 },
    ]);
    const fold = await load('fold/fold_training_22.jpg');
    const events = await run([fold, fold], {
      areaCandidates: [[0, 101 / 2520, 1, 1 - 101 / 2520]],
    });
    expect(valuesOf(events)).toEqual([
      { selected: 'speed', gains: [17, 0, 2, 0, 0], skillPt: 9, failRate: 0 },
    ]);
  });

  it.each(['small', 'jpeg', 'blur'] as const)(
    '%s: 못 읽은 칸은 비우고, 틀린 숫자는 내지 않는다',
    async (change) => {
      let read = 0;
      let empty = 0;
      for (const name of names) {
        const image = await load(file(name), change);
        const [got] = valuesOf(await run([image, image]));
        const want = wanted(menus[name]!);
        expect(got?.selected, name).toBe(want.selected);
        const cells = [...got!.gains, got!.skillPt, got!.failRate];
        [...want.gains, want.skillPt, want.failRate].forEach((w, i) => {
          read++;
          if (cells[i] === null) empty++;
          else expect(cells[i], `${name} ${i}`).toBe(w);
        });
      }
      expect(empty / read).toBeLessThan(0.1);
    },
    30_000,
  );

  it('다른 훈련을 눌렀다 돌아오거나 메뉴에 다시 들어오면 값이 같아도 새로 낸다', async () => {
    const [speed, wit, main] = await Promise.all([
      load(file('tablet_train_b_speed.jpg')),
      load(file('tablet_train_b_wit.jpg')),
      load('tablet/tablet_hud_left05.jpg'),
    ]);
    const twice = (i: RgbaImage) => [i, i];
    const events = menusOf(
      await run([main, speed, wit, speed, main, speed].flatMap((i) => twice(i))),
    );
    expect(events.map((e) => e.key)).toEqual(['m1:speed', 'm1:wit', 'm1:speed', 'm2:speed']);
  });

  it("'%'가 숫자에 붙을 만큼 밀리고 압축돼도 실패율을 읽는다(D330)", async () => {
    const wants: [string, string, number][] = [
      ['menu132_37_camp', 'guts', 0],
      ['menu130_11', 'power', 38],
      ['menu130_22', 'guts', 6],
      ['menu130_25', 'speed', 2],
      ['menu132_35_guts', 'guts', 0],
    ];
    for (const [name, selected, failRate] of wants)
      for (const [dx, dy] of [
        [0.25, 0],
        [0.5, 0],
        [0.75, 0.25],
      ] as const) {
        const image = await shifted(`tablet/tablet_${name}.jpg`, dx, dy);
        const got = valuesOf(await run([image, image, image])).at(-1);
        expect(got, `${name} ${dx}`).toMatchObject({ selected, failRate });
      }
  }, 60_000);

  it('말풍선과 상승량이 늦게 나타나도, 그대로 머물면 읽는다(D330)', async () => {
    const name = names[0]!;
    const clear = await load(file(name));
    // 상승량 줄과 말풍선 줄을 프레임마다 다른 흐린 색으로 덮는다
    const fading = (k: number): RgbaImage => {
      const data = new Uint8ClampedArray(clear.data);
      const cover = (from: number, to: number) => {
        for (let y = Math.round(from); y < to; y++)
          for (let x = 0; x < clear.width; x++) {
            const i = (y * clear.width + x) * 4;
            for (let c = 0; c < 3; c++) data[i + c] = 90 + k * 12;
          }
      };
      cover(clear.height * 0.61, clear.height * 0.655);
      cover(clear.height * 0.715, clear.height * 0.75);
      return { ...clear, data };
    };
    const images = [...Array.from({ length: 7 }, (_, k) => fading(k)), clear, clear, clear, clear];
    expect(valuesOf(await run(images)).at(-1)).toEqual(wanted(menus[name]!));
  });

  it('작은 추가분을 못 읽으면 큰 숫자만 내고, 보이면 더해서 고쳐 낸다(D371)', async () => {
    const image = await load('tablet/tablet_menu148_13_speed.jpg');
    // 스피드 칸의 작은 +2(x 62~160, y 672~712)를 우리 창이 덮는다
    const pill: NormRect = [60 / 720, 672 / 1148, 90 / 720, 30 / 1148];
    const got = valuesOf(
      await run(
        Array.from({ length: 8 }, () => image),
        { occlusionsAt: (k) => (k < 4 ? [pill] : []) },
      ),
    );
    expect(got.map((g) => [g.gains[0], g.gains[2], g.skillPt])).toEqual([
      [24, 4, 15],
      [26, 4, 15],
    ]);
  });

  it('메인과 다른 화면에서는 나오지 않는다', async () => {
    for (const name of ['hud_left02', 'hud_race', 'hud_left12_bubble', 'skill_top', 'start']) {
      const image = await load(`tablet/tablet_${name}.jpg`);
      expect(menusOf(await run([image, image])), name).toEqual([]);
    }
  });

  it('다른 스탯이 더 오른 훈련은 끝까지 그대로일 때만, 상승량을 비워 알린다', async () => {
    // 스태미나(+12, 근성 +6) 화면의 상승량 줄을 근성(+18, 파워 +6, 스피드 +5) 화면에 옮기면: 근성 6 < 스태미나 12
    const guts = await load(file('tablet_train_b_guts.jpg'));
    const stamina = await load(file('tablet_train_b_stamina.jpg'));
    const mixed = { ...guts, data: guts.data.slice() };
    const line = guts.width * 4;
    mixed.data.set(stamina.data.subarray(700 * line, 758 * line), 700 * line);
    const times = (n: number) => Array.from({ length: n }, () => mixed);
    expect(menusOf(await run(times(5)))).toEqual([]);
    expect(valuesOf(await run(times(8)))).toEqual([
      { selected: 'guts', gains: [null, null, null, null, null], skillPt: 7, failRate: 4 },
    ]);
    // 숫자가 덜 나타난 순간이었으면 맞는 값만 나온다
    expect(valuesOf(await run([mixed, mixed, mixed, guts, guts]))).toEqual([
      wanted(menus['tablet_train_b_guts.jpg']!),
    ]);
  });

  it('고른 훈련의 스탯이 오르지 않았으면 내지 않는다(단추 자리가 다른 화면)', async () => {
    const speed = await load(file('tablet_train_b_speed.jpg'));
    const stamina = await load(file('tablet_train_b_stamina.jpg'));
    const line = speed.width * 4;
    const mixed = { ...speed, data: speed.data.slice() };
    mixed.data.set(stamina.data.subarray(700 * line, 758 * line), 700 * line);
    expect(menusOf(await run(Array.from({ length: 8 }, () => mixed)))).toEqual([]);
  });

  it('실패율이 두 자리면 둘 다 읽거나 비운다. 앞자리를 잃지 않는다', async () => {
    // 두 자리 화면은 자료에 없어, 숫자 하나(12px)를 왼쪽에 하나 더 붙여 만든다: 3% → 33%
    for (const shift of [10, 12, 14, 16]) {
      const image = await load(file('tablet_train_b_speed.jpg'));
      const at = (x: number, y: number) => (y * image.width + x) * 4;
      const from = image.data.slice();
      for (let y = 840; y < 862; y++)
        for (let x = 109; x < 122; x++)
          image.data.set(from.subarray(at(x, y), at(x, y) + 4), at(x - shift, y));
      const [got] = valuesOf(await run([image, image]));
      expect([33, null], `${shift}px`).toContain(got!.failRate);
    }
  });

  it('우리 패널이 덮은 칸은 0이 아니라 비운다. 고른 단추가 덮이면 내지 않는다', async () => {
    const image = await load(file('tablet_train_b_speed.jpg'));
    // 파워와 근성의 상승량 자리
    const gains: NormRect = [270 / 720, 690 / 1148, 200 / 720, 70 / 1148];
    const covered = valuesOf(await run([image, image], { occlusionsAt: () => [gains] }));
    expect(covered[0]).toMatchObject({ selected: 'speed', gains: [17, 0, null, null, 0] });
    const buttons: NormRect = [30 / 720, 900 / 1148, 200 / 720, 150 / 1148];
    expect(menusOf(await run([image, image], { occlusionsAt: () => [buttons] }))).toEqual([]);
  });
});

describe('훈련 메뉴에서도 HUD는 그대로 나온다', () => {
  it.each(names)('%s: 스탯·Pt·남은 턴, 체력은 훈련 전 값이거나 비움', async (name) => {
    const image = await load(file(name));
    const hud = (await run([image, image])).findLast((e) => e.type === 'training-hud')!;
    const m = menus[name]!;
    expect(hud).toMatchObject({ stats: m.stats, skillPt: m.skillPt, turnsLeft: m.turnsLeft });
    // 회복하는 지능 훈련은 메인을 보지 못했으면 지금 값을 알 수 없다(D137)
    if (m.selected === 'wit') expect(hud.energy).toBeNull();
    else expect(Math.abs(hud.energy! - m.hp)).toBeLessThanOrEqual(1);
  });

  it('체력을 읽은 뒤 지능 훈련을 골라도 회복분을 더하지 않는다(D137)', async () => {
    // 같은 턴의 스피드 훈련 화면에서 훈련 전 체력 50을 읽고, 지능 훈련(미리보기 55)으로 바꾼다
    const [speed, wit] = await Promise.all([
      load(file('tablet_train_b_speed.jpg')),
      load(file('tablet_train_b_wit.jpg')),
    ]);
    const energies = (await run([speed, speed, wit, wit, wit])).flatMap((e) =>
      e.type === 'training-hud' ? [e.energy] : [],
    );
    expect(new Set(energies)).toEqual(new Set([50]));
    // 다른 턴의 메인(43/104 = 41%)을 본 뒤에도 미리보기 값으로 바꾸지 않는다
    const main = await load('tablet/tablet_hud_left05.jpg');
    const after = (await run([main, main, wit, wit])).findLast((e) => e.type === 'training-hud');
    expect(after?.energy).toBe(42);
  });
});
