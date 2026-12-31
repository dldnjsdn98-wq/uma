/**
 * 서포트의 선택지 없는 이벤트 보충(sources/training-events-extra.json).
 * 인벤에는 이 이벤트가 없어, 새 서포트를 더할 때 GameTora 카드 페이지에서 채운다.
 *
 *   pnpm --filter @uma/build-data collect -- choiceless-events --owners 30270,20090
 *
 * 확실한 것만 표에 더하고, 사람이 봐야 하는 것은 이유와 함께 출력만 한다. 여러 번 돌려도 같은 결과다.
 */
import path from 'node:path';
import type { TrainingEvent } from '@uma/schema/data';
import { todayKst } from '@uma/data/server-date';
import { GENERATED, SOURCES } from '../paths';
import { titleKey, type ExtraEvent } from '../steps/extra-events';
import { readJson, sid, writeFile } from '../util';
import { gametoraDataUrl, politeJson, politeText } from './http';
import { KR_EVENTS_DIR } from './inven/index';
import type { KrOwnerEvents } from './inven/types';
import type { CollectOptions } from './types';

interface GtReward {
  t: string;
  v?: unknown;
  d?: unknown;
  /** 랜덤으로 받음 */
  r?: boolean | null;
}
interface GtEvent {
  n: string;
  c: { o?: string; r: GtReward[] }[];
}
/** 묶음 이름(random·special·arrows·dates…) → 이벤트 */
export type GtEvents = Record<string, GtEvent[]>;

export interface GtNames {
  /** 서포트 주인(인물·그룹) 이름 */
  owner: string;
  skill: (id: string) => string | undefined;
  character: (id: string) => string | undefined;
}

const NUMERIC: Record<string, string> = {
  sp: '스피드',
  st: '스태미나',
  po: '파워',
  gu: '근성',
  in: '지능',
  '5s': '모든 파라미터',
  en: '체력',
  me: '체력 최대치',
  mo: '컨디션',
  pt: '스킬 Pt',
  ttl_gauge_all: '모든 지침 게이지',
};
/** 인벤 문구와 대조해 뜻을 확인한 상태만. 모르는 번호는 사람이 확인한다 */
const GAINED: Record<string, string> = {
  7: '수완가',
  8: '애교○',
  25: '긍정적 사고',
  100: '정열 존: 팀＜시리우스＞',
  101: '정열 존: 옥좌에 모인 자들',
  102: '정열 존: 시조이자 인도하는 자',
  103: '정열 존: 새겨 나가는 자들',
  104: '정열 존: 전설을 구현한 자',
};
const CURED: Record<string, string> = { 1: '밤샘 습관', 2: '땡땡이 기질' };

/** 받침이 있으면 '과', 없으면 '와'. 괄호 같은 기호는 건너뛴다 */
function withParticle(name: string): string {
  const last = name.replace(/[^\p{L}\p{N}]/gu, '').at(-1) ?? '';
  const code = last.charCodeAt(0) - 0xac00;
  return `${name}${code >= 0 && code < 11172 && code % 28 ? '과' : '와'}`;
}

/** GameTora 보상 하나 → 인벤 문구. 모르는 부호면 오류 */
export function rewardLine(r: GtReward, names: GtNames): string {
  const unknown = (): never => {
    throw new Error(`모르는 보상 ${JSON.stringify(r)}`);
  };
  const id = typeof r.d === 'number' ? String(r.d) : null;
  if (r.d !== undefined && r.d !== null && !id) unknown();
  const value = (): string => (typeof r.v === 'string' && /^[+-]\d+$/.test(r.v) ? r.v : unknown());
  const skill = (): string => `${names.skill(id ?? '') ?? unknown()}{${id}}`;
  const line = ((): string => {
    if (r.t in NUMERIC) return id ? unknown() : `${NUMERIC[r.t]}${value()}`;
    switch (r.t) {
      case 'rs':
        return `파라미터 ${id ?? unknown()}개${value()}`;
      case 'bo':
        return `${id ? (names.character(id) ?? unknown()) : names.owner}의 우정도${value()}`;
      case 'sk':
        return `${skill()} 힌트 LV${value()}`;
      case 'sg':
        return `${skill()} 획득`;
      case 'se':
        return `『${GAINED[id ?? ''] ?? unknown()}』 획득`;
      case 'he':
        return `『${CURED[id ?? ''] ?? unknown()}』 해소`;
      case 'ds':
        return `${withParticle(names.owner)} 외출 가능`;
      case 'di':
        return '또는';
      default:
        return unknown();
    }
  })();
  return r.r ? `랜덤으로 ${line}` : line;
}

const STEP_MARKS = [...'①②③④⑤⑥⑦⑧⑨⑩'];
/** 순서대로 일어나는 묶음. 둘 이상이면 인벤은 이름 앞에 ①②…를 붙인다 */
const CHAINS = new Set(['arrows', 'dates']);

export interface ChoicelessPlan {
  add: { nameKo: string; nameJa: string; rewards: string[] }[];
  /** 사람이 확인할 것(이유 포함) */
  hold: string[];
}

/** 인벤이 이름 앞에 붙이는 설명("(스페와 외출) …")은 GameTora에 없다 */
const haveKey = (name: string): string => titleKey(name.replace(/^\([^)]*외출\)\s*/, ''));

/** GameTora 이벤트 가운데 한국 자료(have)에 없는 선택지 없는 이벤트를 고른다(순수 함수) */
export function planChoiceless(
  ko: GtEvents,
  ja: GtEvents,
  have: readonly Pick<TrainingEvent, 'nameKo' | 'step' | 'choices'>[],
  names: GtNames,
): ChoicelessPlan {
  const plan: ChoicelessPlan = { add: [], hold: [] };
  const known = new Set(have.map((e) => haveKey(e.nameKo)));
  const all = Object.entries(ko).flatMap(([group, events]) =>
    events.map((event, i) => ({
      event,
      step: CHAINS.has(group) && events.length > 1 ? i + 1 : null,
      nameJa: ja[group]?.[i]?.n ?? '',
    })),
  );
  const titles = new Set(all.map((x) => titleKey(x.event.n)));
  // 한국 자료에만 있는 제목은 번역이 다른 같은 이벤트일 수 있다
  const unmatched = have.filter((e) => !titles.has(haveKey(e.nameKo)));
  for (const { event, step, nameJa } of all) {
    const [only, ...others] = event.c;
    if (!only || others.length || only.o || known.has(titleKey(event.n))) continue;
    const label = `"${event.n}"(${nameJa})`;
    const twin = unmatched.filter((e) => e.choices.length <= 1 && (e.step ?? step) === step);
    if (/[\u3041-\u30fa]/.test(event.n)) plan.hold.push(`${label}: 한국어 이름이 없음`);
    else if (twin.length)
      plan.hold.push(
        `${label}: 제목만 다른 같은 이벤트일 수 있음(${twin.map((e) => `"${e.nameKo}"`).join(', ')})`,
      );
    else {
      try {
        const rewards = only.r.map((r) => rewardLine(r, names));
        if (!rewards.length) throw new Error('보상이 적혀 있지 않음');
        const mark = step === null ? '' : `${STEP_MARKS[step - 1]!} `;
        plan.add.push({ nameKo: `${mark}${event.n}`, nameJa, rewards });
      } catch (e) {
        plan.hold.push(`${label}: ${(e as Error).message}`);
      }
    }
  }
  return plan;
}

/** 카드 페이지에 실린 이벤트(한국어·일본어) */
export function parseCardPage(html: string): { ko: GtEvents; ja: GtEvents } {
  const json = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  const data = json && JSON.parse(json).props?.pageProps?.eventData;
  if (!data?.ko || !data.ja)
    throw new Error('이벤트 자료를 못 찾음(페이지 구조가 바뀌었는지 확인)');
  return { ko: JSON.parse(data.ko), ja: JSON.parse(data.ja) };
}

const INTERVAL_MS = 1500;
const EXTRA_FILE = path.join(SOURCES, 'training-events-extra.json');

export async function collectChoicelessEvents({ owners }: CollectOptions): Promise<void> {
  const ids = owners?.split(',').filter(Boolean) ?? [];
  if (!ids.length) throw new Error('--owners <서포트 id,…>가 필요합니다');
  const items = (file: string): any[] => readJson(path.join(GENERATED, file)).items;
  const nameOf = (list: any[], key = 'id') =>
    new Map<string, string>(list.map((x) => [x[key], x.name]));
  const supportItems = items('supports.json');
  const supports = nameOf(supportItems);
  const skills = nameOf(items('skills/index.json'));
  // 우마무스메가 아닌 인물(안심자와 사사미 등)은 서포트에만 있다
  const characters = new Map([
    ...nameOf(supportItems, 'characterId'),
    ...nameOf(items('characters.json')),
  ]);
  const inven: KrOwnerEvents[] = readJson(path.join(KR_EVENTS_DIR, 'support.json')).items;
  const extra: { note: string; items: ExtraEvent[] } = readJson(EXTRA_FILE);
  const cards = (await politeJson(await gametoraDataUrl('support-cards'), INTERVAL_MS)) as any[];
  let added = 0;
  for (const id of ids) {
    const have = inven.find((o) => o.ownerId === id);
    const owner = supports.get(id);
    const slug = cards.find((c) => sid(c.support_id) === id)?.url_name;
    if (!have) throw new Error(`${id}: 인벤 수집 결과에 없음(training-events를 먼저 받으세요)`);
    if (!owner || !slug) throw new Error(`${id}: 카탈로그나 GameTora 목록에 없음`);
    const url = `https://gametora.com/ko/umamusume/supports/${slug}`;
    const page = await politeText(url, INTERVAL_MS);
    if (page.status !== 200) throw new Error(`${url}: HTTP ${page.status}`);
    const { ko, ja } = parseCardPage(page.text);
    // 표에 이미 있는 것은 인벤에 있는 것과 같이 본다
    const filled = extra.items
      .filter((x) => x.kind === 'support' && x.ownerId === id)
      .map((x) => ({ nameKo: x.nameKo, step: null, choices: [] }));
    const plan = planChoiceless(ko, ja, [...have.events, ...filled], {
      owner,
      skill: (x) => skills.get(x),
      character: (x) => characters.get(x),
    });
    for (const x of plan.add)
      extra.items.push({
        kind: 'support',
        ownerId: id,
        nameKo: x.nameKo,
        rewards: x.rewards,
        source: { name: 'GameTora 서포트 카드 이벤트', url, checkedAt: todayKst() },
        reason: `인벤에 없는 선택지 없는 이벤트. 일본어 이름 ${x.nameJa}`,
      });
    added += plan.add.length;
    console.log(
      `choiceless-events: ${id} ${owner} 더함 ${plan.add.length}, 확인 필요 ${plan.hold.length}`,
    );
    for (const h of plan.hold) console.log(`  확인 필요: ${h}`);
  }
  if (added) writeFile(EXTRA_FILE, `${JSON.stringify(extra, null, 2)}\n`);
}
