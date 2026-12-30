/**
 * 덱의 근거(`deck-evidence.ts`)를 육성 기록으로 잰다: 중간에 이어받았을 때 맞는 덱이 몇 턴 만에 정해지고, 같은 유형의 카드를 바꾼 덱이
 * 얼마나 잘못 정해지는지. 이벤트는 기록 그대로이고, 얼굴의 유형은 기록에 없어 게임의 확률로 지어낸다. 쓰는 법은 README.md
 */
import { readdir, readFile } from 'node:fs/promises';
import {
  buildOwnerLookup,
  guessDeck,
  SURE_CARDS,
  STAT_KEYS,
  type DeckEvidence,
  type SeenOwner,
  type SupportType,
} from '@uma/domain/training';
import type { TrainingEventsFile, TrainingEventTitle } from '@uma/schema/data';
import { readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import { readVideo } from './read-video.ts';

const DATA = new URL('../../../packages/data/generated/', import.meta.url);
const json = async <T>(name: string) =>
  JSON.parse(await readFile(new URL(name, DATA), 'utf8')) as T;
const cards = (
  await json<{ items: { id: string; type: SupportType; rarity: number }[] }>('supports.json')
).items;
const cardOf = new Map(cards.map((c) => [c.id, c]));
const typeOf = (id: string) => cardOf.get(id)?.type ?? null;
const steps = new Map<string, number | null>();
for (const file of await readdir(new URL('events/support/', DATA)))
  for (const e of (await json<TrainingEventsFile>(`events/support/${file}`)).items)
    steps.set(e.id, e.step);
const titles = (await json<{ items: TrainingEventTitle[] }>('events/titles.json')).items;
const others = [
  ...(await json<{ items: { nameKo: string }[] }>('events/common.json')).items,
  ...(await json<{ items: { nameKo: string }[] }>('events/scenario.json')).items,
].map((e) => e.nameKo);
const ownerOf = buildOwnerLookup(titles, others, (id) => steps.get(id) ?? null);

const TYPES: Record<string, SupportType> = {
  스피드: 'speed',
  스태미나: 'stamina',
  파워: 'power',
  근성: 'guts',
  지능: 'wit',
  친구: 'friend',
  그룹: 'group',
};
const RARITY: Record<string, number> = { SSR: 3, SR: 2, R: 1 };

/** 늘 같은 값을 내는 난수 */
let seed = 1;
const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
/** 훈련 다섯의 무게 100(자기 훈련은 특기율만큼 더), 아무 데도 없음 50(친구·그룹은 100) */
const SPECIALTY = 80;
function place(type: SupportType): number | null {
  const own = (STAT_KEYS as readonly string[]).indexOf(type);
  const weights = [
    ...STAT_KEYS.map((_, k) => 100 + (k === own ? SPECIALTY : 0)),
    own < 0 ? 100 : 50,
  ];
  let at = random() * weights.reduce((a, b) => a + b, 0);
  const k = weights.findIndex((w) => (at -= w) < 0);
  return k < 0 || k === STAT_KEYS.length ? null : k;
}

interface Sample {
  deck: string[];
  /** 턴마다의 이벤트 주인과 눌러 본 훈련 */
  turns: { turn: number; events: SeenOwner[]; pressed: number[] }[];
}
const { videos } = await readFolder(new URL('../data/', import.meta.url).pathname);
const data = await loadGameData();
const samples: Sample[] = [];
let strangers = 0;
/** 덱 밖의 카드 가운데 이벤트를 둘 이상 본 것 */
let twice = 0;
/** 2단계부터의 이벤트: 덱의 카드, 덱 밖의 카드 */
const chained = [0, 0];
let wrongTrainee = 0;
for (const [id, text] of videos) {
  const { run } = readVideo(id, text, data.names);
  const slots = [1, 2, 3, 4, 5, 6].map((n) => {
    const line = new RegExp(`서포트 카드 ${n},(.*)`).exec(text)?.[1] ?? '';
    const type = Object.keys(TYPES).find((k) => line.includes(k));
    const rarity = /SSR|SR|R(?=\s)/.exec(line)?.[0];
    return type && rarity ? { type: TYPES[type]!, rarity: RARITY[rarity]! } : null;
  });
  if (!run || slots.some((s) => !s)) continue;
  const names = new Map<number, Set<string>>();
  for (const line of text.split('\n')) {
    // 이벤트의 제목은 `[제목]`이다. 턴은 줄의 이름으로 안다
    const turn = run.turns.find((t) => line.includes(`,${t.label},`))?.turn;
    if (turn == null) continue;
    const found = [...line.matchAll(/(?:"|,|\|\| )\[([^\]]+)\]/g)].map((x) => x[1]!);
    names.set(turn, new Set([...(names.get(turn) ?? []), ...found]));
  }
  const turns = run.turns.flatMap((t) =>
    t.turn == null
      ? []
      : [
          {
            turn: t.turn,
            events: [...(names.get(t.turn) ?? [])].flatMap((name) => ownerOf(name) ?? []),
            pressed: t.trainings.map((x) => (STAT_KEYS as readonly string[]).indexOf(x.stat)),
          },
        ],
  );
  // 자료에는 유형과 희귀도만 있다: 이벤트를 많이 본 카드부터 자리에 맞춘다
  const seen = new Map<string, Set<string>>();
  for (const e of turns.flatMap((t) => t.events))
    if (e.kind === 'support') seen.set(e.id, (seen.get(e.id) ?? new Set()).add(e.eventId));
    else if (run.trainee && e.id !== run.trainee) wrongTrainee++;
  const open = slots.map((s) => s!);
  const deck: string[] = [];
  for (const [card] of [...seen].sort((a, b) => b[1].size - a[1].size)) {
    const { type, rarity } = cardOf.get(card)!;
    const k = open.findIndex((s) => s.type === type && s.rarity === rarity);
    const late = [...seen.get(card)!].filter((e) => (steps.get(e) ?? 1) >= 2).length;
    chained[k < 0 ? 1 : 0]! += late;
    if (k < 0) {
      strangers++;
      if (seen.get(card)!.size > 1) twice++;
    } else {
      open.splice(k, 1);
      deck.push(card);
    }
  }
  // 이벤트가 안 나온 자리는 이벤트가 한 번도 안 나온 카드로 채운다
  for (const s of open)
    deck.push(
      cards.find(
        (c) =>
          c.type === s.type && c.rarity === s.rarity && !seen.has(c.id) && !deck.includes(c.id),
      )!.id,
    );
  samples.push({ deck, turns });
}

const say = (line: string) => process.stdout.write(`${line}\n`);
/** 이벤트로 확인할 서포트의 수. 인자로 바꿔 견준다 */
const SURE = Number(process.argv[2] ?? SURE_CARDS);

/** 덱의 k번째 카드들을 같은 유형의 다른 카드로 바꾼 덱 */
const swap = (deck: readonly string[], at: readonly number[], used: ReadonlySet<string>) =>
  deck.map((id, k) =>
    at.includes(k)
      ? cards.find((c) => c.type === typeOf(id) && !deck.includes(c.id) && !used.has(c.id))!.id
      : id,
  );
const pairs = [0, 1, 2, 3, 4, 5].flatMap((a) =>
  [0, 1, 2, 3, 4, 5].filter((b) => b > a).map((b) => [a, b]),
);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? '-';
const percent = (n: number, all: number) => `${Math.round((n / all) * 100)}%`;

function follow(sample: Sample, candidate: string[], evidence: readonly DeckEvidence[]) {
  const at = evidence.map((e) => guessDeck([{ id: 'x', supports: candidate }], e, typeOf, SURE));
  const sure = at.findIndex((g) => g.kind === 'sure');
  const out = sure < 0 ? -1 : at.findIndex((g, k) => k > sure && g.kind === 'none');
  return { sure, out, everOut: at.some((g) => g.kind === 'none') };
}

say(`확인할 서포트 ${SURE}장, 육성 ${samples.length}편`);
say(
  `덱 밖의 카드 ${strangers}장(이벤트를 둘 이상 본 것 ${twice}장), 2단계부터의 이벤트 덱 ${chained[0]}·덱 밖 ${chained[1]}, 육성마가 틀린 이벤트 ${wrongTrainee}개`,
);
for (const start of [1, 25, 40, 55]) {
  const right: number[] = [];
  const typed: number[] = [];
  let lost = 0;
  const leak = { 1: { n: 0, sure: 0, back: 0 }, 2: { n: 0, sure: 0, back: 0 } };
  for (const sample of samples) {
    const turns = sample.turns.filter((t) => t.turn >= start && t.turn <= 72);
    const evidence: DeckEvidence[] = [];
    let last: DeckEvidence = { menus: [], events: [], scenario: null };
    for (const t of turns) {
      const spots = sample.deck.map((id) => ({ type: typeOf(id)!, at: place(typeOf(id)!) }));
      const faces = Object.fromEntries(
        t.pressed.map((k) => [STAT_KEYS[k]!, spots.filter((s) => s.at === k).map((s) => s.type)]),
      );
      last = {
        menus: t.pressed.length
          ? [...last.menus, { turn: t.turn, visit: `m${t.turn}`, faces }]
          : last.menus,
        events: [...last.events, ...t.events],
        scenario: null,
      };
      evidence.push(last);
    }
    const used = new Set(turns.flatMap((t) => t.events.map((e) => e.id)));
    const ok = follow(sample, sample.deck, evidence);
    if (ok.sure >= 0) right.push(ok.sure + 1);
    if (ok.everOut) lost++;
    const known = evidence.findIndex(
      (e) => guessDeck([{ id: 'x', supports: sample.deck }], e, typeOf).fits[0]?.typesKnown,
    );
    if (known >= 0) typed.push(known + 1);
    for (const at of [[0], [1], [2], [3], [4], [5], ...pairs]) {
      const r = follow(sample, swap(sample.deck, at, used), evidence);
      const to = leak[at.length as 1 | 2];
      to.n++;
      if (r.sure >= 0) to.sure++;
      if (r.out >= 0) to.back++;
    }
  }
  const n = samples.length;
  say(
    `${start}턴부터: 유형 구성 ${percent(typed.length, n)}(${median(typed)}턴) | 맞는 덱 sure ${percent(right.length, n)}(${median(right)}턴), 잘못 뺌 ${lost}편 | 한 장 바꾼 덱 sure ${percent(leak[1].sure, leak[1].n)}(그중 되돌림 ${leak[1].back}/${leak[1].sure}) | 두 장 ${percent(leak[2].sure, leak[2].n)}(${leak[2].back}/${leak[2].sure})`,
  );
}
