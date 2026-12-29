/** 게임 이름 → id. 앱과 같은 자료와 대조를 쓴다 */
import { createDataClient } from '@uma/data';
import type { CatalogView } from '@uma/data';
import {
  buildEventIndex,
  buildSkillDictionary,
  buildTitleLookup,
  distinctEvents,
  resolveScenario,
  similarity,
  textKey,
  type EventIndex,
  type SkillDictionary,
} from '@uma/domain/training';
import { EMPTY_GIMMICK_EDITS, mergeGimmicks, type MergedGimmick } from '@uma/domain/guides';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import type { Race, TrainingScenario } from '@uma/schema/data';
import { readFromDirectory } from '@uma/data/node';

/** 육성마나 서포트 카드 */
export type Owner = { kind: 'support' | 'chara'; id: string };
export interface Names {
  scenario(raw: string): { id: string; name: string } | null;
  card(raw: string): string | null;
  support(raw: string): string | null;
  owner(raw: string): Owner | null;
  /** `친구 SSR 3돌, 터커 브라인, 대여`: 이름이 적혀 있으면 그 카드. 종류와 등급까지 맞아야 한다 */
  slot(raw: string): { name: string | null; id: string | null };
  skill(raw: string): string | null;
}

export interface GameData {
  names: Names;
  catalog: CatalogView;
  skills: SkillDictionary;
  tiers: SkillIndex;
  races: readonly Race[];
  gimmicks: readonly MergedGimmick[];
  /** 덱(과 자료에 적힌 덱 밖 카드)의 이벤트. 거기에 없는 제목은 앱처럼 제목 색인으로 주인을 찾아 더한다 */
  events(
    supports: readonly (string | null)[],
    trainee: string | null,
    titles: readonly string[],
  ): Promise<EventIndex>;
}

const TYPES: Record<string, string> = {
  스피드: 'speed',
  스태미나: 'stamina',
  파워: 'power',
  근성: 'guts',
  지능: 'wit',
  친구: 'friend',
  그룹: 'group',
};
const plain = (s: string) => s.normalize('NFKC').replace(/[\s[\]・·]/g, '');
/** 돌파 표시(`(풀돌)`, `(3돌)`, `(명함)`)를 뗀다 */
const withoutBreaks = (s: string) => s.replace(/\s*\((?:풀돌|명함|\d돌)\)\s*$/, '');

/** 칭호까지 같다고 볼 비슷함 */
const SAME_TITLE = 0.85;

/** `[칭호] 이름` → id. 칭호가 없으면 그 이름이 하나뿐일 때만 */
function finder(
  items: readonly {
    id: string;
    display: { name: string; title: string | null };
    titleJa: string | null;
  }[],
  /** 칭호가 달라도 그 이름의 카드가 하나뿐이면 그것으로 본다. 육성마에만: 서포트는 자료에 없는 새 카드일 수 있다 */
  byName = false,
) {
  const add = (map: Map<string, string[]>, key: string, id: string) =>
    map.set(key, [...(map.get(key) ?? []), id]);
  const full = new Map<string, string[]>();
  const short = new Map<string, string[]>();
  for (const { id, display, titleJa } of items) {
    // 이름과 칭호의 순서는 자료마다 다르고, 일본 화면에서는 칭호가 일본어다
    for (const title of new Set([display.title, titleJa]))
      if (title)
        for (const text of [title + display.name, display.name + title]) add(full, plain(text), id);
    add(short, plain(display.name), id);
  }
  return (raw: string): string | null => {
    const key = plain(withoutBreaks(raw));
    const found = full.get(key) ?? short.get(key) ?? [];
    if (found.length) return found.length === 1 ? found[0]! : null;
    // 칭호의 한두 글자가 다르다: 칭호가 가까운 것이 하나일 때만 그것으로 본다
    const same = short.get(plain(raw.replace(/\[[^\]]*\]/, ''))) ?? [];
    if (byName && same.length === 1) return same[0]!;
    const near = same.filter((id) =>
      [...full].some(([text, ids]) => ids.includes(id) && similarity(text, key) >= SAME_TITLE),
    );
    return near.length === 1 ? near[0]! : null;
  };
}

export async function loadGameData(): Promise<GameData> {
  const client = createDataClient({ fetchJson: readFromDirectory() });
  const [catalog, index, details, scenarios, races, gimmicks, common, scenarioFile, titles] =
    await Promise.all([
      client.catalog(),
      client.load('skillIndex'),
      client.load('skillDetails'),
      client.load('scenarios'),
      client.load('races'),
      client.load('scenarioGimmicks'),
      client.trainingEvents('common'),
      client.trainingEvents('scenario'),
      client.load('eventTitles'),
    ]);
  const tiers = buildSkillIndex(index, details);
  const skills = buildSkillDictionary(index.items);
  // 일본 화면의 이름. 같은 이름이 둘이면(고유와 계승) 비용이 있는 쪽이 힌트로 받는 것이다
  const japanese = new Map<string, string>();
  for (const { id, nameJa } of details.items) {
    if (!nameJa) continue;
    const key = plain(nameJa);
    if (!japanese.has(key) || tiers.byId(id)?.cost != null) japanese.set(key, id);
  }
  const card = finder(catalog.cards, true);
  const support = finder(catalog.supports);
  const ownersOf = buildTitleLookup(titles.items);
  // 제목이 겹치지 않아 시나리오로 고르지 않는다
  const scenario = scenarioFile.items;
  const items: readonly TrainingScenario[] = scenarios.items;
  return {
    catalog,
    skills,
    tiers,
    races: races.items.filter((r) => r.schedule.length),
    gimmicks: mergeGimmicks(gimmicks.items, EMPTY_GIMMICK_EDITS),
    async events(supports, trainee, wanted) {
      const chara = trainee
        ? { id: trainee, file: await client.trainingEvents('chara', trainee) }
        : null;
      const filesOf = (ids: readonly (string | null)[]) =>
        Promise.all(
          ids.map(async (id) =>
            id ? { id, file: await client.trainingEvents('support', id) } : null,
          ),
        );
      const files = await filesOf(supports);
      const index = buildEventIndex({ supports: files, chara, common, scenario });
      const have = new Set(index.all.map((e) => e.key));
      const owners = [...new Set(wanted)]
        .filter((t) => !have.has(textKey(t)))
        .flatMap((t) => ownersOf(t));
      // 덱을 모르는 자료가 많아, 주인이 여럿인 제목은 앱처럼 그 이벤트만 더한다
      const more = owners.flatMap((o) => (o.kind === 'support' && !o.eventId ? [o.id] : []));
      const ids = [...new Set(more)].filter((id) => !supports.includes(id));
      if (!ids.length && !owners.some((o) => o.eventId)) return index;
      const shared = await Promise.all(
        owners.flatMap((o) =>
          o.eventId
            ? [
                client
                  .trainingEvents(o.kind, o.id)
                  .then((f) => f?.items.find((e) => e.id === o.eventId)),
              ]
            : [],
        ),
      );
      return buildEventIndex({
        supports: [...files, ...(await filesOf(ids))],
        chara,
        common,
        scenario,
        shared: distinctEvents(shared.filter((e) => !!e)),
      });
    },
    names: {
      scenario: (raw) => {
        const s = resolveScenario(raw, items);
        return s && { id: s.id, name: s.nameKo };
      },
      card,
      support,
      slot: (raw) => {
        const [head = '', ...rest] = raw.split(',').map((s) => s.trim());
        // `친구(터커 브라인), 돌파 모름`이라고도 적혀 있다
        const [, kind = '', inner] = /^([^\s(]+)(?:\(([^)]*)\))?/.exec(head) ?? [];
        const name =
          inner ??
          rest
            .find((s) => s && s !== '대여' && !s.startsWith('돌파'))
            ?.replace(/\(.*\)$/, '')
            .trim() ??
          null;
        if (!name) return { name: null, id: null };
        const rarity = { SSR: 3, SR: 2, R: 1 }[/\b(SSR|SR|R)\b/.exec(head)?.[1] ?? ''];
        const found = catalog.supports.filter(
          (s) =>
            plain(s.display.name) === plain(name) &&
            s.type === TYPES[kind] &&
            (rarity === undefined || s.rarity === rarity),
        );
        return { name, id: found.length === 1 ? found[0]!.id : null };
      },
      owner: (raw) => {
        // 이름만 적으면 육성마와 서포트 어느 쪽인지 모를 수 있다: 서포트가 먼저다(이벤트의 대부분)
        const s = support(raw);
        if (s) return { kind: 'support', id: s };
        const c = card(raw);
        return c ? { kind: 'chara', id: c } : null;
      },
      // 이름사전의 이름을 쓰기로 했으므로 비슷한 이름으로 짐작하지 않는다
      skill: (raw) => {
        const m = skills.match(raw);
        if (m && m.score === 1 && !m.ambiguous) return m.skill.id;
        return japanese.get(plain(raw)) ?? null;
      },
    },
  };
}
