/**
 * 칸 수 안에서 스킬 가치의 합이 가장 큰 카드 묶음을 찾는 완전 탐색(분기 한정).
 *
 * 스킬마다 처음 얻을 때의 가치(`first`)와 두 번째 카드도 줄 때 더하는 가치(`second`)가 있다.
 * second가 first보다 크지 않으면 카드를 더할수록 새로 얻는 가치가 줄기만 하므로, 남은 칸을 지금 새로 얻는
 * 가치가 큰 순으로 채운 합이 상한이다. 상한이 지금까지의 최고를 넘지 못하면 그 가지를 버린다.
 * 버린 가지에는 더 나은 답이 없으므로 끝까지 돌면 답은 가장 좋은 것이다.
 */

/** 카드 한 장을 한 가지 방법(이벤트 선택지 묶음)으로 쓰는 것 */
export interface Play<T> {
  item: T;
  /** 한 덱에 하나만 쓸 수 있는 묶음(같은 캐릭터) */
  group: string;
  /** 대여로만 쓸 수 있음 */
  borrowed: boolean;
  /** 주는 스킬 번호(`first`·`second`의 자리) */
  skills: readonly number[];
}

export interface CoverProblem<T> {
  plays: readonly Play<T>[];
  /** 꼭 넣을 카드. 카드마다 쓸 수 있는 방법들이고, 칸과 대여 수는 이미 뺀 것으로 본다 */
  fixed?: readonly (readonly Play<T>[])[];
  /** 더 넣을 수 있는 장수와 그중 대여할 수 있는 장수 */
  slots: number;
  rentals: number;
  first: readonly number[];
  second?: readonly number[];
  /** 살펴볼 마디 수. 넘으면 그때까지의 최고를 준다 */
  budget?: number;
}

export interface CoverAnswer<T> {
  /** 고른 카드(고정한 것이 앞) */
  plays: readonly Play<T>[];
  score: number;
  /** false면 `budget`에 걸려 가장 좋은 답인지 모른다 */
  proven: boolean;
}

/** 스킬 묶음이 완전히 포함되고 쓰기도 더 어려운 것을 뺀다 */
function undominated<T>(plays: readonly Play<T>[]): Play<T>[] {
  const sets = plays.map((p) => new Set(p.skills));
  const beats = (a: number, b: number) =>
    (!plays[a]!.borrowed || plays[b]!.borrowed) && plays[b]!.skills.every((s) => sets[a]!.has(s));
  return plays.filter(
    (_, i) => !plays.some((_, j) => i !== j && beats(j, i) && (!beats(i, j) || j < i)),
  );
}

/** 한 캐릭터의 카드들과, 지금 덱에 더할 때 새로 얻는 가치 */
interface Group<T> {
  plays: readonly Play<T>[];
  /** 보유 카드로 얻는 최대 */
  own: number;
  /** 대여까지 보았을 때의 최대 */
  any: number;
}

/** `from`부터의 묶음에서 `slots`장(대여 `rentals`장)으로 더 얻을 수 있는 가치의 상한 */
function upperBound<T>(groups: readonly Group<T>[], from: number, slots: number, rentals: number) {
  // 큰 것부터 slots개만 남긴다
  const own = new Array<number>(slots).fill(0);
  const any = new Array<number>(rentals).fill(0);
  const push = (top: number[], v: number) => {
    let i = top.length;
    if (!i || v <= top[i - 1]!) return;
    for (i--; i > 0 && top[i - 1]! < v; i--) top[i] = top[i - 1]!;
    top[i] = v;
  };
  for (let i = from; i < groups.length; i++) {
    push(own, groups[i]!.own);
    push(any, groups[i]!.any);
  }
  // 뒤쪽 칸부터 대여가 더 나으면 바꾼다
  let sum = 0;
  for (let i = 0; i < slots; i++) sum += own[i]!;
  let best = sum;
  for (let r = 0; r < Math.min(rentals, slots); r++) {
    sum += any[r]! - own[slots - 1 - r]!;
    best = Math.max(best, sum);
  }
  return best;
}

export function bestCover<T>(problem: CoverProblem<T>): CoverAnswer<T> {
  const { first, second, fixed = [], budget = Infinity } = problem;
  const count = new Array<number>(first.length).fill(0);
  const gainOf = (p: Play<T>) => {
    let n = 0;
    for (const s of p.skills) {
      const c = count[s]!;
      if (c === 0) n += first[s]!;
      else if (c === 1 && second) n += second[s]!;
    }
    return n;
  };
  const deck: Play<T>[] = [];
  const put = (p: Play<T>) => {
    deck.push(p);
    for (const s of p.skills) count[s]!++;
  };
  const drop = () => {
    for (const s of deck.pop()!.skills) count[s]!--;
  };

  let best: readonly Play<T>[] = [];
  let top = -1;
  let nodes = 0;

  const usable = (p: Play<T>, rentals: number) => rentals > 0 || !p.borrowed;

  /** 마지막 한 칸: 가장 많이 얻는 카드 하나 */
  const last = (groups: readonly Group<T>[], rentals: number, score: number) => {
    let pick: Play<T> | null = null;
    for (const { plays } of groups)
      for (const p of plays) {
        if (!usable(p, rentals)) continue;
        const n = score + gainOf(p);
        if (n <= top) continue;
        top = n;
        pick = p;
      }
    if (pick) best = [...deck, pick];
  };

  const search = (groups: readonly Group<T>[], slots: number, rentals: number, score: number) => {
    if (score > top) {
      top = score;
      best = [...deck];
    }
    if (!slots || ++nodes > budget) return;
    if (slots === 1) return last(groups, rentals, score);
    const open: Group<T>[] = [];
    for (const { plays } of groups) {
      let own = 0;
      let any = 0;
      for (const p of plays) {
        if (!usable(p, rentals)) continue;
        const gain = gainOf(p);
        if (gain > any) any = gain;
        if (!p.borrowed && gain > own) own = gain;
      }
      if (any > 0) open.push({ plays, own, any });
    }
    open.sort((a, b) => b.any - a.any);
    // 이 묶음을 넣고 나머지를 가장 좋게 채워도 최고를 못 넘으면 이 아래에서는 다시 보지 않는다
    const others = score + open.slice(0, slots - 1).reduce((n, g) => n + g.any, 0);
    const useful = open.filter((g) => others + g.any > top);
    for (let i = 0; i < useful.length; i++) {
      if (score + upperBound(useful, i, slots, rentals) <= top) return;
      const rest = useful.slice(i + 1);
      const tries = useful[i]!.plays.filter((p) => usable(p, rentals))
        .map((p) => ({ p, gain: gainOf(p) }))
        .filter((x) => x.gain > 0)
        .sort((a, b) => b.gain - a.gain);
      for (const { p, gain } of tries) {
        put(p);
        search(rest, slots - 1, rentals - Number(p.borrowed), score + gain);
        drop();
        if (nodes > budget) return;
      }
    }
  };

  const byGroup = new Map<string, Play<T>[]>();
  for (const p of problem.plays) {
    const list = byGroup.get(p.group);
    if (list) list.push(p);
    else byGroup.set(p.group, [p]);
  }
  const groups = [...byGroup.values()].map((plays) => ({
    plays: undominated(plays),
    own: 0,
    any: 0,
  }));
  const place = (at: number, score: number) => {
    if (at === fixed.length) return search(groups, problem.slots, problem.rentals, score);
    for (const p of undominated(fixed[at]!)) {
      const gain = gainOf(p);
      put(p);
      place(at + 1, score + gain);
      drop();
    }
  };
  place(0, 0);
  return { plays: best, score: top, proven: nodes <= budget };
}
