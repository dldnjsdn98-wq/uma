/**
 * 시니어 4월 전반의 고유 스킬 레벨업에 필요한 아키카와 이사장의 우정(초록 이상, B10a). 이사장은 그 훈련에 있을 때만 보이므로 육성 기록에
 * 남긴 것으로 안다. 기준은 게이지의 색이고, 길이는 색과 어긋나는지만 본다. 모르는 것은 채웠다고도 모자란다고도 하지 않는다
 */
import type { DirectorGauge, TrainingState } from '../training/index.ts';
import { BOND_ERROR, DIRECTOR_BOND } from './limits.ts';

/** met = 채움, short = 마지막으로 봤을 때 모자람. 그 뒤에 이벤트로 올랐을 수 있다 */
export type DirectorBond = 'met' | 'short';

function judge({ bond, band }: DirectorGauge): DirectorBond | null {
  // 빈 게이지는 색이 없다
  if (band == null) return bond === 0 ? 'short' : null;
  const met = band !== 'blue';
  const off =
    bond != null && (met ? bond < DIRECTOR_BOND - BOND_ERROR : bond > DIRECTOR_BOND + BOND_ERROR);
  return off ? null : met ? 'met' : 'short';
}

/** 이 육성에서 본 이사장의 우정. 본 적이 없거나 확실하지 않으면 null */
export function directorBond(menus: TrainingState['menus']): DirectorBond | null {
  const seen = Object.keys(menus)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap((turn) => menus[turn]!.flatMap((r) => (r.director ? [judge(r.director)] : [])));
  const last = seen.at(-1) ?? null;
  // 게이지는 줄지 않는다: 채운 뒤에 모자라게 읽혔으면 어느 하나를 잘못 읽었다
  if (seen.includes('met')) return last === 'short' ? null : 'met';
  return last;
}
