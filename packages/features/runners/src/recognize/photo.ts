/**
 * '우마무스메 상세' 사진 한 장 읽기(RUN-01, 시험 중). 스탯·적성은 정해진 칸에서, 스킬은 줄을 찾아 읽는다.
 * 스킬 탭의 실제 캡처를 받기 전이라 스킬 칸의 자리는 정해 두지 않았다. DOM과 저장소를 모른다.
 */
import type { AptitudeKey } from '@uma/domain/grades';
import type { StatKeyName } from '@uma/schema/goal';
import { cropRgba, resizeRgba, type OcrEngine, type Rect, type RgbaImage } from '@uma/vision';
import { findHeader, isSkillTab, listRect, readAptitudes } from './header.ts';
import { joinPieces, keepNameInk } from './name-lines.ts';
import { readSkillLines, type SkillReads, type SkillTextContext } from './skill-text.ts';

export interface PhotoRead {
  /**
   * - skill: 스킬 탭
   * - other: 계승·육성 정보 탭이나 스킬 획득 화면. 인자나 사지 않은 스킬을 습득 스킬로 읽지 않는다
   * - unknown: 스탯 표를 찾지 못했다(목록만 잘라 찍은 사진 등). 목록만 읽는다
   */
  tab: 'skill' | 'other' | 'unknown';
  stats: Record<StatKeyName, number | null>;
  aptitudes: Partial<Record<AptitudeKey, number>>;
  skills: SkillReads;
}

/** 글자를 읽기 좋은 크기(스탯 칸 폭 px). 폰 원본 크기와 같다 */
const READ_UNIT = 200;
const MAX_UPSCALE = 2.5;
/** 글자 인식에 넘기는 최대 화소 수 */
const MAX_PIXELS = 4_000_000;
/** 못 맞춘 줄을 다시 읽을 때 키우는 배율과 둘레 여백(글자 높이 대비) */
const RETRY_SCALE = 1.6;
const RETRY_PAD = 0.4;
/** 스킬 이름처럼 생겼는데 찾지 못한 줄만 알린다 */
const MIN_CONFIDENCE = 80;

/** 스킬 획득 화면에만 있는 단추 글자. 이 화면의 목록은 아직 사지 않은 스킬이다 */
const SHOP = /설명\s*생략|디폴트/;

const NO_STATS: PhotoRead['stats'] = {
  speed: null,
  stamina: null,
  power: null,
  guts: null,
  wit: null,
};
const NO_SKILLS: SkillReads = { exact: [], guess: [], unknown: [] };

function scaled(img: RgbaImage, wanted: number): RgbaImage {
  const fit = Math.sqrt(MAX_PIXELS / (img.width * img.height));
  const k = Math.min(wanted, MAX_UPSCALE, fit);
  if (Math.abs(k - 1) < 0.05) return img;
  return resizeRgba(img, Math.round(img.width * k), Math.round(img.height * k));
}

/** 줄 하나를 둘레까지 넉넉히 잘라 키운다 */
function enlarge(img: RgbaImage, { x, y, width, height }: Rect): RgbaImage {
  const pad = Math.round(height * RETRY_PAD);
  const x0 = Math.max(0, x - pad);
  const y0 = Math.max(0, y - pad);
  const crop = cropRgba(img, {
    x: x0,
    y: y0,
    width: Math.min(img.width, x + width + pad) - x0,
    height: Math.min(img.height, y + height + pad) - y0,
  });
  return resizeRgba(
    crop,
    Math.round(crop.width * RETRY_SCALE),
    Math.round(crop.height * RETRY_SCALE),
  );
}

/** 스킬 목록의 이름을 읽는다. 스킬 획득 화면이면 null */
async function readList(
  source: RgbaImage,
  ocr: OcrEngine,
  names: SkillTextContext,
  signal?: AbortSignal,
): Promise<SkillReads | null> {
  const stop = signal ? { signal } : {};
  const img = keepNameInk(source);
  const all = joinPieces((await ocr.recognize(img, { psm: 11, ...stop })).lines);
  if (all.some((l) => SHOP.test(l.text))) return null;
  const end = all.find((l) => l.text.replace(/\s/g, '') === '닫기');
  const list = all.filter((l) => !end || l.rect.y < end.rect.y);
  // 이름이 정확히 맞지 않은 줄만 그 줄을 키워 한 번 더 읽는다
  const texts: string[] = [];
  const clear = new Set<string>();
  for (const line of list) {
    let { text } = line;
    if (readSkillLines([text], names).exact.length === 0 && /[가-힣]{2}/.test(text)) {
      const again = await ocr.recognize(enlarge(img, line.rect), { psm: 7, ...stop });
      const retry = again.lines.map((l) => l.text.trim()).join(' ');
      if (readSkillLines([retry], names).exact.length > 0) text = retry;
    }
    texts.push(text);
    // 안드로이드 엔진은 확신도를 모르면 음수를 준다. 모르는 줄은 버리지 않는다
    if (line.confidence < 0 || line.confidence >= MIN_CONFIDENCE) clear.add(text);
  }
  const reads = readSkillLines(texts, names);
  return {
    ...reads,
    unknown: reads.unknown.filter((t) => clear.has(t) && /[가-힣]{2}/.test(t)),
  };
}

export async function readPhoto(
  img: RgbaImage,
  { ocr, names, signal }: { ocr: OcrEngine; names: SkillTextContext; signal?: AbortSignal },
): Promise<PhotoRead> {
  const header = findHeader(img);
  if (!header) {
    const skills = await readList(scaled(img, 1), ocr, names, signal);
    const tab = skills ? 'unknown' : 'other';
    return { tab, stats: NO_STATS, aptitudes: {}, skills: skills ?? NO_SKILLS };
  }
  const { frame, stats } = header;
  const aptitudes = readAptitudes(img, frame);
  if (!isSkillTab(img, frame)) return { tab: 'other', stats, aptitudes, skills: NO_SKILLS };
  const list = scaled(cropRgba(img, listRect(img, frame)), READ_UNIT / frame.unit);
  const skills = (await readList(list, ocr, names, signal)) ?? NO_SKILLS;
  return { tab: 'skill', stats, aptitudes, skills };
}
