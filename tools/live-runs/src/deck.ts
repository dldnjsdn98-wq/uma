/**
 * 덱의 근거(`deck-evidence.ts`)를 육성 기록으로 잰다: 중간에 이어받았을 때 맞는 덱이 몇 턴 만에 정해지고, 같은 유형의 카드를 바꾼 덱이
 * 얼마나 잘못 정해지는지. 이벤트는 기록 그대로이고, 얼굴의 유형은 기록에 없어 게임의 확률로 지어낸다. 쓰는 법은 README.md
 */
import { readdir, readFile } from 'node:fs/promises';
import {
  buildOwnerLookup,
  guessDeck,
  learnFaces,
  SURE_CARDS,
  withFaces,
  withRunFaces,
  STAT_KEYS,
  type DeckEvidence,
  type FaceBook,
  type MenuFaces,
  type RunFace,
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
  await json<{ items: { id: string; type: SupportType; rarity: number; characterId: string }[] }>(
    'supports.json',
  )
).items;
const cardOf = new Map(cards.map((c) => [c.id, c]));
const typeOf = (id: string) => cardOf.get(id)?.type ?? null;
const personOf = (id: string) => cardOf.get(id)?.characterId ?? null;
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
  for (const s of open) {
    const people = new Set(deck.map(personOf));
    const free = (c: (typeof cards)[number]) => !seen.has(c.id) && !people.has(c.characterId);
    deck.push(cards.find((c) => c.type === s.type && c.rarity === s.rarity && free(c))!.id);
  }
  samples.push({ deck, turns });
}

const say = (line: string) => process.stdout.write(`${line}\n`);
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string) => args.find((a) => a.startsWith(`--${name}`))?.split('=')[1] ?? null;
/** 이벤트로 확인할 서포트의 수 */
const SURE = Number(args.find((a) => /^\d$/.test(a)) ?? SURE_CARDS);
/** 앞에서 익힌 얼굴: saved = 후보의 덱으로 한 번 키움, both = 지금의 덱으로도 한 번 키움(바꾼 카드의 얼굴도 앎) */
const HISTORY = option('faces');
/** 얼굴까지 넣어 확인할 서포트의 수 */
const FACES = Number(option('need') ?? 6);
const STARTS = (option('from') ?? '1,25,40,55').split(',').map(Number);

/** 덱의 k번째 카드들을 같은 유형인 다른 인물의 카드로 바꾼 덱 */
const swap = (deck: readonly string[], at: readonly number[], used: ReadonlySet<string>) => {
  const people = new Set(deck.map(personOf));
  return deck.map((id, k) => {
    if (!at.includes(k)) return id;
    const other = cards.find(
      (c) => c.type === typeOf(id) && !people.has(c.characterId) && !used.has(c.id),
    )!;
    people.add(other.characterId);
    return other.id;
  });
};
const pairsOf = [0, 1, 2, 3, 4, 5].flatMap((a) =>
  [0, 1, 2, 3, 4, 5].filter((b) => b > a).map((b) => [a, b]),
);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? '-';
const percent = (n: number, all: number) => `${Math.round((n / all) * 100)}%`;

/**
 * 인물마다 하나인 서명. 열에 하나는 못 읽는다. `--bad`면 열에 하나는 자리가 어긋나 같은 인물도 다르게 나온다: random = 그때마다 다르게,
 * fixed = 늘 같은 다른 서명으로(어긋난 것끼리는 같아 따로 모인다)
 */
const BAD = option('bad');
let odd = 0;
const faceOf = (id: string): string | null => {
  if (random() < 0.1) return null;
  const off = BAD !== null && random() < 0.1;
  return `${personOf(id)}${off ? `/${BAD === 'fixed' ? 'x' : odd++}` : ''}`;
};
const same = (a: string, b: string) => a === b;
/** 그 덱으로 이 육성처럼 훈련을 눌러 봤을 때 턴마다 모은 것 */
function look(deck: readonly string[], turns: Sample['turns']) {
  let menus: readonly MenuFaces[] = [];
  let faces: readonly RunFace[] = [];
  return turns.map((t) => {
    const spots = deck.map((id) => ({ id, at: place(typeOf(id)!) }));
    for (const k of t.pressed) {
      const partners = spots
        .filter((s) => s.at === k)
        .map(({ id }) => {
          const face = faceOf(id);
          return { type: typeOf(id)!, ...(face && { face }) };
        });
      const read = { key: `m${t.turn}:${k}`, selected: STAT_KEYS[k]!, partners };
      menus = withFaces(menus, t.turn, read);
      faces = withRunFaces(faces, t.turn, read, same);
    }
    return { menus, faces };
  });
}
/** 앞의 육성에서 익힌 얼굴. 그 덱들을 시작 화면에서 읽었고 저마다 한 번씩 키웠다. 앱처럼 턴마다 익힌다 */
const learned = (decks: readonly (readonly string[])[], turns: Sample['turns']): FaceBook =>
  decks.reduce<FaceBook>(
    (book, deck) =>
      look(deck, turns).reduce(
        (b, { faces }) => ({ ...b, known: learnFaces(b, faces, deck, typeOf) }),
        book,
      ),
    { known: [], same, personOf },
  );

function follow(
  candidate: readonly string[],
  evidence: readonly DeckEvidence[],
  book: FaceBook | undefined,
) {
  const at = (e: DeckEvidence) =>
    guessDeck([{ id: 'x', supports: candidate }], e, typeOf, book, { cards: SURE, faces: FACES })
      .kind;
  const kinds = evidence.map(at);
  const sure = kinds.indexOf('sure');
  return {
    sure,
    out: sure < 0 ? -1 : kinds.findIndex((k, n) => n > sure && k === 'none'),
    gone: kinds.indexOf('none'),
  };
}

say(
  `이벤트로 확인할 서포트 ${SURE}장, 육성 ${samples.length}편, ${HISTORY ? `얼굴까지 넣으면 ${FACES}장. ${HISTORY === 'both' ? '후보의 덱과 지금의 덱으로 한 번씩 키움' : '후보의 덱으로 한 번 키움'}` : '익힌 얼굴 없음'}${BAD ? `, 어긋난 서명 ${BAD}` : ''}`,
);
say(
  `덱 밖의 카드 ${strangers}장(이벤트를 둘 이상 본 것 ${twice}장), 2단계부터의 이벤트 덱 ${chained[0]}·덱 밖 ${chained[1]}, 육성마가 틀린 이벤트 ${wrongTrainee}개`,
);
for (const start of STARTS) {
  const right: number[] = [];
  const typed: number[] = [];
  const gone: number[] = [];
  let lost = 0;
  const leak = { 1: { n: 0, sure: 0, back: 0 }, 2: { n: 0, sure: 0, back: 0 } };
  for (const sample of samples) {
    const turns = sample.turns.filter((t) => t.turn >= start && t.turn <= 72);
    const seen = look(sample.deck, turns);
    const evidence = turns.map((_, k): DeckEvidence => ({
      ...seen[k]!,
      events: turns.slice(0, k + 1).flatMap((x) => x.events),
      scenario: null,
    }));
    const used = new Set(turns.flatMap((t) => t.events.map((e) => e.id)));
    const ok = follow(
      sample.deck,
      evidence,
      HISTORY ? learned([sample.deck], sample.turns) : undefined,
    );
    if (ok.sure >= 0) right.push(ok.sure + 1);
    if (ok.gone >= 0) lost++;
    const known = evidence.findIndex(
      (e) => guessDeck([{ id: 'x', supports: sample.deck }], e, typeOf).fits[0]?.typesKnown,
    );
    if (known >= 0) typed.push(known + 1);
    for (const at of [[0], [1], [2], [3], [4], [5], ...pairsOf]) {
      const candidate = swap(sample.deck, at, used);
      const decks = HISTORY === 'both' ? [candidate, sample.deck] : [candidate];
      const r = follow(candidate, evidence, HISTORY ? learned(decks, sample.turns) : undefined);
      const to = leak[at.length as 1 | 2];
      to.n++;
      if (at.length === 1 && r.gone >= 0) gone.push(r.gone + 1);
      if (r.sure >= 0) to.sure++;
      if (r.out >= 0) to.back++;
    }
  }
  const n = samples.length;
  say(
    `${start}턴부터: 유형 구성 ${percent(typed.length, n)}(${median(typed)}턴) | 맞는 덱 sure ${percent(right.length, n)}(${median(right)}턴), 잘못 뺌 ${lost}편 | 한 장 바꾼 덱 sure ${percent(leak[1].sure, leak[1].n)}(그중 되돌림 ${leak[1].back}/${leak[1].sure}), 뺌 ${percent(gone.length, leak[1].n)}(${median(gone)}턴) | 두 장 ${percent(leak[2].sure, leak[2].n)}(${leak[2].back}/${leak[2].sure})`,
  );
}
