/** 빠른 거리 계산(D97)이 예전 계산과 같은 이웃을 같은 순서로 찾는지: 무작위·동점·메모리 자리·실기기 프레임 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLshIndex, photoMatchPlan, type LshOptions, type OpenCv } from '@uma/vision';
import { referenceLshIndex } from './lsh-reference.ts';
import { loadCvForTest, readTemplatesForTest } from './support.ts';

/** 결정적 난수 바이트 */
function bytes(n: number, seed: number): Uint8Array {
  let s = seed;
  return Uint8Array.from({ length: n }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 24;
  });
}

/** 질의마다 두 색인의 결과(행·거리·순서)가 같은지. 다른 질의 수와 거리가 같은 이웃이 있던 질의 수를 돌려준다 */
function compare(q: Uint8Array, count: number, data: Uint8Array, rows: number, o?: LshOptions) {
  const fast = createLshIndex(data, rows, o);
  const slow = referenceLshIndex(data, rows, o);
  let different = 0;
  let tied = 0;
  let found = 0;
  for (const k of [1, 2, 4]) {
    for (let i = 0; i < count; i++) {
      const a = fast.knn(q, i * 32, k);
      const b = slow.knn(q, i * 32, k);
      if (JSON.stringify(a) !== JSON.stringify(b)) different++;
      if (b.length) found++;
      if (b.some((x, j) => j > 0 && x.dist === b[j - 1]!.dist)) tied++;
    }
  }
  return { different, tied, found };
}

/** 기술자를 고르게 n개만 뽑는다(처음부터 끝까지, 여러 카드·자리가 섞이게) */
function sample(all: Uint8Array, n: number): Uint8Array {
  const count = all.length / 32;
  const out = new Uint8Array(n * 32);
  for (let i = 0; i < n; i++) {
    const at = Math.floor((i * count) / n) * 32;
    out.set(all.subarray(at, at + 32), i * 32);
  }
  return out;
}

/** 버킷이 작은 표로 후보를 많이 만든다(무작위 기술자는 14비트 버킷에서 거의 만나지 않는다) */
const WIDE: LshOptions = { tables: 8, bits: 4 };

describe('LSH 색인: 예전 계산과 비교', () => {
  it('무작위 기술자에서 같다', () => {
    const r = compare(bytes(300 * 32, 5), 300, bytes(2000 * 32, 9), 2000, WIDE);
    expect(r.different).toBe(0);
    expect(r.found).toBe(900);
  });

  it('거리가 같은 이웃이 많아도 같은 것을 같은 순서로 고른다(1·2등 비율 검사, 마지막 등수의 동점)', () => {
    // 원본 40개마다 똑같은 것 2개(1·2등 동점)와 비트 하나만 바꾼 것 10개(3등부터 동점)
    const base = bytes(40 * 32, 21);
    const data = new Uint8Array(40 * 12 * 32);
    for (let i = 0; i < 480; i++) {
      data.set(base.subarray((i % 40) * 32, (i % 40) * 32 + 32), i * 32);
      const v = Math.floor(i / 40);
      if (v > 1) data[i * 32 + v * 2]! ^= 1 << (v % 8);
    }
    const r = compare(base, 40, data, 480, WIDE);
    expect(r.different).toBe(0);
    expect(r.tied).toBeGreaterThanOrEqual(80);
    // 모두 같은 기술자: 전부 동점
    const same = new Uint8Array(64 * 32).fill(0x5a);
    expect(compare(same, 4, same, 64, WIDE)).toMatchObject({ different: 0, tied: 8 });
  });

  it('거리 0과 256의 끝값도 같다', () => {
    const data = new Uint8Array(3 * 32);
    data.fill(0xff, 32, 64);
    data.fill(0x80, 64);
    // 비트를 보지 않는 표: 모든 행이 후보
    const all = { tables: 1, bits: 0 };
    const zeros = createLshIndex(data, 3, all).knn(new Uint8Array(32), 0, 4);
    expect(zeros).toEqual([
      { row: 0, dist: 0 },
      { row: 2, dist: 32 },
      { row: 1, dist: 256 },
    ]);
    expect(compare(data, 3, data, 3, all).different).toBe(0);
  });

  it.each([0, 1, 2, 3, 4])(
    '기술자가 버퍼의 %i바이트에서 시작하고 뒤에 바이트가 남아도 같다',
    (offset) => {
      const rows = 400;
      const raw = bytes(offset + rows * 32 + 7, 33);
      const queries = bytes(offset + 60 * 32 + 5, 41);
      const data = raw.subarray(offset);
      const q = queries.subarray(offset);
      const r = compare(q, 60, data, rows, WIDE);
      expect(r.different).toBe(0);
      expect(r.found).toBe(180);
      // 4바이트에 맞춰 복사해 둔 것과도 같다
      const aligned = createLshIndex(data.slice(0, rows * 32), rows, WIDE);
      const view = createLshIndex(data, rows, WIDE);
      for (let i = 0; i < 60; i++)
        expect(view.knn(q, i * 32, 4)).toEqual(aligned.knn(q.slice(), i * 32, 4));
    },
  );

  it('행이 없거나 하나뿐이어도 같다', () => {
    expect(compare(bytes(32, 1), 1, new Uint8Array(0), 0, WIDE).different).toBe(0);
    const one = bytes(32, 2);
    expect(compare(one, 1, one, 1, WIDE)).toMatchObject({ different: 0, found: 3 });
  });
});

const DIR = path.join(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
  'fixtures/capture/fold',
);

describe.skipIf(!fs.existsSync(DIR))('LSH 색인: 실기기 프레임(갤럭시 폴드)', () => {
  let cv: OpenCv;
  beforeAll(async () => {
    cv = (await loadCvForTest()).cv;
  }, 60_000);

  /** 실시간 인식과 같은 ORB 설정으로 뽑은 기술자(사진 크기는 사진 등록과 같게) */
  async function descriptors(name: string): Promise<Uint8Array> {
    const file = path.join(DIR, `${name}.jpg`);
    const meta = await sharp(file).metadata();
    const plan = photoMatchPlan(meta.width!, meta.height!);
    const { data, info } = await sharp(file)
      .resize(plan.width, plan.height)
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const gray = cv.matFromArray(info.height, info.width, cv.CV_8UC1, data);
    const kp = new cv.KeyPointVector();
    const out = new cv.Mat();
    const mask = new cv.Mat();
    const harris = cv.ORB_HARRIS_SCORE;
    const orb = new cv.ORB(6000, 1.2, 8, 15, 0, 2, harris?.value ?? harris ?? 0, 31, 10);
    orb.detectAndCompute(gray, mask, kp, out);
    const copy = (out.data as Uint8Array).slice(0, (kp.size() as number) * 32);
    for (const m of [gray, kp, out, mask, orb]) m.delete();
    return copy;
  }

  it.each([
    ['접은 화면 서포트 목록', 'fold_owned_card_01', 'supports'],
    ['펼친 화면 서포트 목록', 'unfold_support_01', 'supports'],
    ['접은 화면 우마무스메 목록', 'fold_owned_uma_01', 'cards'],
    ['펼친 화면 우마무스메 목록', 'unfold_owned_01', 'cards'],
    ['접은 화면 상세', 'fold_factor_01', 'supports'],
    ['펼친 화면 상세', 'unfold_factor_01', 'supports'],
  ] as const)(
    '%s: 앱의 템플릿 색인과 사진 색인에서 특징점의 이웃이 같다',
    async (_label, name, kind) => {
      const photo = await descriptors(name);
      const count = photo.length / 32;
      expect(count).toBeGreaterThan(2000);
      const templates = readTemplatesForTest(kind);
      const rows = templates.reduce((s, t) => s + t.count, 0);
      const all = new Uint8Array(rows * 32);
      let at = 0;
      for (const t of templates) {
        all.set(t.descriptors.subarray(0, t.count * 32), at);
        at += t.count * 32;
      }
      // 실시간 인식: 사진 → 템플릿 전체(기본 표)
      const live = compare(sample(photo, 1000), 1000, all, rows);
      expect(live.different).toBe(0);
      expect(live.found).toBeGreaterThan(1000);
      expect(live.tied).toBeGreaterThan(20);
      // 사진 등록: 템플릿 → 사진(createPhotoMatcher의 표)
      const photoIndex = { tables: 24, bits: 12 };
      expect(compare(sample(all, 3000), 3000, photo, count, photoIndex).different).toBe(0);
    },
    120_000,
  );
});
