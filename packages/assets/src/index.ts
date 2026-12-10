/**
 * 이미지·ORB 템플릿 경로 헬퍼(T01 계약).
 * 경로는 이 패키지 루트 기준 상대 경로다. 앱은 빌드 도구(Vite 등)로 이 폴더를 정적 자산으로 내보내고
 * 기준 URL을 넘겨 쓴다: assetUrl(base, cardImage('100101'))
 */
export type ImageKind = 'cards' | 'supports';
export interface ImageOptions {
  /** 목록·슬롯용 작은 이미지(가로 160px) */
  thumb?: boolean;
}

const ID = /^\d+$/;
function checkId(id: string | number): string {
  const s = String(id);
  if (!ID.test(s)) throw new Error(`이미지 id 형식 오류: ${s}`);
  return s;
}

export function imagePath(kind: ImageKind, id: string | number, opts: ImageOptions = {}): string {
  const s = checkId(id);
  return opts.thumb ? `images/${kind}/thumb/${s}.webp` : `images/${kind}/${s}.webp`;
}
export const cardImage = (id: string | number, opts?: ImageOptions): string => imagePath('cards', id, opts);
export const supportImage = (id: string | number, opts?: ImageOptions): string => imagePath('supports', id, opts);

/** ORB 템플릿 파일 경로 */
export const orbTemplatePaths = (kind: ImageKind): { meta: string; bin: string } => ({
  meta: `vision/orb-${kind}.json`,
  bin: `vision/orb-${kind}.bin`,
});

/** 기준 URL과 상대 경로를 붙인다. */
export function assetUrl(base: string, rel: string): string {
  return (base.endsWith('/') ? base : `${base}/`) + rel;
}

export interface OrbTemplate {
  id: string;
  w: number;
  h: number;
  count: number;
  /** x0, y0, x1, y1, … (count × 2) */
  points: Float32Array;
  /** count × 32바이트 ORB 기술자 */
  descriptors: Uint8Array;
}

/**
 * orb-{kind}.json 메타 + .bin 내용으로 템플릿 뷰를 만든다(복사 없음).
 * 메타 형식은 @uma/schema/data의 OrbTemplateIndex.
 */
export function parseOrbTemplates(
  meta: { binBytes: number; items: { id: string; w: number; h: number; count: number; offset: number }[] },
  bin: ArrayBuffer,
): OrbTemplate[] {
  if (bin.byteLength !== meta.binBytes) throw new Error(`템플릿 크기 불일치: ${bin.byteLength} ≠ ${meta.binBytes}`);
  return meta.items.map((it) => {
    const pointsBytes = it.count * 8;
    const end = it.offset + pointsBytes + it.count * 32;
    if (end > bin.byteLength) throw new Error(`템플릿 범위 초과: ${it.id}`);
    // Float32Array는 4바이트 정렬이 필요하다(offset은 항상 8의 배수로 만든다)
    if (it.offset % 4 !== 0) throw new Error(`템플릿 정렬 오류: ${it.id}`);
    return {
      id: it.id,
      w: it.w,
      h: it.h,
      count: it.count,
      points: new Float32Array(bin, it.offset, it.count * 2),
      descriptors: new Uint8Array(bin, it.offset + pointsBytes, it.count * 32),
    };
  });
}
