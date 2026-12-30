/**
 * 화면 맨 위에 무엇을 말하고 무엇을 권할지(docs/05 1·4장, T30). 순수 함수.
 * 지금 할 일 하나를 문장 제목과 큰 버튼 하나로 고른다.
 */
import { m } from './messages.ts';
import { cropTooSmall } from './presets.ts';
import type { Work } from './store.ts';
import { usedEntries } from './work-store.ts';

/** 큰 버튼이 하는 일. send: 넘긴 쪽으로 돌려주기, factors: 인자 평가로 보내기 */
export type PrimaryAction = 'add' | 'merge' | 'send' | 'factors' | 'save';

export interface Plan {
  title: string;
  primary: PrimaryAction;
  /** 지금은 누를 수 없음(까닭은 title이 말한다) */
  blocked?: boolean;
}

export interface PlanInput {
  work: Work;
  failed: boolean;
  /** 인자 평가가 받을 수 있는지 */
  factorsReady: boolean;
}

export function planOf({ work, failed, factorsReady }: PlanInput): Plan {
  const { entries, result, link } = work;
  const used = usedEntries(work);
  if (entries.length === 0) return { title: m.now.empty, primary: 'add' };
  if (entries.length === 1) return { title: m.now.one, primary: 'add' };
  if (result)
    return {
      title: m.now.done(result.order.length),
      primary: link ? 'send' : factorsReady ? 'factors' : 'save',
    };
  if (used.length < 2) return { title: m.now.skipped, primary: 'merge', blocked: true };
  if (used.some((e) => cropTooSmall(e.crop)))
    return { title: m.now.small, primary: 'merge', blocked: true };
  return { title: failed ? m.now.failed : m.now.ready(used.length), primary: 'merge' };
}
