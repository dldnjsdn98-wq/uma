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
  hasKoreanName,
  mergeReads,
  readPhoto,
  type PhotoRead,
  type SkillTextContext,
} from '@uma/feature-runners/recognize';
import {
  createTesseractOcr,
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
  names: buildSkillDictionary(index.all.filter(hasKoreanName)),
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

describe('위쪽 스탯과 적성(실기기 캡처)', () => {
  it.each(FACTOR)('%s 원본 크기에서 모두 맞는다', async (file) => {
    const r = await readPhoto(await load(file, 1080), { ocr: noOcr, names });
    // 계승 탭이라 인자 이름을 스킬로 읽지 않는다
    expect(r).toEqual({
      tab: 'other',
      stats: STATS,
      aptitudes: APTITUDES,
      skills: { exact: [], guess: [], unknown: [] },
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

const PHONE = { left: 36, unit: 201.6, top: 778.5 };
const WIDE = { left: 226, unit: 125.8, top: 298.5 };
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
    readPhoto(await load(file, width, quality, TABLET), { ocr, names: own });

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
