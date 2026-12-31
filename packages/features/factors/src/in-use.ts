/** 개체를 지금 쓰고 있는지. [되돌리기](`factors.undoAddIndividual`)가 쓰고 있는 개체를 지우지 않게 한다 */

type Check = (individualId: string) => boolean | Promise<boolean>;
const checks = new Set<Check>();

/**
 * 다른 기능이 개체를 가리키고 있는지 알려 준다. 이 기능은 다른 기능의 저장소를 읽지 않으므로 쓰는 쪽이 등록한다.
 * 돌려준 함수로 끊는다.
 */
export function keepIndividualsUsed(check: Check): () => void {
  checks.add(check);
  return () => void checks.delete(check);
}

export interface OpenEditor {
  /** 저장하지 않은 것이 있거나 고치는 중인지. 열어 보기만 한 화면은 쓰는 것이 아니다(D479) */
  edited(): boolean;
  /** 저장소의 개체가 바뀌거나 없어졌다. 다시 읽는다: 옛 내용이 남으면 [저장]이 되살리거나 덮어쓴다 */
  reload(): void;
}
/** 편집기에 열려 있는 개체(같은 개체를 두 번 열 수 있다) */
const open = new Map<string, Set<OpenEditor>>();
export function holdOpen(
  id: string,
  editor: OpenEditor = { edited: () => true, reload: () => {} },
): () => void {
  // 같은 값을 두 번 넘겨도 따로 센다
  const entry = { ...editor };
  const all = open.get(id) ?? new Set();
  open.set(id, all.add(entry));
  return () => {
    all.delete(entry);
    if (!all.size && open.get(id) === all) open.delete(id);
  };
}
export const isOpen = (id: string): boolean => open.has(id);
export function reloadOpen(id: string): void {
  for (const e of [...(open.get(id) ?? [])]) e.reload();
}

/** 확인하지 못하면(오류) 쓰는 것으로 본다 */
export async function isIndividualInUse(id: string): Promise<boolean> {
  if ([...(open.get(id) ?? [])].some((e) => e.edited())) return true;
  try {
    for (const check of checks) if (await check(id)) return true;
    return false;
  } catch {
    return true;
  }
}
