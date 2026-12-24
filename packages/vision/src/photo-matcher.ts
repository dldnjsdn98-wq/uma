/**
 * 사진 등록(IMP-01)용 ORB 대조. createOrbMatcher(템플릿마다 사진 전체와 전수 비교)의 결과를 몇 배 빠르게 구한다.
 *  1) 사진 특징점으로 LSH 색인을 만들고, 템플릿 특징점마다 가까운 이웃을 물어 좋은 매치일 만한 것만 고른다.
 *     전수 비교와 묻는 방향(템플릿 → 사진)이 같아서, 비슷한 의상끼리 매치를 빼앗지 않는다
 *  2) 고른 것을 사진 전체와 정확히 비교해 진짜 좋은 매치를 센다
 *  3) 그 수가 충분한 템플릿만 전수 비교와 똑같이 처리한다(좋은 매치 → homography)
 * 그래서 전수 비교가 찾지 않는 것은 나오지 않는다. 색인은 어림이라 1)에서 매치를 몇 개 놓칠 수 있어, 3)으로 넘기는
 * 기준을 최소 매치 수보다 낮게 둔다. 측정한 사진에서는 결과가 모두 같았지만(D57) 겨우 통과하는 카드까지 보장하지는 않는다.
 */
import { packDescriptors, pickRows, ratioMatches, type PackedDescriptors } from './exact-knn.ts';
import type { PlacedHit } from './group.ts';
import { createLshIndex, type LshIndex } from './lsh.ts';
import {
  AbortError,
  DEFAULT_MATCH_PARAMS,
  detectFeatures,
  toHit,
  toResult,
  withHomography,
  yieldTask,
  type FeatureMatcher,
  type MatchParams,
  type OpenCv,
  type OrbTemplateView,
  type PhotoFeatures,
  type PointPairs,
} from './orb.ts';

/** 사진 특징점(1만 개 안팎) 색인. 비트가 서로 독립이라면 거리 40의 이웃을 96%, 50은 84%쯤 찾는다 */
const PHOTO_INDEX = { tables: 24, bits: 12 };
/** 색인이 놓칠 수 있다고 보는 좋은 매치 수 */
const INDEX_SLACK = 4;

export function createPhotoMatcher(cv: OpenCv, base?: Partial<MatchParams>): FeatureMatcher {
  return {
    // 사진마다 색인을 새로 만들고 버리므로 붙잡고 있는 메모리가 없다
    dispose() {},
    async match(image, templates, opts = {}) {
      const p: MatchParams = { ...DEFAULT_MATCH_PARAMS, ...base, ...opts.params };
      const pause = async () => {
        await yieldTask();
        if (opts.signal?.aborted) throw new AbortError();
      };
      if (opts.signal?.aborted) throw new AbortError();
      const photo = detectFeatures(cv, image, p);
      const hits: PlacedHit[] = [];
      try {
        // 기다리는 동안 WASM 메모리가 늘면 원본 배열이 무효가 될 수 있어 복사본만 쓴다
        const all = packDescriptors(photo.descriptors.data as Uint8Array, photo.count);
        const index = createLshIndex(new Uint8Array(all.buffer), photo.count, PHOTO_INDEX);
        for (let i = 0; i < templates.length; i++) {
          if (i % 10 === 0) {
            opts.onProgress?.(i, templates.length);
            await pause();
          }
          const t = templates[i]!;
          const query = packDescriptors(t.descriptors, t.count);
          if (countGood(index, t, query, all, p.ratio) < p.minGoodMatches - INDEX_SLACK) continue;
          await pause();
          const hit = matchExact(cv, t, query, photo, all, p);
          if (hit) hits.push(hit);
        }
        opts.onProgress?.(templates.length, templates.length);
      } finally {
        photo.descriptors.delete();
      }
      return toResult(hits, photo, p);
    },
  };
}

/** 색인으로 고른 뒤 사진 전체로 확인한 좋은 매치 수(전수 비교보다 많지 않다) */
function countGood(
  index: LshIndex,
  t: OrbTemplateView,
  query: PackedDescriptors,
  all: PackedDescriptors,
  ratio: number,
): number {
  const rows: number[] = [];
  for (let r = 0; r < t.count; r++) {
    const [first, second] = index.knn(t.descriptors, r * 32, 2);
    // 색인이 찾은 두 번째는 진짜 두 번째보다 가깝지 않다: 여기서 떨어지면 정확히 봐도 떨어진다
    if (first && first.dist < ratio * (second?.dist ?? Infinity)) rows.push(r);
  }
  let good = 0;
  ratioMatches(pickRows(query, rows), all, ratio, () => good++);
  return good;
}

/** 템플릿 하나를 사진 전체와 정확히 비교하고 homography로 확인한다 */
function matchExact(
  cv: OpenCv,
  t: OrbTemplateView,
  query: PackedDescriptors,
  photo: PhotoFeatures,
  all: PackedDescriptors,
  p: MatchParams,
): PlacedHit | null {
  const pairs: PointPairs = { template: [], photo: [] };
  ratioMatches(query, all, p.ratio, (q, r) => {
    pairs.template.push(t.points[q * 2]!, t.points[q * 2 + 1]!);
    pairs.photo.push(photo.x[r]!, photo.y[r]!);
  });
  if (pairs.template.length / 2 < p.minGoodMatches) return null;
  return withHomography(cv, pairs, p, (h) => toHit(t, h, pairs));
}
