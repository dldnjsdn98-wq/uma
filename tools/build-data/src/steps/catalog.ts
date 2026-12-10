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
}

export interface CatalogOutput {
  characters: Character[];
  cards: Card[];
  supports: Support[];
  warnings: string[];
}

function makeDates(
  jpIso: string | null,
  krFromKo: string | null,
  release: { jp: string | null; kr: string | null } | undefined,
  estimate: (jpDate: string) => string,
  mismatches: string[],
  warnings: string[],
  label: string,
): ServerDates {
  // 일본 날짜는 격차 모델과 같은 출처(GameTora)를 우선한다. 없으면 일본 DB(catalog) 공개 시각.
  const catalogJp = jpIso ? isoToKstDate(jpIso) : null;
  const jpDate = release?.jp ?? catalogJp;
  if (catalogJp && release?.jp && release.jp !== catalogJp)
    mismatches.push(`${label}(${release.jp}/${catalogJp})`);
  const krDate = krFromKo ?? release?.kr ?? null;
  if (krFromKo && release?.kr && release.kr !== krFromKo) {
    warnings.push(`${label}: 한국 출시일 불일치 ko=${krFromKo} gametora=${release.kr} (ko 사용)`);
  }
  return {
    krDate,
    krEstimated: !krDate && jpDate ? estimate(jpDate) : null,
    jpDate,
  };
}

export function buildCatalog(input: CatalogInput): CatalogOutput {
  const { catalog, ko, skills, releases, model } = input;
  const warnings: string[] = [];
  const mismatches: string[] = [];
  const estimate = makeKrEstimator(model);
  const relCards = new Map(releases.cards.map((r) => [r.id, r]));
  const relSupports = new Map(releases.supports.map((r) => [r.id, r]));
  const charSkills = new Map<string, any>(skills.characters.map((c: any) => [sid(c.id), c]));
  const supportMeta = new Map<string, any>(skills.supports.map((s: any) => [sid(s.id), s]));

  // 스킬 → 서포트(힌트·이벤트) 역색인
  const hints = new Map<string, string[]>();
  const events = new Map<string, string[]>();
  for (const s of skills.skills) {
    for (const sup of s.hint ?? []) pushTo(hints, sid(sup), sid(s.id));
    for (const sup of s.event ?? []) pushTo(events, sid(sup), sid(s.id));
  }

  const koName = new Map<string, string>();
  const cards: Card[] = catalog.cards.map((c: any): Card => {
    const id = sid(c.id);
    const k = ko.cards[id] ?? {};
    const sk = charSkills.get(id);
    if (!sk) warnings.push(`card ${id}: skills.json 캐릭터 스킬 없음`);
    if (k.name && !koName.has(sid(c.characterId))) koName.set(sid(c.characterId), k.name);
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
      dates: makeDates(
        stripDatePrefix(c.publishedAt),
        k.release ?? null,
        relCards.get(id),
        estimate,
        mismatches,
        warnings,
        `card ${id}`,
      ),
    };
  });
  cards.sort(byId);

  const chars = new Map<string, Character>();
  for (const c of catalog.cards) {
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
  const characters = [...chars.values()].sort(byId);

  const supports: Support[] = catalog.supports.map((s: any): Support => {
    const id = sid(s.id);
    const k = ko.supports[id] ?? {};
    const meta = supportMeta.get(id);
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
      hintSkills: uniqSorted(hints.get(id) ?? []),
      eventSkills: uniqSorted(events.get(id) ?? []),
      dates: makeDates(
        stripDatePrefix(s.publishedAt),
        k.release ?? null,
        relSupports.get(id),
        estimate,
        mismatches,
        warnings,
        `support ${id}`,
      ),
    };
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
  if (mismatches.length) {
    warnings.push(
      `일본 출시일 GameTora/catalog 불일치 ${mismatches.length}건(GameTora 사용): ${mismatches.slice(0, 5).join(', ')}${mismatches.length > 5 ? ' …' : ''}`,
    );
  }
  return { characters, cards, supports, warnings };
}
