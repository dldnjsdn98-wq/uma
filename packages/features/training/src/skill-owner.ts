/**
 * 다른 육성마의 스킬 화면을 지금 기록에 적지 않는다(D375). 한 프레임에서 읽은 줄을 모아 두었다가, 화면 맨 위의 고유
 * 스킬로 누구의 화면인지 보고 넣거나 버린다. 알 수 없으면 전처럼 넣는다
 */
import { signal } from '@preact/signals';
import type { TrainingRecognitionEvent } from '@uma/schema/capture';
import { isOwnSkillScreen } from '@uma/domain/training';
import { catalog, skills } from './data.ts';

type Event<T> = Extract<TrainingRecognitionEvent, { type: T }>;
type SkillEvent = Event<'training-skill'>;

/** 지금 기록의 육성마와 다른 우마무스메의 스킬 화면을 보고 있다. 육성 화면을 읽거나 기록이나 연결이 바뀌면 풀린다 */
export const otherRunner = signal(false);

export function skillOwnerWatch<T>(o: {
  /** 지금 기록과 그 육성마, 지금 연결. 멈췄다 이은 사이에 다른 육성의 화면으로 바뀌었을 수 있어 연결마다 처음부터 본다 */
  now(): { session: string | null; trainee: string | null; link: string };
  write(x: T): void;
  /** 누구의 화면인지 알기 전에 넣은 것을 뺀다 */
  retract(xs: readonly T[]): void;
}) {
  let lines = new Map<string, SkillEvent>();
  let order: readonly string[] = [];
  let waiting: T[] = [];
  let written: T[] = [];
  /** 이 육성마의 화면으로 확인함. 정렬을 바꾸면 산 계승 고유가 맨 위로 올 수 있어, 한 번 확인하면 이 화면이 이어지는 동안 그대로 둔다 */
  let own = false;
  /** 이번에 들어온 뒤로 고른 것일 수 있는 줄을 봤다. 스크롤로 사라져도 고른 것은 남는다 */
  let doubt = false;
  let at: { session: string | null; link: string } | null = null;
  /**
   * 스킬 화면이 새로 나왔다. 확인 창과 구별되지 않는 화면만 거쳤어도 다른 육성마의 화면일 수 있어, 누구의 것인지 다시 본다.
   * 확인하지 못하고 적은 것(written)과 고른 것일 수 있는 줄을 본 것(doubt)은 둔다
   */
  const entered = () => {
    lines = new Map();
    order = [];
    own = false;
  };
  /** 스킬 화면을 떠났다: 고른 것은 풀린다 */
  const away = () => {
    entered();
    doubt = false;
  };
  const reset = () => {
    away();
    waiting = [];
    written = [];
    otherRunner.value = false;
  };
  const follow = () => {
    const { session, link } = o.now();
    if (at?.session !== session || at.link !== link) reset();
    at = { session, link };
  };
  const judge = () => {
    const { trainee } = o.now();
    if (own || !trainee || !skills.value || !catalog.value) return;
    const shown = order.map((key) => {
      const e = lines.get(key);
      return { name: e?.name ?? null, acquired: !!e?.acquired, priced: e?.cost != null };
    });
    const mine = isOwnSkillScreen(shown, trainee, catalog.value.cards, skills.value);
    // 남의 화면으로 알았으면 아래쪽의 산 계승 고유로 뒤집지 않는다
    if (mine && !otherRunner.value) {
      own = true;
      // 이 육성마의 것으로 확인했다: 다음에 남의 화면을 봐도 되돌리지 않는다
      written = [];
    }
    if (mine === false) otherRunner.value = true;
  };
  otherRunner.value = false;
  return {
    rows(e: Event<'training-skill-rows'>) {
      follow();
      order = e.rows.map((r) => r.key);
    },
    skill(e: SkillEvent, x: T) {
      follow();
      lines.set(e.key, e);
      waiting.push(x);
    },
    /** 이 화면에서 읽은 것을 따로 적었다. 남의 화면인 것을 나중에 알면 함께 뺀다 */
    wrote(x: T) {
      follow();
      if (!own) written.push(x);
    },
    /** 이 육성마의 화면으로 확인했고, 줄이 보이며, 들어온 뒤로 고른 것일 수 있는 줄을 본 적이 없다 */
    unpicked: () => own && order.length > 0 && !doubt,
    /** 프레임 하나를 다 읽었다 */
    frame() {
      follow();
      if (!waiting.length && !order.length) return;
      judge();
      // 고른 줄은 필요 Pt가 안 보인다. 못 읽은 줄과 구별되지 않아 함께 의심한다
      doubt ||= order.some((key) => {
        const e = lines.get(key);
        return !e?.acquired && e?.cost == null;
      });
      const list = waiting;
      waiting = [];
      if (otherRunner.value) {
        if (written.length) o.retract(written);
        written = [];
        return;
      }
      for (const x of list) o.write(x);
      if (!own) written.push(...list);
    },
    /** 육성 메인으로 돌아왔다: 다음 스킬 화면은 처음부터 다시 본다 */
    left: reset,
    away,
    entered,
  };
}
