/**
 * ORB 템플릿을 원본 PNG에서 다시 만든다(사진 보유 등록·화면 인식용).
 * 런타임(T03)과 같은 OpenCV.js 빌드(@techstark/opencv-js 5.0.0-release.1 = 현행 vendor/opencv.js와 동일 파일)를 쓴다.
 *
 *   pnpm --filter @uma/build-data vision -- --src <압축본>/dist/assets
 *   pnpm --filter @uma/build-data vision:low    (SR·R, 원본 없이 저장소의 WebP로)
 *
 * 출력: packages/assets/vision/orb-{cards,supports}.bin + .json(메타)
 * 처리: RGBA → GRAY(COLOR_RGBA2GRAY) → 긴 변 400px 이하로 INTER_LINEAR 축소 → ORB(650점, edge 15, fast 10)
 * 대상: 육성 카드 전체, 서포트는 SSR만(R·SR은 항상 보유로 취급해 보유 인식 대상이 아님).
 * SR·R은 육성 시작 화면에서만 대조하므로 따로 둔다(low-supports, D353). 칸 크기로 줄인 그림과 재 보니 400점이면 넉넉하다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { OrbTemplateIndex, OrbTemplateKind } from '@uma/schema/data';
import { OrbTemplateIndex as OrbTemplateIndexSchema } from '@uma/schema/data';
import { ASSETS_ROOT, GENERATED } from './paths';
import { readJson, sha256, stringify, writeFile } from './util';

const ORB_PARAMS = {
  nfeatures: 650,
  edgeThreshold: 15,
  fastThreshold: 10,
  maxSide: 400,
} as const;

async function loadCv(): Promise<any> {
  const mod: any = (await import('@techstark/opencv-js')).default;
  const cv = mod instanceof Promise ? await mod : mod;
  if (!cv.Mat) await new Promise<void>((resolve) => (cv.onRuntimeInitialized = () => resolve()));
  return cv;
}

interface Target {
  kind: OrbTemplateKind;
  ids: string[];
  /** 원본 그림 파일 */
  file: (id: string) => string;
  nfeatures: number;
}

const supportIds = (want: (rarity: number) => boolean): string[] =>
  readJson(path.join(GENERATED, 'supports.json'))
    .items.filter((s: any) => want(s.rarity))
    .map((s: any) => s.id);

export function buildVision(srcDir: string): Promise<void> {
  const file = (kind: string) => (id: string) => path.join(srcDir, kind, `${id}.png`);
  const cards = readJson(path.join(GENERATED, 'cards.json')).items.map((c: any) => c.id);
  const { nfeatures } = ORB_PARAMS;
  return buildTemplates([
    { kind: 'cards', ids: cards, file: file('cards'), nfeatures },
    { kind: 'supports', ids: supportIds((r) => r === 3), file: file('supports'), nfeatures },
  ]);
}

export const buildLowSupports = (): Promise<void> =>
  buildTemplates([
    {
      kind: 'low-supports',
      ids: supportIds((r) => r < 3),
      file: (id) => path.join(ASSETS_ROOT, 'images/supports', `${id}.webp`),
      nfeatures: 400,
    },
  ]);

async function buildTemplates(targets: readonly Target[]): Promise<void> {
  const sharp = (await import('sharp')).default;
  const cv = await loadCv();
  const harris =
    typeof cv.ORB_HARRIS_SCORE === 'number'
      ? cv.ORB_HARRIS_SCORE
      : (cv.ORB_HARRIS_SCORE?.value ?? 0);
  const pkgJson = path.resolve(
    path.dirname(fileURLToPath(import.meta.resolve('@techstark/opencv-js'))),
    '../package.json',
  );
  const engine = `@techstark/opencv-js ${JSON.parse(fs.readFileSync(pkgJson, 'utf8')).version}`;

  for (const { kind, ids, file: fileOf, nfeatures } of targets) {
    const orb = new cv.ORB(
      nfeatures,
      1.2,
      8,
      ORB_PARAMS.edgeThreshold,
      0,
      2,
      harris,
      31,
      ORB_PARAMS.fastThreshold,
    );
    const chunks: Buffer[] = [];
    const items: OrbTemplateIndex['items'] = [];
    let offset = 0;
    const missing: string[] = [];
    for (const id of ids) {
      const file = fileOf(id);
      if (!fs.existsSync(file)) {
        missing.push(id);
        continue;
      }
      const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const rgba = cv.matFromArray(info.height, info.width, cv.CV_8UC4, data);
      const gray = new cv.Mat();
      cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
      const scale = Math.min(1, ORB_PARAMS.maxSide / Math.max(info.width, info.height));
      const small = new cv.Mat();
      const w = Math.round(info.width * scale);
      const h = Math.round(info.height * scale);
      cv.resize(gray, small, new cv.Size(w, h), 0, 0, cv.INTER_LINEAR);
      const kp = new cv.KeyPointVector();
      const des = new cv.Mat();
      const mask = new cv.Mat();
      orb.detectAndCompute(small, mask, kp, des);
      const count = kp.size();
      if (count > 0 && des.cols !== 32) throw new Error(`${kind}/${id}: 기술자 길이 ${des.cols}`);
      const pts = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        const k = kp.get(i);
        pts[i * 2] = k.pt.x;
        pts[i * 2 + 1] = k.pt.y;
      }
      const ptsBuf = Buffer.from(pts.buffer);
      const desBuf = Buffer.from(des.data as Uint8Array);
      chunks.push(ptsBuf, desBuf);
      items.push({ id, w, h, count, offset });
      offset += ptsBuf.length + desBuf.length;
      for (const m of [rgba, gray, small, kp, des, mask]) m.delete();
    }
    const bin = Buffer.concat(chunks);
    const index: OrbTemplateIndex = {
      schemaVersion: 1,
      kind,
      bin: `orb-${kind}.bin`,
      binBytes: bin.length,
      binSha256: sha256(bin),
      params: { ...ORB_PARAMS, nfeatures, descriptorBytes: 32, engine },
      items,
    };
    OrbTemplateIndexSchema.parse(index);
    const dir = path.join(ASSETS_ROOT, 'vision');
    writeFile(path.join(dir, index.bin), bin);
    writeFile(path.join(dir, `orb-${kind}.json`), stringify(index, true));
    const avg = items.reduce((s, i) => s + i.count, 0) / Math.max(1, items.length);
    console.log(
      `vision ${kind}: ${items.length}개 템플릿, 평균 ${avg.toFixed(0)}점, ${(bin.length / 1e6).toFixed(2)}MB`,
    );
    if (missing.length) console.warn(`  원본 없음 ${missing.length}건: ${missing.join(', ')}`);
    orb.delete();
  }
}
