/**
 * 공략(GDE, T08): legacy 공략 2종을 공략 형식(GuideFile v2)으로 바꾸고,
 * 직접 작성한 공략(sources/guides/{eventId}/{slug}.json)을 모아 검사한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import type { GuideEntry, GuideFile, GuidePace } from '@uma/schema/data';
import { cmpStr } from '../util';

export type GuideInput = z.input<typeof GuideFile>;
type SkillRef = { id: string | null; name: string };

const ref = (s: any): SkillRef =>
  typeof s === 'string'
    ? { id: null, name: s }
    : { id: s.id == null ? null : String(s.id), name: String(s.name) };

/** legacy pace('escape'|'leader'…) + style('1'~'4') → 공략 각질 */
function legacyPace(pace: unknown, style: unknown): GuidePace {
  if (pace === 'escape') return 'escape';
  const s = String(style);
  if (s === '1' || s === '2' || s === '3' || s === '4') return s;
  throw new Error(`공략 각질을 알 수 없음: pace=${String(pace)} style=${String(style)}`);
}

/** 각질별 기본 그룹 id(legacy 대회 공략의 escape·leader와 맞춘다) */
const PACE_GROUP_ID: Record<GuidePace, string> = {
  escape: 'escape',
  '1': 'front',
  '2': 'leader',
  '3': 'stalker',
  '4': 'closer',
};

/** legacy 대회 공략의 출처 순서(현행 화면이 쓰던 이름표) */
const CAMPAIGN_LINK_LABELS = ['인자작 공략', '대도주 공략', '선행 공략'];

/** legacy cm39-guide.json(주자·각질 그룹·본육성 프리셋) → GuideFile */
export function convertLegacyCampaign(raw: any): GuideInput {
  const inherited = (raw.inherited ?? []).map((x: any) => ({
    id: x.id == null ? null : String(x.id),
    name: String(x.name),
    cards: (x.cards ?? []).map(String),
  }));
  // 계승기는 원문이 이름만 적었다 → 공략의 계승기 목록에서 id를 찾는다
  const inheritedId = new Map<string, string | null>(inherited.map((x: any) => [x.name, x.id]));
  const groupPace = new Map<string, GuidePace>();
  for (const r of raw.runners ?? []) groupPace.set(r.pace, legacyPace(r.pace, r.style));
  const groups = Object.entries(raw.groups ?? {}).map(([id, g]: [string, any]) => {
    const pace = groupPace.get(id);
    if (!pace) throw new Error(`공략 그룹 ${id}: 주자가 없어 각질을 정할 수 없음`);
    return {
      id,
      pace,
      note: g.note ?? null,
      source: g.source ?? null,
      required: (g.required ?? []).map(ref),
      recommended: (g.recommended ?? []).map(ref),
      conditional: (g.conditional ?? []).map(ref),
      parentSkills: (g.parentSkills ?? []).map((s: any) => {
        const r = ref(s);
        return { name: r.name, id: r.id ?? inheritedId.get(r.name) ?? null };
      }),
      presets: [],
    };
  });
  return {
    schemaVersion: 3,
    key: `${raw.event}/campaign`,
    eventId: String(raw.event),
    kind: 'campaign',
    title: '주자별 공략',
    publishedAt: null,
    checkedAt: raw.checkedAt ?? null,
    links: (raw.sources ?? []).map((url: string, i: number) => ({
      label: CAMPAIGN_LINK_LABELS[i] ?? '참고 공략',
      url,
    })),
    scenario: raw.scenario
      ? {
          id: String(raw.scenario.id),
          name: String(raw.scenario.name),
          status: raw.scenario.status ?? null,
          source: raw.scenario.source ?? null,
        }
      : null,
    groups,
    runners: (raw.runners ?? []).map((r: any) => ({
      cardId: String(r.id),
      name: String(r.name),
      group: String(r.pace),
      condition: r.condition ?? null,
      conditionSource: r.conditionSource ?? null,
      presets: (r.mainDeckPresets ?? []).map((p: any) => ({
        id: String(p.id),
        label: String(p.label),
        purpose: 'main' as const,
        cards: p.cards.map(String),
        rental: null,
        targets: [],
        note: p.note ?? null,
        source: p.source ?? null,
      })),
    })),
    inherited,
    factorSupports: (raw.factorSupports ?? []).map(String),
    notes: [],
  };
}

/**
 * legacy leader-guide-*.json(특정 글의 인자작 편성 선택안) → GuideFile.
 * 성능표·획득 경로·이전 판 비교는 데이터에서 다시 계산할 수 있어 옮기지 않는다(결정 기록).
 */
export function convertLegacyRevision(raw: any): GuideInput {
  const s = raw.scope ?? {};
  const pace = legacyPace(null, s.style);
  const runnerIds: string[] = (s.runnerIds ?? []).map(String);
  if (runnerIds.length)
    throw new Error('개정 공략: 주자 한정 변환은 아직 없음(주자 이름이 원본에 없음)');
  return {
    schemaVersion: 3,
    key: `${s.event}/revision-${String(raw.id).replace(/^\D+-/, '')}`,
    eventId: String(s.event),
    kind: 'revision',
    title: String(raw.title),
    publishedAt: raw.publishedAt ?? null,
    checkedAt: raw.checkedAt ?? null,
    links: [{ label: '공략 원문', url: String(raw.source) }],
    scenario: null,
    groups: [
      {
        id: PACE_GROUP_ID[pace],
        pace,
        note: s.runnerNote ?? null,
        source: raw.source ?? null,
        required: (raw.required ?? []).map(ref),
        recommended: (raw.recommended ?? []).map(ref),
        conditional: [],
        parentSkills: [],
        presets: (raw.presets ?? []).map((p: any) => ({
          id: String(p.id),
          label: String(p.label),
          purpose: 'factor' as const,
          cards: p.cards.map(String),
          rental: p.rental == null ? null : String(p.rental),
          targets: (p.targets ?? []).map(ref),
          note: p.note ?? null,
          source: null,
        })),
      },
    ],
    runners: [],
    inherited: [],
    factorSupports: [],
    notes: (raw.notes ?? []).map(String),
  };
}

/** sources/guides/{eventId}/{slug}.json 목록(정렬). 키는 경로에서 정해진다 */
export function readAuthoredGuides(dir: string): { key: string; file: string; value: unknown }[] {
  if (!fs.existsSync(dir)) return [];
  const out: { key: string; file: string; value: unknown }[] = [];
  for (const ev of fs.readdirSync(dir).sort(cmpStr)) {
    const evDir = path.join(dir, ev);
    if (!fs.statSync(evDir).isDirectory()) continue;
    for (const f of fs.readdirSync(evDir).sort(cmpStr)) {
      if (!f.endsWith('.json')) continue;
      const file = path.join(evDir, f);
      out.push({
        key: `${ev}/${f.slice(0, -'.json'.length)}`,
        file,
        value: JSON.parse(fs.readFileSync(file, 'utf8')),
      });
    }
  }
  return out;
}

export interface GuideRefs {
  competitions: ReadonlySet<string>;
  cards: ReadonlySet<string>;
  supports: ReadonlySet<string>;
  skills: ReadonlySet<string>;
}

/**
 * 공략이 가리키는 대회·카드·서포트·스킬이 데이터에 있는지 검사한다.
 * 이름은 원문 표기를 그대로 두므로 id만 검사한다. 오류가 하나라도 있으면 빌드를 멈춘다.
 */
export function checkGuide(g: GuideFile, refs: GuideRefs): string[] {
  const errors: string[] = [];
  const at = `공략 ${g.key}`;
  if (!refs.competitions.has(g.eventId)) errors.push(`${at}: 없는 대회 ${g.eventId}`);
  if (!g.key.startsWith(`${g.eventId}/`)) errors.push(`${at}: 키가 eventId로 시작하지 않음`);
  const skill = (s: SkillRef, where: string) => {
    if (s.id != null && !refs.skills.has(s.id))
      errors.push(`${at} ${where}: 없는 스킬 ${s.id}(${s.name})`);
  };
  const support = (id: string, where: string) => {
    if (!refs.supports.has(id)) errors.push(`${at} ${where}: 없는 서포트 ${id}`);
  };
  const presets = (list: GuideFile['groups'][number]['presets'], where: string) => {
    for (const p of list) {
      p.cards.forEach((c) => support(c, `${where} 편성 ${p.id}`));
      if (new Set(p.cards).size !== p.cards.length)
        errors.push(`${at} ${where} 편성 ${p.id}: 같은 카드가 두 번`);
      p.targets.forEach((s) => skill(s, `${where} 편성 ${p.id}`));
    }
  };
  for (const gr of g.groups) {
    const where = `그룹 ${gr.id}`;
    [
      ...gr.required,
      ...gr.recommended,
      ...gr.conditional,
      ...gr.parentSkills,
      ...gr.priority,
    ].forEach((s) => skill(s, where));
    presets(gr.presets, where);
  }
  const seen = new Set<string>();
  for (const r of g.runners) {
    const where = `주자 ${r.cardId}`;
    if (!refs.cards.has(r.cardId)) errors.push(`${at}: 없는 육성 카드 ${r.cardId}(${r.name})`);
    if (seen.has(r.cardId)) errors.push(`${at}: 주자 ${r.cardId}가 두 번`);
    seen.add(r.cardId);
    presets(r.presets, where);
    r.priority.forEach((s) => skill(s, where));
  }
  g.factorSupports.forEach((id) => support(id, '인자작 서포트'));
  for (const x of g.inherited) {
    if (x.id != null && !refs.skills.has(x.id))
      errors.push(`${at} 계승기: 없는 스킬 ${x.id}(${x.name})`);
    x.cards.forEach((c) => {
      if (!refs.cards.has(c)) errors.push(`${at} 계승기 ${x.name}: 없는 육성 카드 ${c}`);
    });
  }
  return errors;
}

/** 매니페스트 항목 */
export function guideEntry(g: GuideFile, file: string): GuideEntry {
  const sources = [...new Set(g.links.map((l) => l.url))];
  return {
    key: g.key,
    eventId: g.eventId,
    kind: g.kind,
    title: g.title,
    file,
    checkedAt: g.checkedAt,
    sources,
  };
}
