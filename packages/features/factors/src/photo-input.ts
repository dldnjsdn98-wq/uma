/**
 * 인식할 사진 준비. 계승 상세 화면 전체 사진이면 인자 목록만 자른다(D167). 사진은 기기 안에서만 다룬다.
 */
import { ASSET_BASE } from '@uma/runtime';
import type { FactorCrop } from '@uma/schema/factors';
import type { RgbaImage } from '@uma/vision';
import { absoluteAssetBase, frameAnalyzerClient } from '@uma/workers/vision';
import { DEFAULT_CROP } from './actions.ts';
import { cropForRecognize } from './image-io.ts';
import { detailCrop } from './recognize/detail.ts';
import { ORIGINAL_FACTOR_CROP } from './recognize/pixels.ts';

/** 화면 판별에 넘길 사진 폭. 칸을 찾는 데는 이만큼이면 된다 */
const LOCATE_WIDTH = 1080;
/** 화면 판별기의 흐름 이름: 실시간 인식이 쓰는 기억과 섞이지 않게 */
const STREAM = 'factor-photo';

/** 계승 상세 화면 전체 사진이면 인자 목록의 자리. 실시간 인식과 같은 화면 판별기를 쓴다. 판별하지 못하면 null */
async function locateDetail(src: ImageBitmap, signal: AbortSignal): Promise<FactorCrop | null> {
  try {
    const { loadScreenProfiles } = await import('@uma/capture');
    const k = Math.min(1, LOCATE_WIDTH / src.width);
    const pixels = await createImageBitmap(src, {
      resizeWidth: Math.round(src.width * k),
      resizeHeight: Math.round(src.height * k),
    });
    const analyzer = frameAnalyzerClient(absoluteAssetBase(ASSET_BASE), signal);
    // 앞 사진에서 고정한 게임 영역을 이어받지 않는다
    analyzer.reset({ stream: STREAM });
    const info = await analyzer.ingest(
      { pixels, width: pixels.width, height: pixels.height, index: 0, at: 0 },
      { profiles: loadScreenProfiles(), stream: STREAM },
    );
    analyzer.release(info.id);
    return info.kind === 'factor-detail' && info.list
      ? detailCrop(info.list, info.width, info.height)
      : null;
  } catch {
    // 판별기를 못 쓰면 전처럼 사진을 그대로 읽는다
    signal.throwIfAborted();
    return null;
  }
}

const sameCrop = (a: FactorCrop, b: FactorCrop) =>
  (['top', 'bottom', 'left', 'right'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.01);

/**
 * 인식할 사진 준비. 사용자가 직접 자르지 않은 계승 상세 화면이면 인자 목록만 자르고 detail로 알린다(D167).
 * 그 밖에는 crop대로 자른다.
 */
export async function photoForRecognize(
  src: ImageBitmap,
  crop: FactorCrop,
  signal: AbortSignal,
): Promise<{ image: RgbaImage; detail: boolean }> {
  const untouched = sameCrop(crop, DEFAULT_CROP) || sameCrop(crop, ORIGINAL_FACTOR_CROP);
  const list = untouched ? await locateDetail(src, signal) : null;
  signal.throwIfAborted();
  return { image: cropForRecognize(src, list ?? crop), detail: list !== null };
}

/** 여러 장을 준비하며 계승 상세 화면인 사진의 번호를 모은다 */
export function photoBatch() {
  const images: RgbaImage[] = [];
  const detail = new Set<number>();
  return {
    images,
    detail,
    add(photo: { image: RgbaImage; detail: boolean }) {
      if (photo.detail) detail.add(images.length);
      images.push(photo.image);
    },
  };
}
