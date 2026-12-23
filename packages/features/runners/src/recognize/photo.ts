/**
 * '우마무스메 상세' 사진 한 장 읽기(RUN-01). 스탯·적성은 정해진 칸에서, 스킬은 줄을 찾아 읽는다.
 * 먼저 목록 전체를 읽고, 이름 칸에 글자가 있는데 못 맞춘 줄만 따로 읽는다. DOM과 저장소를 모른다.
 */
import type { AptitudeKey } from '@uma/domain/grades';
import type { StatKeyName } from '@uma/schema/goal';
import { cropRgba, resizeRgba, type OcrEngine, type Rect, type RgbaImage } from '@uma/vision';
import { m } from '../messages.ts';
import { readCards, type CardName } from './card-name.ts';
import { findHeader, isSkillTab, listRect, namePlate, readAptitudes } from './header.ts';
import { joinPieces, keepNameInk, nameRows, type NameLine } from './name-lines.ts';
import { endRing, type Ring } from './ring.ts';
import { cleanName, readSkillLines, type SkillReads, type SkillTextContext } from './skill-text.ts';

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
  /** 머리의 칭호와 이름으로 찾은 육성 우마무스메 후보. 확실하지 않으면 비어 있다 */
  cardIds: string[];
}

/** 글자를 읽기 좋은 크기(스탯 칸 폭 px). 폰 원본 크기와 같다 */
const READ_UNIT = 200;
const MAX_UPSCALE = 2.5;
/** 글자 인식에 넘기는 최대 화소 수 */
const MAX_PIXELS = 4_000_000;
/** 못 맞춘 줄을 다시 읽을 때 키우는 배율과 둘레 여백(글자 높이 대비) */
const RETRY_SCALE = 1.6;
const RETRY_PAD = 0.4;
/** 칭호·이름 줄을 읽는 높이(px) */
const PLATE_HEIGHT = 72;
/** 스킬 이름처럼 생겼는데 찾지 못한 줄만 알린다 */
const MIN_CONFIDENCE = 80;

/** 스킬 획득 화면에만 있는 단추 글자. 이 화면의 목록은 아직 사지 않은 스킬이다 */
const SHOP = /설명\s*생략|디폴트/;

const HANGUL = /[가-힣]{2}/;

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

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** inCell: 이름 칸에 있는 글자. 스킬 이름이 틀림없으니 못 맞추면 반드시 알린다 */
type ListLine = NameLine & { inCell: boolean };

/**
 * 읽을 줄. 스킬 탭이면 이름 칸에서 찾은 자리마다 하나씩이고, 글자 인식이 그 칸만 읽은 결과가 있으면 붙인다.
 * 두 열을 한 줄로 읽었거나 한 칸을 여러 조각으로 읽은 것은 버리고 칸을 따로 읽는다
 */
function linesToRead(found: readonly NameLine[], cells: readonly Rect[]): ListLine[] {
  const cellsOf = (l: NameLine) => cells.filter((c) => overlaps(l.rect, c));
  return [
    ...cells.map((rect) => {
      const own = found.filter((l) => overlaps(l.rect, rect));
      const only = own.length === 1 && cellsOf(own[0]!).length === 1 ? own[0]! : null;
      return { text: only?.text ?? '', confidence: only?.confidence ?? 0, rect, inCell: true };
    }),
    ...found.filter((l) => cellsOf(l).length === 0).map((l) => ({ ...l, inCell: false })),
  ];
}

/**
 * 읽은 글자를 이름으로 다듬는다. ○와 ◎는 다른 스킬인데 글자 인식이 자주 바꿔 읽어, 기호가 붙는 이름은
 * 그림에서 본 고리(ring)로 정한다. 고리가 흐릿하면 '?'를 붙여 맞추지 않은 것으로 둔다
 */
function toName(text: string, ring: Ring | 'none' | null, names: SkillTextContext): string {
  const raw = cleanName(text);
  const exact = (t: string) => {
    const hit = names.names.match(t);
    return hit?.score === 1 ? hit.skill.name : null;
  };
  const name = exact(raw);
  const plain = name != null && !/[○◎]$/.test(name);
  if (plain && !exact(`${name}○`) && !exact(`${name}◎`)) return raw;
  const known = ring === '○' || ring === '◎';
  if (name == null && !known) return raw;
  if (plain && ring === 'none') return raw;
  // 끝의 기호나, 고리를 잘못 읽은 글자 하나를 뗀다('선행 코너6', '중거리 코너ㅇ')
  const base = (name ?? raw).replace(/[^가-힣]+$/, '');
  return base ? `${base}${known ? ring : '?'}` : raw;
}

/** 스킬 목록의 이름을 읽는다. unit은 스탯 칸 폭(스킬 탭일 때). 스킬 획득 화면이면 null */
export async function readList(
  source: RgbaImage,
  unit: number | null,
  ocr: OcrEngine,
  names: SkillTextContext,
  signal?: AbortSignal,
): Promise<SkillReads | null> {
  const stop = signal ? { signal } : {};
  const img = keepNameInk(source);
  const all = joinPieces((await ocr.recognize(img, { psm: 11, ...stop })).lines);
  if (all.some((l) => SHOP.test(l.text))) return null;
  const end = all.find((l) => l.text.replace(/\s/g, '') === '닫기');
  const list = linesToRead(all, unit ? nameRows(img, unit) : []).filter(
    (l) => !end || l.rect.y < end.rect.y,
  );
  const texts: string[] = [];
  const clear = new Set<string>();
  /** 이름 칸에 글자가 있는데 아무것도 읽지 못한 줄이 있음 */
  let blank = false;
  /** 영문 이름으로도 읽을지. 한 번 실패하면 이 사진에서는 그만둔다 */
  let english = true;
  for (const line of list) {
    const ring = endRing(img, line.rect);
    const fix = (t: string) => toName(t, ring, names);
    const isName = (t: string) => readSkillLines([fix(t)], names).exact.length > 0;
    let { text, confidence } = line;
    // 이름이 정확히 맞지 않은 줄만 그 줄을 키워 한 번 더 읽고, 한글이 없으면 영문 이름으로도 읽는다
    if (!isName(text) && (unit || HANGUL.test(text))) {
      const again = async (lang: 'kor' | 'eng') => {
        const { lines } = await ocr.recognize(enlarge(img, line.rect), { psm: 7, lang, ...stop });
        return {
          text: lines.map((l) => l.text.trim()).join(' '),
          confidence: Math.min(...lines.map((l) => l.confidence)),
        };
      };
      const kor = await again('kor');
      let best = kor;
      if (english && !isName(kor.text) && !HANGUL.test(kor.text + text)) {
        try {
          best = await again('eng');
        } catch (e) {
          // 영어 데이터는 처음 쓸 때 따로 받는다. 못 받아도 이미 읽은 것은 살린다
          if (signal?.aborted) throw e;
          english = false;
        }
      }
      if (isName(best.text) || !text) ({ text, confidence } = best);
    }
    text = fix(text);
    if (!text) {
      blank ||= line.inCell;
      continue;
    }
    texts.push(text);
    // 안드로이드 엔진은 확신도를 모르면 음수를 준다. 모르는 줄은 버리지 않는다
    const sure = confidence < 0 || confidence >= MIN_CONFIDENCE;
    // 이름은 맞는데 ○인지 ◎인지 몰라 비운 것('?')도 반드시 알린다
    if (line.inCell || text.endsWith('?') || (sure && HANGUL.test(text))) clear.add(text);
  }
  const reads = readSkillLines(texts, names);
  const unknown = reads.unknown.filter((t) => clear.has(t));
  return { ...reads, unknown: blank ? [...unknown, m.photo.unreadable] : unknown };
}

export async function readPhoto(
  img: RgbaImage,
  {
    ocr,
    names,
    cards = [],
    named = [],
    signal,
  }: {
    ocr: OcrEngine;
    names: SkillTextContext;
    /** 육성 우마무스메 후보. 없으면 이름을 읽지 않는다 */
    cards?: readonly CardName[];
    /** 이미 이름을 읽은 사진의 스탯. 다섯 개가 모두 같으면 같은 주자라 이름을 다시 읽지 않는다 */
    named?: readonly PhotoRead['stats'][];
    signal?: AbortSignal;
  },
): Promise<PhotoRead> {
  const header = findHeader(img);
  if (!header) {
    const skills = await readList(scaled(img, 1), null, ocr, names, signal);
    const tab = skills ? 'unknown' : 'other';
    return { tab, stats: NO_STATS, aptitudes: {}, skills: skills ?? NO_SKILLS, cardIds: [] };
  }
  const { frame, stats } = header;
  const aptitudes = readAptitudes(img, frame);
  const keys = Object.keys(stats) as StatKeyName[];
  const again = named.some((s) => keys.every((k) => s[k] != null && s[k] === stats[k]));
  const plate = cards.length > 0 && !again ? namePlate(img, frame) : null;
  const ink = (line: RgbaImage) =>
    keepNameInk(
      resizeRgba(line, Math.round((line.width * PLATE_HEIGHT) / line.height), PLATE_HEIGHT),
    );
  const cardIds = plate
    ? await readCards({ title: ink(plate.title), name: ink(plate.name) }, cards, ocr, signal)
    : [];
  if (!isSkillTab(img, frame))
    return { tab: 'other', stats, aptitudes, skills: NO_SKILLS, cardIds };
  const rect = listRect(img, frame);
  const list = scaled(cropRgba(img, rect), READ_UNIT / frame.unit);
  const skills =
    (await readList(list, (list.width / rect.width) * frame.unit, ocr, names, signal)) ?? NO_SKILLS;
  return { tab: 'skill', stats, aptitudes, skills, cardIds };
}
