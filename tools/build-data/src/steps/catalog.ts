import type {
  Card,
  Character,
  KrJpOffsetModel,
  ServerDates,
  Support,
  SupportType,
} from '@uma/schema/data';
import { isoToKstDate, makeKrEstimator } from '@uma/data/server-date';
import { byId, pushTo, sid, stripDatePrefix, uniqSorted } from '../util';

const SUPPORT_TYPES: SupportType[] = [
  'speed',
  'stamina',
  'power',
  'guts',
  'wit',
  'friend',
  'group',
];

export interface CatalogInput {
  catalog: any;
  ko: any;
  skills: any;
  releases: {
    cards: { id: string; jp: string | null; kr: string | null }[];
    supports: { id: string; jp: string | null; kr: string | null }[];
  };
  model: Pick<KrJpOffsetModel, 'anchors' | 'extrapolation'>;
  /** 인벤 한국 목록 스냅숏(sources/kr-presence.json). 있으면 한국 출시 여부 보충에 쓴다 */
  presence?: { checkedAt: string; cards: string[]; supports: string[] } | null;
}

export interface CatalogOutput {
  characters: Character[];
  cards: Card[];
  supports: Support[];
  warnings: string[];
  /** 한국 날짜 원본이 없고 인벤 한국 목록에만 있는 항목("card 110902" 형식). 날짜는 krEstimated(격차 모델) */
  presenceFilled: string[];
}

/** 출시 확인 정보(인벤 목록) */
interface Presence {
  present: boolean;
  checkedAt: string;
}

/** 날짜를 정하면서 모은 확인 거리("card 110902" 형식 이름표) */
interface DateLog {
  mismatches: string[];
  /** 산출 경고 목록 그 자체(항목마다 바로 쌓는다). 나머지는 dateWarnings가 한 줄로 묶는다 */
  warnings: string[];
  filled: string[];
  absent: string[];
}

function makeDates(
  jpIso: string | null,
  krFromKo: string | null,
  release: { jp: string | null; kr: string | null } | undefined,
  estimate: (jpDate: string) => string,
  presence: Presence | null,
  log: DateLog,
  label: string,
): ServerDates {
  const { mismatches, warnings } = log;
  // 일본 날짜는 격차 모델과 같은 출처(GameTora)를 우선한다. 없으면 일본 DB(catalog) 공개 시각.
  const catalogJp = jpIso ? isoToKstDate(jpIso) : null;
  const jpDate = release?.jp ?? catalogJp;
  if (catalogJp && release?.jp && release.jp !== catalogJp)
    mismatches.push(`${label}(${release.jp}/${catalogJp})`);
  const krDate = krFromKo ?? release?.kr ?? null;
  if (krFromKo && release?.kr && release.kr !== krFromKo) {
    warnings.push(`${label}: 한국 출시일 불일치 ko=${krFromKo} gametora=${release.kr} (ko 사용)`);
  }
  if (!krDate && presence?.present) {
    // 한국 출시일 원본은 비었지만 인벤 한국 목록에 있다. 인벤은 발표만 된(출시 전) 카드도 미리 싣고 날짜를 주지 않으므로
    // 확정일(krDate)로 쓰지 않고 격차 모델 추정일을 krEstimated에 둔다(DOM-08 확정/추정 구분, 총괄 결정 2026-12-13).
    // 출시 판정은 추정+7일 규칙(domain/kr-release)이 맡고, 공식 날짜가 확인되면 overrides로 krDate를 적는다.
    log.filled.push(label);
    return { krDate: null, krEstimated: jpDate ? estimate(jpDate) : presence.checkedAt, jpDate };
  }
  if (krDate && presence && !presence.present && krDate <= presence.checkedAt)
    log.absent.push(label);
  return {
    krDate,
    krEstimated: !krDate && jpDate ? estimate(jpDate) : null,
    jpDate,
  };
}

/** 스킬 → 서포트 목록(hint·event)을 서포트 → 스킬로 뒤집는다 */
function skillsBySupport(skills: any[], field: 'hint' | 'event'): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const s of skills) for (const sup of s[field] ?? []) pushTo(out, sid(sup), sid(s.id));
  return out;
}

/** c: catalog 카드, k: ko.json 명칭, sk: skills.json 캐릭터 스킬 */
function toCard(id: string, c: any, k: any, sk: any, dates: ServerDates): Card {
  return {
    id,
    characterId: sid(c.characterId),
    name: k.name ?? null,
    title: k.title ?? null,
    nameJa: c.character.name,
    titleJa: c.title,
    rarity: c.rank,
    limited: Boolean(c.limited),
    growth: {
      speed: c.talentSpeed,
      stamina: c.talentStamina,
      power: c.talentPow,
      guts: c.talentGuts,
      wit: c.talentWiz,
    },
    aptitudes: {
      turf: c.aptitudeTurf,
      dirt: c.aptitudeDirt,
      short: c.aptitudeShort,
      mile: c.aptitudeMile,
      middle: c.aptitudeMiddle,
      long: c.aptitudeLong,
      runner: c.aptitudeRunner,
      leader: c.aptitudeLeader,
      betweener: c.aptitudeBetweener,
      chaser: c.aptitudeChaser,
    },
    skills: {
      unique: (sk?.unique ?? []).map(sid),
      innate: (sk?.innate ?? []).map(sid),
      awakening: (sk?.awakening ?? []).map(sid),
      event: (sk?.event ?? []).map(sid),
      evolution: (sk?.evolution ?? []).map(sid),
    },
    dates,
  };
}

/** s: catalog 서포트, k: ko.json 명칭, meta: skills.json 서포트 */
function toSupport(
  id: string,
  s: any,
  k: any,
  meta: any,
  own: { hint: string[]; event: string[] },
  dates: ServerDates,
): Support {
  const type = SUPPORT_TYPES[s.command];
  if (!type) throw new Error(`support ${id}: 알 수 없는 command ${s.command}`);
  return {
    id,
    characterId: meta?.characterId != null ? sid(meta.characterId) : null,
    name: k.name ?? null,
    title: k.title ?? null,
    nameJa: s.name,
    titleJa: s.title,
    rarity: s.rarity,
    type,
    hintSkills: uniqSorted(own.hint),
    eventSkills: uniqSorted(own.event),
    dates,
  };
}

/** 카드 목록에서 캐릭터를 모은다. 한국어 이름은 이름이 있는 첫 카드의 것 */
function collectCharacters(catalogCards: any[], koCards: any): Character[] {
  const koName = new Map<string, string>();
  for (const c of catalogCards) {
    const name = koCards[sid(c.id)]?.name;
    if (name && !koName.has(sid(c.characterId))) koName.set(sid(c.characterId), name);
  }
  const chars = new Map<string, Character>();
  for (const c of catalogCards) {
    const id = sid(c.characterId);
    if (chars.has(id)) continue;
    chars.set(id, {
      id,
      name: koName.get(id) ?? null,
      nameJa: c.character.name,
      nameEn: c.character.alphabetName ?? null,
      colorMain: c.character.uiColorMain ?? null,
      colorSub: c.character.uiColorSub ?? null,
    });
  }
  return [...chars.values()].sort(byId);
}

/** 날짜 확인 거리를 종류별 한 줄로 */
function dateWarnings(log: DateLog, presenceCheckedAt: string | undefined): string[] {
  const out: string[] = [];
  if (log.mismatches.length) {
    out.push(
      `일본 출시일 GameTora/catalog 불일치 ${log.mismatches.length}건(GameTora 사용): ${log.mismatches.slice(0, 5).join(', ')}${log.mismatches.length > 5 ? ' …' : ''}`,
    );
  }
  if (log.filled.length) {
    out.push(
      `한국 출시일 없음, 인벤 한국 목록(${presenceCheckedAt})에만 있음 → krEstimated=격차 모델 추정일(공식 날짜 확인 시 overrides) ${log.filled.length}건: ${log.filled.join(', ')}`,
    );
  }
  if (log.absent.length) {
    out.push(
      `한국 출시일은 있지만 인벤 한국 목록에 없음 ${log.absent.length}건(확인 필요): ${log.absent.slice(0, 10).join(', ')}${log.absent.length > 10 ? ' …' : ''}`,
    );
  }
  return out;
}

export function buildCatalog(input: CatalogInput): CatalogOutput {
  const { catalog, ko, skills, releases, model, presence = null } = input;
  const warnings: string[] = [];
  const log: DateLog = { mismatches: [], warnings, filled: [], absent: [] };
  const estimate = makeKrEstimator(model);
  /** 카드·서포트 한 종류의 날짜 계산기 */
  const datesOf = (
    kind: 'card' | 'support',
    releaseList: CatalogInput['releases']['cards'],
    presentIds: string[] | undefined,
  ) => {
    const release = new Map(releaseList.map((r) => [r.id, r]));
    const present = new Set(presentIds ?? []);
    return (id: string, publishedAt: unknown, krFromKo: string | undefined): ServerDates =>
      makeDates(
        stripDatePrefix(publishedAt),
        krFromKo ?? null,
        release.get(id),
        estimate,
        presence ? { present: present.has(id), checkedAt: presence.checkedAt } : null,
        log,
        `${kind} ${id}`,
      );
  };

  const cardDates = datesOf('card', releases.cards, presence?.cards);
  const charSkills = new Map<string, any>(skills.characters.map((c: any) => [sid(c.id), c]));
  const cards: Card[] = catalog.cards.map((c: any): Card => {
    const id = sid(c.id);
    const k = ko.cards[id] ?? {};
    const sk = charSkills.get(id);
    if (!sk) warnings.push(`card ${id}: skills.json 캐릭터 스킬 없음`);
    return toCard(id, c, k, sk, cardDates(id, c.publishedAt, k.release));
  });
  cards.sort(byId);

  const supportDates = datesOf('support', releases.supports, presence?.supports);
  const supportMeta = new Map<string, any>(skills.supports.map((s: any) => [sid(s.id), s]));
  const hints = skillsBySupport(skills.skills, 'hint');
  const events = skillsBySupport(skills.skills, 'event');
  const supports: Support[] = catalog.supports.map((s: any): Support => {
    const id = sid(s.id);
    const k = ko.supports[id] ?? {};
    return toSupport(
      id,
      s,
      k,
      supportMeta.get(id),
      { hint: hints.get(id) ?? [], event: events.get(id) ?? [] },
      supportDates(id, s.publishedAt, k.release),
    );
  });
  supports.sort(byId);

  for (const [kind, map, list] of [
    ['card', ko.cards, cards],
    ['support', ko.supports, supports],
  ] as const) {
    const ids = new Set(list.map((x: { id: string }) => x.id));
    for (const id of Object.keys(map))
      if (!ids.has(id)) warnings.push(`${kind} ${id}: ko.json에만 있음(일본 DB에 없음, 제외)`);
  }
  warnings.push(...dateWarnings(log, presence?.checkedAt));
  return {
    characters: collectCharacters(catalog.cards, ko.cards),
    cards,
    supports,
    warnings,
    presenceFilled: log.filled,
  };
}
