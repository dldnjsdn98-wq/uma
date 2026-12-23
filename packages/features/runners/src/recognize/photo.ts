/**
 * '우마무스메 상세' 사진 한 장 읽기(RUN-01, 시험 중). 스탯·적성은 정해진 칸에서, 스킬은 줄을 찾아 읽는다.
 * 스킬 탭의 실제 캡처를 받기 전이라 스킬 칸의 자리는 정해 두지 않았다. DOM과 저장소를 모른다.
 */
import type { AptitudeKey } from '@uma/domain/grades';
import type { StatKeyName } from '@uma/schema/goal';
import { cropRgba, resizeRgba, type OcrEngine, type RgbaImage } from '@uma/vision';
import { findHeader, isSkillTab, listRect, readAptitudes } from './header.ts';
import { readSkillLines, type SkillReads, type SkillTextContext } from './skill-text.ts';

export interface PhotoRead {
  /**
   * - skill: 스킬 탭
   * - other: 계승·육성 정보 탭. 인자 이름을 스킬로 읽지 않게 목록은 읽지 않는다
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
/** 사진에서는 엉뚱한 글자가 섞여 붙여 넣은 글자보다 엄하게 본다 */
const MIN_SCORE = 0.8;
/** 스킬 이름처럼 생겼는데 찾지 못한 줄만 알린다 */
const MIN_CONFIDENCE = 80;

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

async function readList(
  img: RgbaImage,
  ocr: OcrEngine,
  names: SkillTextContext,
  signal?: AbortSignal,
): Promise<SkillReads> {
  const { lines } = await ocr.recognize(img, { psm: 11, ...(signal ? { signal } : {}) });
  const end = lines.findIndex((l) => l.text.replace(/\s/g, '') === '닫기');
  const list = end < 0 ? lines : lines.slice(0, end);
  // 2열 목록이라 가로로 이어 읽힌 줄은 넓은 빈칸에서 나눈다
  const pieces = list.flatMap((l) =>
    l.text.split(/\s{3,}/).map((text) => ({ text: text.trim(), sure: l.confidence })),
  );
  const reads = readSkillLines(
    pieces.map((p) => p.text),
    { ...names, minScore: MIN_SCORE },
  );
  const clear = new Set(pieces.filter((p) => p.sure >= MIN_CONFIDENCE).map((p) => p.text));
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
    return { tab: 'unknown', stats: NO_STATS, aptitudes: {}, skills };
  }
  const { frame, stats } = header;
  const aptitudes = readAptitudes(img, frame);
  if (!isSkillTab(img, frame)) return { tab: 'other', stats, aptitudes, skills: NO_SKILLS };
  const list = scaled(cropRgba(img, listRect(img, frame)), READ_UNIT / frame.unit);
  return { tab: 'skill', stats, aptitudes, skills: await readList(list, ocr, names, signal) };
}
