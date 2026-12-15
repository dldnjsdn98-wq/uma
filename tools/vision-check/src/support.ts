/** Node에서 OpenCV.js·ORB 템플릿 읽기(검증 테스트·비교표 공용) */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveOpenCv, type OpenCv, type OrbTemplateView } from '@uma/vision';

const VISION = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../packages/assets/vision',
);

// OpenCV 모듈 객체는 then을 가진 thenable이라 Promise 결과로 바로 돌려주면 다시 풀린다 → 객체로 감싼다
let cvPromise: Promise<{ cv: OpenCv }> | null = null;
export function loadCvForTest(): Promise<{ cv: OpenCv }> {
  cvPromise ??= (async () => {
    // CJS로 읽는다(ESM 네임스페이스로 받으면 then 때문에 await가 깨진다)
    const mod = createRequire(import.meta.url)('@techstark/opencv-js') as OpenCv;
    return resolveOpenCv(mod);
  })();
  return cvPromise;
}

/** packages/assets/vision/orb-{kind}.{json,bin}을 읽는다(형식: @uma/schema/data OrbTemplateIndex) */
export function readTemplatesForTest(kind: 'cards' | 'supports'): OrbTemplateView[] {
  const meta = JSON.parse(fs.readFileSync(path.join(VISION, `orb-${kind}.json`), 'utf8')) as {
    items: { id: string; count: number; offset: number; w: number; h: number }[];
  };
  const buf = fs.readFileSync(path.join(VISION, `orb-${kind}.bin`));
  const bin = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  return meta.items.map((it) => ({
    id: it.id,
    count: it.count,
    w: it.w,
    h: it.h,
    points: new Float32Array(bin, it.offset, it.count * 2),
    descriptors: new Uint8Array(bin, it.offset + it.count * 8, it.count * 32),
  }));
}
