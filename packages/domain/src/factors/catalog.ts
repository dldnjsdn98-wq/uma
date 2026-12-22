/**
 * 인자 사전(현행 makeCatalog 규칙): 스킬 인덱스 + 인자 도감(factor-details) + 분류 사전(factor-catalog) + 레이스명.
 * 1) 한국어 명칭이 확인된 인자 대상·고유 계승 스킬(이름이 ×로 끝나지 않음). 먼저 들어온 이름이 우선
 * 2) 도감(한국어 제공)·분류 사전·레이스명을 같은 이름 위에 덮어쓴다(값이 있는 필드만)
 * 3) 청인자 5종·적인자 10종은 조건 없는 능력치·적성 인자로 고정
 * 4) ○/◎ 없이 쓴 이름은 그 계열의 ○ 항목이 하나뿐일 때만 그 항목으로 본다
 */
import type { FactorCategory } from '@uma/schema/factors';
import type { FactorCatalogFile, FactorDetail, SkillIndexItem } from '@uma/schema/data';

/** 이름 대조 키: NFKC, 공백·가운뎃점 제거, ◯→○, 소문자(현행 normalizeName) */
export function normalizeFactorName(s: string): string {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(/[\s·・]/g, '')
    .replace(/◯/g, '○')
    .toLowerCase();
}

/** 데이터 파일의 한국어 분류 → 분류 코드 */
const DATA_CATEGORY: Record<string, FactorCategory> = {
  청인자: 'stat',
  적인자: 'aptitude',
  녹인자: 'unique',
  경기장: 'race',
  스킬: 'skill',
  시나리오: 'scenario',
  각성: 'awakening',
  유전자: 'gene',
  히든: 'hidden',
  기타: 'other',
};
export const categoryFromData = (s: string | null | undefined): FactorCategory =>
  (s && DATA_CATEGORY[s]) || 'unclassified';

export const BLUE_FACTORS = ['스피드', '스태미나', '파워', '근성', '지능'] as const;
export const RED_FACTORS = [
  '잔디',
  '더트',
  '단거리',
  '마일',
  '중거리',
  '장거리',
  '도주',
  '선행',
  '선입',
  '추입',
] as const;

export interface FactorCatalogEntry {
  /** 정식명 */
  name: string;
  category: FactorCategory;
  verified: boolean;
  /** 조건 없이 효과가 있는 인자(청·적, URA 시나리오 등) */
  unconditional: boolean;
  evidence: string;
  /** 이름이 같은 스킬(흰 인자·고유 계승) */
  skill?: SkillIndexItem;
  /** 유전자: 올리는 적성 이름('잔디' 등) */
  aptitude?: string;
  /** 각성: 올리는 능력치 이름 */
  stat?: string;
  effectKind?: string;
  /** 힌트로 주는 스킬 */
  hintSkillIds: readonly string[];
  hintSkillName?: string;
  note?: string;
  conditionHint?: string;
  /** 인자 도감 id */
  detailId?: string;
}

export interface FactorCatalog {
  /** 이름(표기 흔들림 허용)으로 찾기 */
  get(name: string): FactorCatalogEntry | undefined;
  /** 스킬 id로 찾기(각성 힌트 스킬 등) */
  skill(id: string): SkillIndexItem | undefined;
  /** 정식명 목록(중복 없음, 가나다순) */
  names(): readonly string[];
  entries(): readonly FactorCatalogEntry[];
}

export interface CatalogSources {
  skills: readonly SkillIndexItem[];
  details: readonly FactorDetail[];
  catalog: Pick<FactorCatalogFile, 'items' | 'raceNames'>;
}

type Partial2 = Partial<FactorCatalogEntry> & { name: string };

/** null·undefined가 아닌 필드만 덮어쓴다(새 데이터는 빈 값을 null로 적는다) */
function assign(old: FactorCatalogEntry | undefined, f: Partial2): FactorCatalogEntry {
  const out: Partial<FactorCatalogEntry> = { ...old };
  for (const [k, v] of Object.entries(f)) if (v != null) (out as Record<string, unknown>)[k] = v;
  return {
    category: 'unclassified',
    verified: false,
    unconditional: false,
    evidence: '',
    hintSkillIds: [],
    ...out,
  } as FactorCatalogEntry;
}

const RACE_EVIDENCE = '레이스 인자 목록 · 한국어명은 로컬 명칭 대응, 상세 효과 미검증';

type EntryMap = Map<string, FactorCatalogEntry>;

/** 1) 인자 대상·고유 계승 스킬. 먼저 들어온 이름이 우선 */
function addSkills(map: EntryMap, skills: readonly SkillIndexItem[]) {
  for (const s of skills) {
    if (!s.localized || (!s.factorEligible && !s.inherited) || s.name.endsWith('×')) continue;
    const key = normalizeFactorName(s.name);
    if (map.has(key)) continue;
    map.set(
      key,
      assign(undefined, {
        name: s.name,
        category: s.inherited ? 'unique' : 'skill',
        skill: s,
        evidence: s.inherited ? '고유 계승 스킬명 대조' : '스킬 도감 조건 데이터',
        verified: true,
        hintSkillIds: [s.id],
      }),
    );
  }
}

const fromDetail = (d: FactorDetail): Partial2 => ({
  name: d.name,
  category: categoryFromData(d.category),
  verified: d.verified,
  unconditional: d.unconditional,
  evidence: d.evidence,
  aptitude: d.aptitude ?? undefined,
  stat: d.stat ?? undefined,
  effectKind: d.effectKind ?? undefined,
  hintSkillIds: d.hintSkillIds.length ? d.hintSkillIds : undefined,
  hintSkillName: d.hintSkillName ?? undefined,
  note: d.note ?? undefined,
  conditionHint: d.conditionHint ?? undefined,
  detailId: d.id ?? undefined,
});

/** 4) ○/◎ 없는 이름: 같은 계열의 ○ 항목이 하나뿐일 때만 연결 */
function linkCircleNames(map: EntryMap) {
  const bases = new Map<string, FactorCatalogEntry[]>();
  for (const f of map.values()) {
    const k = normalizeFactorName(f.name).replace(/[○◎]$/, '');
    const list = bases.get(k);
    if (list) list.push(f);
    else bases.set(k, [f]);
  }
  for (const [key, values] of bases) {
    if (map.has(key)) continue;
    const circles = values.filter((f) => f.name.endsWith('○'));
    if (circles.length === 1) map.set(key, circles[0]!);
  }
}

export function buildFactorCatalog(src: CatalogSources): FactorCatalog {
  const map: EntryMap = new Map();
  const byId = new Map(src.skills.map((s) => [s.id, s]));
  addSkills(map, src.skills);
  // 2) 도감·분류 사전·레이스명, 3) 청·적인자를 같은 이름 위에 덮어쓴다
  const put = (f: Partial2) => {
    const key = normalizeFactorName(f.name);
    map.set(key, assign(map.get(key), f));
  };
  for (const d of src.details) if (d.localized) put(fromDetail(d));
  for (const c of src.catalog.items)
    put({
      name: c.name,
      category: categoryFromData(c.category),
      evidence: c.evidence,
      verified: c.verified,
      unconditional: c.unconditional,
    });
  for (const name of src.catalog.raceNames)
    put({ name, category: 'race', evidence: RACE_EVIDENCE, verified: false });
  for (const [category, evidence, names] of [
    ['stat', '기초 능력치 인자', BLUE_FACTORS],
    ['aptitude', '마장·거리·각질 적성 인자', RED_FACTORS],
  ] as const)
    for (const name of names)
      put({ name, category, verified: true, unconditional: true, evidence });
  linkCircleNames(map);
  const unique = [...new Set(map.values())];
  const names = [...new Set(unique.map((e) => e.name))].sort((a, b) => a.localeCompare(b, 'ko'));
  return {
    get: (name) => map.get(normalizeFactorName(name)),
    skill: (id) => byId.get(id),
    names: () => names,
    entries: () => unique,
  };
}
