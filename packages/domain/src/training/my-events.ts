/**
 * 처음 보는 이벤트 기록(TRN-10, 2026-12-15 사용자 결정). 공개 데이터에 없는 이벤트(시나리오 메인 이벤트,
 * 덜 모인 친구·그룹 카드 이벤트)를 사용자가 게임에서 본 대로 기기에 남겨 다음 육성부터 대조에 쓴다.
 * 순수 함수: 저장·불러오기는 기능(features/training)이 한다. 화면 원본은 없고 글자만 다룬다.
 */
import { EVENT_MATCH_MIN } from './catalog.ts';
import { hangulKey, similarity, textKey } from './text.ts';

export interface MyEventChoice {
  /** 선택지 문구 */
  label: string;
  /** 그 선택지를 골랐을 때 이어 읽은 결과 문구(모르면 null) */
  result: string | null;
}

/** 이벤트 출처. 모르면 unknown */
export interface MyEventOwner {
  kind: 'support' | 'chara' | 'scenario' | 'unknown';
  /** 카드 id(서포트·육성마). 시나리오·모름은 null */
  id: string | null;
}

export interface MyEvent {
  id: string;
  title: string;
  choices: MyEventChoice[];
  /** 시나리오 id(TRN-01 시나리오 목록). 모르면 null */
  scenarioId: string | null;
  owner: MyEventOwner;
  /** 저장할 때의 육성마 카드 id */
  trainee: string | null;
  /** 고른 선택지 번호(0부터, 모르면 null) */
  picked: number | null;
  memo: string;
  savedAt: string;
  updatedAt: string;
}

/** 같은 시나리오·육성마 우선 가중(순위만, 최소 비슷함은 그대로) */
export const MY_EVENT_PREFER = 0.1;

/** 저장 형식 길이 상한(features/training 스토어 스키마와 같다) */
export const MY_EVENT_LIMITS = {
  title: 120,
  label: 120,
  result: 400,
  memo: 500,
  choices: 8,
} as const;

/**
 * 저장 전 정리: 앞뒤 공백·길이 상한 자르기, 빈 선택지(문구·결과 둘 다 없음) 빼기, 고른 선택지 번호를 뺀 뒤 자리로 다시 맞춘다
 * (고른 선택지가 빠졌으면 null). 스키마 거부로 저장이 조용히 실패하지 않게
 */
export function cleanMyEvent(e: MyEvent): MyEvent {
  const L = MY_EVENT_LIMITS;
  const cut = (t: string, n: number) => t.trim().slice(0, n);
  let picked: number | null = null;
  const choices: MyEventChoice[] = [];
  e.choices.forEach((c, i) => {
    const label = cut(c.label, L.label);
    const result = c.result?.trim() ? cut(c.result, L.result) : null;
    if (!label && !result) return;
    if (choices.length >= L.choices) return;
    if (i === e.picked) picked = choices.length;
    choices.push({ label, result });
  });
  return { ...e, title: cut(e.title, L.title), choices, picked, memo: cut(e.memo, L.memo) };
}

/** 내 기록 대조 최소 비슷함(데이터 대조와 같다) */
export const MY_EVENT_MATCH_MIN = EVENT_MATCH_MIN;

/** 내 기록 id의 앞부분. 공개 데이터의 이벤트 id(s·c·g로 시작)와 겹치지 않는다 */
export const MY_EVENT_ID = 'myev';
export const isMyEventId = (id: string): boolean => id.startsWith(MY_EVENT_ID);

export interface MyEventIndex {
  readonly items: readonly MyEvent[];
  byId(id: string): MyEvent | undefined;
  /** 제목 원문 → 가장 비슷한 내 기록(최소 비슷함 아래면 null) */
  match(
    raw: string | null,
    prefer?: { scenarioId?: string | null; trainee?: string | null },
  ): { event: MyEvent; score: number } | null;
}

export function buildMyEventIndex(items: readonly MyEvent[]): MyEventIndex {
  const keyed = items.map((e) => ({ e, key: textKey(e.title), hk: hangulKey(e.title) }));
  const byId = new Map(items.map((e) => [e.id, e]));
  return {
    items,
    byId: (id) => byId.get(id),
    match(raw, prefer = {}) {
      if (!raw) return null;
      const key = textKey(raw);
      if (key.length < 2) return null;
      const hk = hangulKey(raw);
      // 같은 시나리오·육성마의 기록을 우선(리뷰 #126): 최소 비슷함을 넘은 것 중 순위만 올린다.
      // 시나리오가 둘 다 알려져 있고 다르면 조금 내린다(같은 제목이 다른 시나리오에도 있을 수 있다)
      const rank = (e: MyEvent, score: number) => {
        let r = score;
        if (prefer.scenarioId && e.scenarioId)
          r += e.scenarioId === prefer.scenarioId ? MY_EVENT_PREFER : -MY_EVENT_PREFER;
        if (prefer.trainee && e.trainee === prefer.trainee) r += MY_EVENT_PREFER / 2;
        return r;
      };
      let best: { event: MyEvent; score: number; r: number } | null = null;
      for (const x of keyed) {
        // 라틴·숫자를 잘못 읽은 제목도: 한글만 비교한 값(조금 낮춤)과 큰 쪽
        const score = Math.max(
          similarity(key, x.key),
          hk.length >= 4 && x.hk.length >= 4 ? similarity(hk, x.hk) * 0.95 : 0,
        );
        if (score < MY_EVENT_MATCH_MIN) continue;
        const r = rank(x.e, score);
        if (!best || r > best.r) best = { event: x.e, score, r };
      }
      return best ? { event: best.event, score: best.score } : null;
    },
  };
}

/** 저장 대화상자의 시작값: 지금 이벤트(데이터에서 못 찾은 것)의 제목·선택지·이어 읽은 결과 문구 */
export interface MyEventDraft {
  title: string;
  choices: MyEventChoice[];
  scenarioId: string | null;
  owner: MyEventOwner;
  trainee: string | null;
  picked: number | null;
  /** 이 이벤트 동안 읽은 결과 문구(고른 선택지의 결과 칸에 넣는다) */
  results: string[];
}

/**
 * 지금 이벤트로 저장 초안을 만든다. 데이터나 내 기록으로 이미 맞춘 이벤트, 제목이 없는 이벤트는 null.
 * 고른 선택지는 화면에서 알 수 없어 null(사용자가 고른다). 결과 문구는 받아 둔 순서대로 합쳐 둔다
 */
/** 초안에 필요한 상태(TrainingState의 일부. session.ts를 import하지 않으려고 모양만 받는다) */
export interface DraftSource {
  current: {
    eventId: string | null;
    myEventId?: string | null;
    title: string | null;
    choices: readonly string[];
    results?: readonly string[];
  } | null;
  deck: { trainee: string | null };
}

export function draftMyEvent(
  s: DraftSource,
  opts: { scenarioId: string | null },
): MyEventDraft | null {
  const cur = s.current;
  if (!cur || cur.eventId || cur.myEventId || !cur.title?.trim()) return null;
  return {
    title: cur.title.trim(),
    choices: cur.choices.map((label) => ({ label, result: null })),
    scenarioId: opts.scenarioId,
    owner: { kind: 'unknown', id: null },
    trainee: s.deck.trainee,
    picked: null,
    results: [...(cur.results ?? [])],
  };
}

/**
 * 초안 → 기록. 고른 선택지가 있으면 결과 문구를 그 선택지에 붙인다(이미 적은 결과는 두고).
 * 선택지가 없는 이벤트(결과만 있는 이벤트)는 결과를 메모에 남긴다
 */
export function myEventFromDraft(
  d: MyEventDraft,
  meta: { id: string; now: string; memo?: string },
): MyEvent {
  const text = d.results.join(' / ') || null;
  const choices = d.choices.map((c, i) =>
    i === d.picked && text && !c.result ? { ...c, result: text } : { ...c },
  );
  const memo = meta.memo ?? (choices.length === 0 && text ? text : '');
  return {
    id: meta.id,
    title: d.title,
    choices,
    scenarioId: d.scenarioId,
    owner: { ...d.owner },
    trainee: d.trainee,
    picked: d.picked,
    memo,
    savedAt: meta.now,
    updatedAt: meta.now,
  };
}

/**
 * 공개 데이터에 같은 이벤트가 들어왔는지(이후 데이터가 우선, 내 기록은 지우지 않고 '데이터에 있음'만 표시).
 * inData는 기능이 데이터 대조(덱 대조표·제목 색인)로 만든 판정 함수
 */
export function myEventsInData(
  items: readonly MyEvent[],
  inData: (title: string) => boolean,
): Set<string> {
  return new Set(items.filter((e) => inData(e.title)).map((e) => e.id));
}

/** 목록 검색: 제목·선택지·결과·메모 글자에 들어 있으면(공백·문장 부호 무시) */
export function searchMyEvents(items: readonly MyEvent[], q: string): MyEvent[] {
  const k = textKey(q);
  if (!k) return [...items];
  return items.filter((e) =>
    [e.title, e.memo, ...e.choices.flatMap((c) => [c.label, c.result ?? ''])].some((t) =>
      textKey(t).includes(k),
    ),
  );
}
