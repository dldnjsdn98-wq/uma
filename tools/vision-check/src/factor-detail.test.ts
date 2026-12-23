/**
 * '우마무스메 상세 > 계승' 전체 화면 사진(D167, 갤럭시 폴드 실측 fixtures/capture/fold). 화면 판별기로 인자 목록을 찾아
 * 본인의 인자만 읽는지 본다. 글자 인식은 앱과 같은 tesseract 데이터로 한다.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { afterAll, describe, expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import { buildFactorCatalog, suggestFactorName } from '@uma/domain/factors';
import {
  detailCrop,
  recognizeFactorImages,
  type RecognizedRow,
} from '@uma/feature-factors/recognize';
import type { FactorCatalogFile, FactorDetailsFile, SkillIndexFile } from '@uma/schema/data';
import {
  createFrameAnalyzer,
  createTesseractOcr,
  type RgbaImage,
  type TesseractCreateWorker,
} from '@uma/vision';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(import.meta.url);
const LANG = mkdtempSync(path.join(os.tmpdir(), 'uma-ocr-'));
for (const l of ['kor', 'eng'])
  copyFileSync(
    path.join(
      path.dirname(require.resolve(`@tesseract.js-data/${l}/package.json`)),
      `4.0.0_best_int/${l}.traineddata.gz`,
    ),
    path.join(LANG, `${l}.traineddata.gz`),
  );
const json = <T>(rel: string): T => require(path.join(ROOT, 'packages/data/generated', rel)) as T;
const catalog = buildFactorCatalog({
  skills: json<SkillIndexFile>('skills/index.json').items,
  details: json<FactorDetailsFile>('factor-details.json').items,
  catalog: json<FactorCatalogFile>('factor-catalog.json'),
});

type Region = { left: number; top: number; width: number; height: number };
async function read(name: string, region?: Region, width?: number): Promise<RgbaImage> {
  let img = sharp(path.join(ROOT, 'fixtures/capture', name));
  if (region) img = img.extract(region);
  if (width) img = sharp(await img.png().toBuffer()).resize({ width });
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

/** 앱의 photoForRecognize와 같은 순서: 판별 → 목록만 자르기 → 폭 1000(최대 2배) */
async function prepare(img: RgbaImage): Promise<RgbaImage | null> {
  const analyzer = createFrameAnalyzer({
    matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
    templates: async () => [],
  });
  const info = await analyzer.ingest(img, { profiles: loadScreenProfiles() });
  if (info.kind !== 'factor-detail' || !info.list) return null;
  const c = detailCrop(info.list, img.width, img.height);
  const left = Math.round((img.width * c.left) / 100);
  const top = Math.round((img.height * c.top) / 100);
  const width = Math.round((img.width * (100 - c.left - c.right)) / 100);
  const height = Math.round((img.height * (100 - c.top - c.bottom)) / 100);
  const { data, info: out } = await sharp(Buffer.from(img.data), {
    raw: { width: img.width, height: img.height, channels: 4 },
  })
    .extract({ left, top, width, height })
    .resize({ width: Math.round(width * Math.min(1000 / width, 2)) })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: out.width, height: out.height, data: new Uint8ClampedArray(data) };
}

/** 본인(네오 유니버스)의 인자. 줄마다 왼쪽·오른쪽 */
const OWN = [
  '스태미나 2',
  '중거리 2',
  '애드·아스트라 2',
  '페브러리 S 2',
  '빅토리아 마일 1',
  '텐노상 (가을) 2',
  '재팬컵 2',
  '아사히배 FS 1',
  'JBC 클래식 2',
  '마일 CS 남부배 3',
  '가을 우마무스메○ 2',
  '코너 가속○ 2',
  '페이스 업 2',
  '뒷심 1',
  '중거리 코너○ 2',
  '선입 직선○ 2',
  '장난은 끝이야! 3',
  '단아한 발걸음 3',
  '날것의 정열 1',
  '레이스의 진수·속 2',
  '레이스의 진수·체 2',
  '레이스의 진수·지 3',
  '무인도 시나리오 2',
  '더트 유전자 1',
  '시계(우) 방향 각성 1',
  '겨울 각성 2',
  '연전연승 3',
  '이도류 2',
];
const line = (r: RecognizedRow) => {
  const { name } = suggestFactorName(r, catalog);
  return `${name.normalize('NFKC').replace(/[・·]/g, '·').replace(/\s+/g, ' ')} ${r.stars}`;
};
/**
 * 줄 수와 별은 정답과 똑같아야 한다. 이름은 테서랙트가 영상에서 뽑은 작은 글자를 가끔 틀려서(잘라 넣은 사진도 같다)
 * 맞은 수만 본다.
 */
function expectRows(rows: readonly RecognizedRow[], truth: readonly string[], names: number) {
  const got = rows.map(line);
  const bare = (x: string) => x.normalize('NFKC').replace(/ /g, '');
  expect(got.map((x) => x.slice(-1))).toEqual(truth.map((x) => x.slice(-1)));
  const hit = got.filter((x, i) => bare(x) === bare(truth[i]!)).length;
  expect(hit, got.join(' | ')).toBeGreaterThanOrEqual(names);
}
const expectOwn = (rows: readonly RecognizedRow[], from: number, to: number, names: number) =>
  expectRows(rows, OWN.slice(from, to), names);

describe('계승 상세 전체 화면 사진', () => {
  const ocr = createTesseractOcr({
    createWorker: createWorker as unknown as TesseractCreateWorker,
    workerOptions: { langPath: LANG, gzip: true, cachePath: os.tmpdir(), cacheMethod: 'none' },
  });
  afterAll(async () => {
    await ocr.dispose();
    rmSync(LANG, { recursive: true, force: true });
  });
  const recognize = async (...photos: RgbaImage[]) => {
    const images: RgbaImage[] = [];
    for (const p of photos) images.push((await prepare(p))!);
    expect(images.every(Boolean)).toBe(true);
    const r = await recognizeFactorImages(images, {
      columns: 2,
      ocr,
      detail: new Set(images.keys()),
    });
    return r;
  };

  it('접은 화면 두 장: 겹친 줄로 이어 본인의 인자만 한 번씩 읽는다', async () => {
    const [a, b] = [await read('fold/fold_factor_01.jpg'), await read('fold/fold_factor_05.jpg')];
    // 넣은 순서와 상관없다
    for (const photos of [
      [a, b],
      [b, a],
    ]) {
      const r = await recognize(...photos);
      expectOwn(r.rows, 0, 28, 22);
      expect(r.unsure).toEqual([]);
    }
  }, 120_000);

  it('펼친 화면: 부모의 인자는 버리고, 이어지는지 모르는 줄은 넣지 않고 알린다', async () => {
    const r = await recognize(
      await read('fold/unfold_factor_01.jpg'),
      await read('fold/unfold_factor_04.jpg'),
    );
    // 펼친 화면은 칸이 작아 이름은 거의 틀린다(잘라 넣어도 같다). 줄과 별로 본다
    expectOwn(r.rows, 0, 16, 0);
    expect(r.unsure.map((u) => u.image)).toEqual([1]);
    expectOwn(r.unsure[0]!.rows, 16, 28, 6);
  }, 120_000);

  it('사이를 잇는 사진이 있으면 부모가 함께 찍힌 사진도 본인 부분만 넣는다', async () => {
    const r = await recognize(
      await read('fold/fold_factor_01.jpg'),
      await read('fold/unfold_factor_04.jpg'),
      await read('fold/fold_factor_05.jpg'),
    );
    expectOwn(r.rows, 0, 28, 22);
    expect(r.unsure).toEqual([]);
  }, 120_000);

  it('1080×2340(19.5:9)과 720폭으로 줄인 사진도 같은 자리를 찾는다', async () => {
    const tall = await read('fold/fold_factor_01.jpg', {
      left: 0,
      top: 90,
      width: 1080,
      height: 2340,
    });
    expectOwn((await recognize(tall)).rows, 0, 16, 11);
    const small = await read('fold/fold_factor_01.jpg', undefined, 720);
    expectOwn((await recognize(small)).rows, 0, 16, 5);
  }, 120_000);

  it('태블릿 두 장(1904×3040): 한 줄만 겹쳐도 이어지고 부모의 인자는 섞이지 않는다', async () => {
    const truth = require(path.join(ROOT, 'fixtures/capture/tablet/truth-125.json')) as {
      factors: Record<string, { own: { name: string; stars: number }[] }>;
    };
    const top = truth.factors['tablet_factor_top.jpg']!.own;
    const rest = truth.factors['tablet_factor_parent.jpg']!.own;
    const want = [...top, ...rest.slice(2)].map((f) => `${f.name} ${f.stars}`);
    expect(want).toHaveLength(18);
    const a = await read('tablet/tablet_factor_top.jpg');
    const b = await read('tablet/tablet_factor_parent.jpg');
    for (const photos of [
      [a, b],
      [b, a],
    ]) {
      const r = await recognize(...photos);
      expect(r.unsure).toEqual([]);
      expectRows(r.rows, want, 17);
    }
    // 둘째 장만 넣으면 본인 것인지 알 수 없다: 묻고, 부모의 인자는 묻지도 않는다
    const alone = await recognize(b);
    expect(alone.rows).toEqual([]);
    expectRows(
      alone.unsure[0]!.rows,
      rest.map((f) => `${f.name} ${f.stars}`),
      3,
    );
  }, 180_000);

  it('서로 다른 두 사람의 첫 화면은 첫 사람만 넣고 묻는다. 같은 사람을 두 번 찍은 사진은 합친다', async () => {
    const fold = await read('fold/fold_factor_01.jpg');
    const two = await recognize(fold, await read('tablet/tablet_factor_top.jpg'));
    expectOwn(two.rows, 0, 16, 11);
    expect(two.unsure.map((u) => [u.image, u.rows.length])).toEqual([[1, 16]]);
    // 펼친 화면은 이름을 거의 잘못 읽는다: 별로 같은 사람임을 안다
    const same = await recognize(fold, await read('fold/unfold_factor_01.jpg'));
    expectOwn(same.rows, 0, 16, 11);
    expect(same.unsure).toEqual([]);
  }, 120_000);

  it('잘라 넣은 사진과 다른 화면은 계승 상세 화면으로 보지 않는다', async () => {
    const list = { left: 208, top: 1240, width: 820, height: 720 };
    expect(await prepare(await read('fold/fold_factor_01.jpg', list))).toBeNull();
    for (const f of ['fold/fold_reroll_r0_1.jpg', 'fold/fold_owned_card_01.jpg'])
      expect(await prepare(await read(f)), f).toBeNull();
  }, 60_000);
});
