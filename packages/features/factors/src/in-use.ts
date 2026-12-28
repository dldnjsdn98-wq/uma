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

/** 편집기에 열려 있는 개체(같은 개체를 두 번 열 수 있어 센다) */
const open = new Map<string, number>();
export function holdOpen(id: string): () => void {
  open.set(id, (open.get(id) ?? 0) + 1);
  return () => {
    const left = open.get(id)! - 1;
    if (left) open.set(id, left);
    else open.delete(id);
  };
}

/** 확인하지 못하면(오류) 쓰는 것으로 본다 */
export async function isIndividualInUse(id: string): Promise<boolean> {
  if (open.has(id)) return true;
  try {
    for (const check of checks) if (await check(id)) return true;
    return false;
  } catch {
    return true;
  }
}
