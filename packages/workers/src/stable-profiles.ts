/**
 * Worker로 프레임마다 넘어오는 화면 프로필은 구조화 복제라 매번 새 배열이다. 분석기의 프로필 캐시(resolveProfile)는
 * 배열 동일성으로 맞추므로, 그대로 넘기면 매 프레임 캐시가 비워져 비율별 프로필(기준점 레이아웃)을 다시 만든다.
 * 내용이 같으면 처음 받은 배열을 계속 돌려준다(내용이 바뀌면 새 배열).
 */
export function createProfileStabilizer<T>(): (profiles: readonly T[]) => readonly T[] {
  let last: { json: string; value: readonly T[] } | null = null;
  return (profiles) => {
    const json = JSON.stringify(profiles);
    if (last && last.json === json) return last.value;
    last = { json, value: profiles };
    return profiles;
  };
}
