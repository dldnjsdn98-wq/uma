/**
 * 완성 주자 사진 읽기(T20). 모두 실기기 캡처다.
 * - 태블릿 3장: 스킬 탭(맨 위·중간·맨 아래, 같은 주자). 스탯·적성·스킬 이름을 정답과 견준다.
 * - 폴드 4장: 계승 탭(다른 한 주자). 위쪽은 같은 화면이라 스탯·적성을 견준다. 목록은 탭 색만 바꿔 읽혀
 *   화면 배치가 달라도 엉뚱한 스킬을 넣지 않는지 본다(스킬 탭의 정확도가 아니다).
 * 글자 인식은 웹·데스크톱과 같은 tesseract다. 안드로이드의 ML Kit는 여기서 돌지 않는다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { afterAll, describe, expect, it } from 'vitest';
import type { CardsFile, SkillDetailsFile, SkillIndexFile } from '@uma/schema/data';
import { aptitudeKeyOf, GRADE_LABELS } from '@uma/domain/grades';
import { buildSkillIndex } from '@uma/domain/skills';
import { buildSkillDictionary } from '@uma/domain/training';
import {
  mergeCards,
  mergeReads,
  readPhoto,
  type CardName,
  type PhotoRead,
  type SkillTextContext,
} from '@uma/feature-runners/recognize';
import {
  createTesseractOcr,
  cropRgba,
  type OcrEngine,
  type RgbaImage,
  type TesseractCreateWorker,
} from '@uma/vision';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FOLD = path.join(ROOT, 'fixtures/capture/fold');
const TABLET = path.join(ROOT, 'fixtures/capture/tablet');
/** 앱처럼 한국어와 영어 학습 데이터를 한 폴더에 둔다(영문 스킬 이름) */
const LANG = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-lang-'));
for (const lang of ['kor', 'eng']) {
  const file = `${lang}.traineddata.gz`;
  const dir = path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
  fs.copyFileSync(path.join(dir, '4.0.0_best_int', file), path.join(LANG, file));
}
const json = <T>(file: string) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/data/generated', file), 'utf8')) as T;
const index = buildSkillIndex(
  json<SkillIndexFile>('skills/index.json'),
  json<SkillDetailsFile>('skills/details.json'),
);
const names: SkillTextContext = {
  index,
  names: buildSkillDictionary(index.all.filter((s) => s.localized)),
  uniqueIds: [],
};
const nameOf = (id: string) => index.byId(id)!.name;

async function load(file: string, width: number, quality = 0, dir = FOLD): Promise<RgbaImage> {
  let img = sharp(path.join(dir, file)).resize({ width });
  if (quality) img = sharp(await img.jpeg({ quality }).toBuffer());
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

const FACTOR = [
  'fold_factor_01.jpg',
  'fold_factor_05.jpg',
  'unfold_factor_01.jpg',
  'unfold_factor_04.jpg',
];
const STATS = { speed: 1408, stamina: 861, power: 1214, guts: 916, wit: 1136 };
const APTITUDES = {
  turf: 7,
  dirt: 7,
  short: 2,
  mile: 6,
  middle: 7,
  long: 6,
  runner: 2,
  leader: 7,
  betweener: 7,
  chaser: 5,
};
/** 글자 인식을 부르면 실패한다: 스탯·적성은 엔진과 상관없이 읽는다 */
const noOcr = {
  recognize: () => Promise.reject(new Error('부르면 안 됨')),
} as unknown as OcrEngine;

/** 폴드 캡처(폭 1080)에서 스탯 표의 자리: 접은 화면, 펼친 화면 */
const PHONE = { left: 36, unit: 201.6, top: 778.5 };
const WIDE = { left: 226, unit: 125.8, top: 298.5 };

describe('위쪽 스탯과 적성(실기기 캡처)', () => {
  it.each(FACTOR)('%s 원본 크기에서 모두 맞는다', async (file) => {
    const r = await readPhoto(await load(file, 1080), { ocr: noOcr, names });
    // 계승 탭이라 인자 이름을 스킬로 읽지 않는다
    expect(r).toEqual({
      tab: 'other',
      stats: STATS,
      aptitudes: APTITUDES,
      skills: { exact: [], guess: [], unknown: [] },
      cardIds: [],
    });
  });

  it('줄이거나 다시 압축한 사진에서는 못 읽은 칸이 있어도 틀린 값은 없다', async () => {
    for (const file of FACTOR)
      for (const width of [720, 800, 1080, 1440])
        for (const quality of [0, 60]) {
          const r = await readPhoto(await load(file, width, quality), { ocr: noOcr, names });
          expect(r.stats, `${file} ${width}`).toEqual(STATS);
          expect(APTITUDES, `${file} ${width}`).toMatchObject(r.aptitudes);
        }
  }, 60_000);

  it('표가 잘린 사진에서는 못 읽은 칸이 있어도 틀린 값은 없다(외부 리뷰 4-B4)', async () => {
    const empty = {
      recognize: () => Promise.resolve({ text: '', lines: [] }),
    } as unknown as OcrEngine;
    // 스탯 표의 자리(px): 왼쪽 끝 left, 칸 폭 unit, 초록 띠의 y
    for (const [file, { left, unit, top }] of [
      ['fold_factor_01.jpg', PHONE],
      ['unfold_factor_01.jpg', WIDE],
    ] as const) {
      const full = await load(file, 1080);
      const px = (n: number) => Math.round(n * unit);
      const below = Math.round(top) + px(2.3);
      const cuts: [x: number, width: number, height: number][] = [];
      for (let d = 0; d < 2.3; d += 0.02) cuts.push([0, full.width, Math.round(top) + px(d)]);
      for (let d = 0; d < 0.6; d += 0.02) {
        const x = Math.round(left) + px(d);
        cuts.push([x, full.width - x, below], [0, Math.round(left) + px(5 - d), below]);
      }
      for (const [x, width, height] of cuts) {
        const img = cropRgba(full, { x, y: 0, width, height });
        const r = await readPhoto(img, { ocr: empty, names });
        const read = Object.fromEntries(Object.entries(r.stats).filter(([, v]) => v != null));
        expect(STATS, `${file} ${x} ${width} ${height}`).toMatchObject(read);
        expect(APTITUDES, `${file} ${x} ${width} ${height}`).toMatchObject(r.aptitudes);
      }
      // 표의 옆이 조금 잘려도 계승 탭인 것은 알아, 인자를 스킬로 읽지 않는다
      const x = Math.round(left) + px(0.1);
      const cut = cropRgba(full, { x, y: 0, width: full.width - x, height: full.height });
      const r = await readPhoto(cut, { ocr: noOcr, names });
      expect(r).toMatchObject({ tab: 'other', aptitudes: {}, skills: { exact: [] } });
      expect(Object.values(r.stats).every((v) => v == null)).toBe(true);
    }
  }, 60_000);

  it('다른 화면에서는 스탯 표를 찾지 않는다', async () => {
    const empty = {
      recognize: () => Promise.resolve({ text: '', lines: [] }),
    } as unknown as OcrEngine;
    const others = fs.readdirSync(FOLD).filter((f) => f.endsWith('.jpg') && !FACTOR.includes(f));
    for (const file of others) {
      const r = await readPhoto(await load(file, 1080), { ocr: empty, names });
      expect([file, r.tab]).toEqual([file, 'unknown']);
    }
  }, 60_000);
});

/** 고른 탭의 색을 [스킬]로 옮긴다 */
function asSkillTab(img: RgbaImage, { left, unit, top }: Record<'left' | 'unit' | 'top', number>) {
  for (let y = Math.round(top + unit * 1.6); y < top + unit * 1.85; y++)
    for (let x = Math.round(left + unit * 0.1); x < left + unit * 1.6; x++) {
      const i = (y * img.width + x) * 4;
      img.data.set([112, 192, 16], i);
    }
  return img;
}

const ocr = createTesseractOcr({
  createWorker: createWorker as unknown as TesseractCreateWorker,
  workerOptions: { langPath: LANG, gzip: true, cachePath: os.tmpdir(), cacheMethod: 'none' },
});
afterAll(async () => {
  await ocr.dispose();
  fs.rmSync(LANG, { recursive: true, force: true });
});

const FIRST = ['가을 우마무스메○', '코너 가속○', '페이스 업', '뒷심', '중거리 코너○', '선입 직선○'];
const LATER = [
  '장난은 끝이야!',
  '단아한 발걸음',
  '날것의 정열',
  '레이스의 진수・속',
  '레이스의 진수・체',
  '레이스의 진수・지',
];

describe('목록의 이름(탭 색만 바꾼 실기기 캡처)', () => {
  /** 화면에 보이는 스킬 이름과, 읽어야 하는 최소 개수(2026-12-23에 잰 값) */
  it.each([
    ['fold_factor_01.jpg', PHONE, FIRST, 6],
    ['fold_factor_05.jpg', PHONE, [...FIRST, ...LATER], 12],
    // '중거리 코너○'는 고리가 끊겨 ○인지 ◎인지 몰라 넣지 않고 알린다
    ['unfold_factor_01.jpg', WIDE, FIRST, 3],
    ['unfold_factor_04.jpg', WIDE, LATER, 5],
  ])(
    '%s: 스킬 이름만 찾고 레이스·시나리오 인자는 넣지 않는다',
    async (file, frame, shown, min) => {
      const r = await readPhoto(asSkillTab(await load(file, 1080), frame), { ocr, names });
      const found = r.skills.exact.map(nameOf);
      expect(r.tab).toBe('skill');
      expect(shown).toEqual(expect.arrayContaining(found));
      expect(found.length).toBeGreaterThanOrEqual(min);
      // 비슷하다고 알린 것도 보이는 스킬이어야 한다
      expect(shown).toEqual(expect.arrayContaining(r.skills.guess.map((g) => nameOf(g.skillId))));
    },
    60_000,
  );
});

/** 앱처럼 한국에 나온 카드만 후보로 준다(미출시 의상은 칭호가 없다) */
const cards: CardName[] = json<CardsFile>('cards.json').items.flatMap((c) =>
  c.name && c.title ? [{ id: c.id, name: c.name, title: c.title }] : [],
);
const cardOf = (title: string) => cards.find((c) => c.title === title)!.id;

describe('머리의 칭호와 이름(실기기 캡처)', { timeout: 60_000 }, () => {
  // 태블릿 스킬 탭 세 장과 계승 탭, 폴드 접은 화면과 펼친 화면. 두 명 모두 칭호가 영문이다
  const HEADS: [file: string, dir: string, width: number, title: string][] = [
    ['tablet_runner_skill_top.jpg', TABLET, 1904, '[Regina dei fiori]'],
    ['tablet_runner_skill_middle.jpg', TABLET, 1904, '[Regina dei fiori]'],
    ['tablet_runner_skill_bottom.jpg', TABLET, 1904, '[Regina dei fiori]'],
    ['tablet_factor_top.jpg', TABLET, 1904, '[Regina dei fiori]'],
    ...FACTOR.map((f): [string, string, number, string] => [f, FOLD, 1080, '[Universe-Naut]']),
  ];
  const find = async (file: string, dir: string, width: number, quality: number, pool = cards) =>
    // 스킬 목록은 다른 시험이 잰다. 여기서는 목록 읽기를 비워 시간을 줄인다
    (
      await readPhoto(await load(file, width, quality, dir), {
        ocr: {
          ...ocr,
          recognize: (img, o) =>
            o?.psm === 7 && (img as RgbaImage).height === 72
              ? ocr.recognize(img, o)
              : Promise.resolve({ text: '', lines: [] }),
        },
        names,
        cards: pool,
      })
    ).cardIds;

  it.each(HEADS)('%s: 원본 크기에서 카드 하나를 찾는다', async (file, dir, width, title) => {
    expect(await find(file, dir, width, 0)).toEqual([cardOf(title)]);
  });

  // 압축하지 않은 것까지 32장을 잰 값은 packages/features/runners/README.md에 있다
  it('줄이고 다시 압축하면 못 찾을 수는 있어도 틀린 카드는 없다', async () => {
    for (const [file, dir, , title] of HEADS)
      for (const width of [720, 1080]) {
        const found = await find(file, dir, width, 60);
        expect([[], [cardOf(title)]], `${file} ${width}`).toContainEqual(found);
      }
  });

  it('칭호를 모르는 의상만 있으면 후보로만 내고, 다른 칭호만 있거나 이름이 없으면 비운다', async () => {
    const [file, dir, width] = HEADS[0]!;
    const with_ = (...titles: (string | null)[]) =>
      find(
        file,
        dir,
        width,
        0,
        titles.map((title, i) => ({ id: `${i}`, name: '젠틸돈나', title })),
      );
    expect(await with_('[Regina dei fiori]', null)).toEqual(['0']);
    expect(await with_(null, null)).toEqual(['0', '1']);
    expect(await with_('[다른 의상]')).toEqual([]);
    expect(await find(file, dir, width, 0, [{ id: '1', name: '골드 쉽', title: null }])).toEqual(
      [],
    );
  });

  it('스탯이 같은 사진에서 이미 이름을 읽었으면 다시 읽지 않는다', async () => {
    const img = await load(FACTOR[0]!, 1080);
    const again = await readPhoto(img, { ocr: noOcr, names, cards, named: [STATS] });
    expect(again).toMatchObject({ stats: STATS, cardIds: [] });
    const other = { ...STATS, speed: 1409 };
    await expect(readPhoto(img, { ocr: noOcr, names, cards, named: [other] })).rejects.toThrow(
      '부르면 안 됨',
    );
  });

  it('두 명의 사진을 함께 넣으면 섞였다고 본다', async () => {
    // 이름만으로 가르는지 보려고 스탯은 비운다
    const stats = { speed: null, stamina: null, power: null, guts: null, wit: null };
    const reads = await Promise.all(
      [HEADS[0]!, HEADS[4]!].map(async ([f, d, w]) => ({ stats, cardIds: await find(f, d, w, 0) })),
    );
    expect(mergeCards(reads)).toEqual({ cardIds: [], mixed: true });
  });
});

it.each(['tablet_skill_top.jpg', 'tablet_skill_bottom.jpg'])(
  '%s: 스킬 획득 화면의 스킬은 습득으로 읽지 않는다',
  async (file) => {
    const r = await readPhoto(await load(file, 720, 0, TABLET), { ocr, names });
    expect(r).toMatchObject({ tab: 'other', skills: { exact: [], guess: [] } });
  },
  60_000,
);

interface RunnerTruth {
  name: string;
  title: string;
  stats: number[];
  aptitude: Record<string, string>;
  files: Record<string, string[]>;
}

describe('스킬 탭(태블릿 실기기 캡처)', () => {
  const truth = (
    JSON.parse(fs.readFileSync(path.join(TABLET, 'truth-121.json'), 'utf8')) as {
      runner: RunnerTruth;
    }
  ).runner;
  const card = json<CardsFile>('cards.json').items.find(
    (c) => c.name === truth.name && c.title?.includes(truth.title),
  )!;
  const own = { ...names, uniqueIds: card.skills.unique };
  const files = Object.keys(truth.files);
  const stats = Object.fromEntries(Object.keys(STATS).map((k, i) => [k, truth.stats[i]]));
  const aptitudes = Object.fromEntries(
    Object.entries(truth.aptitude).map(([name, letter]) => [
      aptitudeKeyOf(name)!,
      (GRADE_LABELS as readonly string[]).indexOf(letter),
    ]),
  );
  const read = async (file: string, width: number, quality = 0) =>
    readPhoto(await load(file, width, quality, TABLET), { ocr, names: own, cards });

  /** 스탯·적성·스킬에 틀린 값이 없고, 못 넣은 스킬은 '비슷한 스킬'이나 '찾지 못함'으로 빠짐없이 알린다 */
  function expectHonest(file: string, r: PhotoRead) {
    const shown = truth.files[file]!;
    const found = r.skills.exact.map(nameOf);
    expect(r.tab).toBe('skill');
    expect(r.stats).toEqual(stats);
    expect(aptitudes).toMatchObject(r.aptitudes);
    expect(shown).toEqual(expect.arrayContaining(found));
    expect(r.skills.guess.length + r.skills.unknown.length).toBeGreaterThanOrEqual(
      shown.length - found.length,
    );
    return found.length;
  }

  it('원본 크기: 세 장 모두 스탯·적성·스킬을 다 읽고, 합치면 겹친 스킬은 한 번만 들어간다', async () => {
    const reads: PhotoRead[] = [];
    for (const file of files) {
      const r = await read(file, 1904);
      expect(expectHonest(file, r)).toBe(truth.files[file]!.length);
      expect(r.aptitudes).toEqual(aptitudes);
      reads.push(r);
    }
    expect(mergeCards(reads)).toEqual({ cardIds: [card.id], mixed: false });
    const merged = mergeReads(reads);
    const all = new Set(Object.values(truth.files).flat());
    expect(all.size).toBe(30);
    expect(merged.skills.exact).toHaveLength(30);
    expect(new Set(merged.skills.exact.map(nameOf))).toEqual(all);
    expect(merged).toMatchObject({ stats, aptitudes, skills: { guess: [], unknown: [] } });
    // 본체 고유는 이름이 같은 계승 스킬이 아니라 본체 고유로 들어간다
    expect(merged.skills.exact).toContain(card.skills.unique.at(-1));
  }, 60_000);

  // 2026-12-23에 잰 값: 줄인 것은 모두 읽었고, 720px를 다시 압축한 세 장에서 42개 중 39개
  it.each([
    [1440, 0, 42],
    [1080, 0, 42],
    [720, 0, 42],
    [720, 60, 38],
  ])(
    '폭 %i, JPEG %i: 스탯·적성을 다 읽고, 스킬은 틀린 값이 없고 못 읽은 것은 알린다',
    async (width, quality, min) => {
      let found = 0;
      for (const file of files) {
        const r = await read(file, width, quality);
        found += expectHonest(file, r);
        expect(r.aptitudes).toEqual(aptitudes);
      }
      expect(found).toBeGreaterThanOrEqual(min);
    },
    60_000,
  );
});
