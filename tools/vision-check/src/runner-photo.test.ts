/**
 * 완성 주자 사진 읽기(T20 ③).
 * - 스탯·적성: 폴드 실기기 캡처 4장(계승 탭). 스킬 탭도 위쪽은 같은 화면이다. 네 장 모두 같은 주자라
 *   읽어 본 글자는 A·B·C·F, 스탯은 다섯 값뿐이다.
 * - 스킬 이름: 스킬 탭의 실제 캡처가 없어, 같은 캡처의 탭 색만 바꿔 인자 목록을 스킬 목록처럼 읽힌다.
 *   게임 글꼴로 이름을 읽는 흐름을 보는 것이고 스킬 탭의 정확도가 아니다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { afterAll, describe, expect, it } from 'vitest';
import type { SkillDetailsFile, SkillIndexFile } from '@uma/schema/data';
import { buildSkillIndex } from '@uma/domain/skills';
import { buildSkillDictionary } from '@uma/domain/training';
import { readPhoto, type SkillTextContext } from '@uma/feature-runners/recognize';
import {
  createTesseractOcr,
  type OcrEngine,
  type RgbaImage,
  type TesseractCreateWorker,
} from '@uma/vision';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FOLD = path.join(ROOT, 'fixtures/capture/fold');
const LANG = path.join(
  path.dirname(require.resolve('@tesseract.js-data/kor/package.json')),
  '4.0.0_best_int',
);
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

async function load(file: string, width: number, quality = 0): Promise<RgbaImage> {
  let img = sharp(path.join(FOLD, file)).resize({ width });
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
afterAll(() => ocr.dispose());

const PHONE = { left: 36, unit: 201.6, top: 778.5 };
const WIDE = { left: 226, unit: 125.8, top: 298.5 };
const FIRST = ['가을 우마무스메○', '코너 가속○', '페이스 업', '뒷심', '중거리 코너○', '선입 직선○'];
const LATER = ['장난은 끝이야!', '단아한 발걸음', '날것의 정열'];

describe('목록의 이름(탭 색만 바꾼 실기기 캡처)', () => {
  /** 화면에 보이는 스킬 이름과, 읽어야 하는 최소 개수(2026-12-23에 잰 값) */
  it.each([
    ['fold_factor_01.jpg', PHONE, FIRST, 6],
    ['fold_factor_05.jpg', PHONE, [...FIRST, ...LATER], 9],
    ['unfold_factor_01.jpg', WIDE, FIRST, 4],
    ['unfold_factor_04.jpg', WIDE, LATER, 2],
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
    const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture/tablet', file))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const img = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
    const r = await readPhoto(img, { ocr, names });
    expect(r).toMatchObject({ tab: 'other', skills: { exact: [], guess: [] } });
  },
  60_000,
);
