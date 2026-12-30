/**
 * 서포트 카드와의 외출이 다음 턴의 특기율을 올리는지(T28 G6). 지금은 터커 브라인의 외출뿐이다: 이벤트 자료에 보상으로 풀지 못한 원문
 * '다음 턴 편성 서포트 카드의 특기율 상승+n'으로 있다(인벤 이벤트 선택지 검색기). 훈련보다 나은지는 근거가 없어 순서에 쓰지 않고 까닭으로만 보인다
 */
import { eventStatus, joinedAt, type EventStatus } from '../training/index.ts';
import type { AdviceInput } from './types.ts';

const SPECIALTY = /다음 턴.*특기율 상승\+(\d+)/;

/**
 * 아직 남은 외출이 올리는 특기율. 몇 번째 외출인지는 화면에서 읽지 못하므로, 남은 외출이 모두 같은 값일 때만 수를 준다. 갈리면 true,
 * 그런 카드가 덱에 없거나 모두 지나갔으면 null. 이어받은 육성에서는 확실히 남은 외출만 본다(T29)
 */
export function outingSpecialty({ state, events }: AdviceInput): number | true | null {
  if (!events) return null;
  const status = eventStatus(state, events);
  const joined = joinedAt(state) != null;
  const open = (s: EventStatus) => (joined ? s === 'left' : s !== 'gone');
  const ups = events.owners
    .filter(({ owner }) => owner.kind === 'support' && state.deck.supports.includes(owner.id))
    .flatMap(({ events: list }) => list)
    // 단계가 없는 것은 외출이 아니라 저절로 일어나는 이벤트다
    .filter((e) => e.event.step != null && open(status(e)))
    .flatMap((e) => e.event.choices.flatMap((c) => c.outcomes.flatMap((o) => o.raw)))
    .flatMap((text) => SPECIALTY.exec(text)?.[1] ?? []);
  const [first, ...rest] = new Set(ups);
  return first == null ? null : rest.length ? true : Number(first);
}
