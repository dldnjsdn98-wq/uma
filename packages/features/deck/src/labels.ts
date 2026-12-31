/** 여러 탭이 같이 쓰는 이름 표시. 데이터에 없는 id는 id 그대로 보여 준다 */
import { factorEligible, type AcquireRoute } from '@uma/domain/deck';
import { listedCards } from '@uma/feature-collection/selectors';
import type { DeckData } from './data.ts';
import { m } from './messages.ts';
import type { DesignContext } from './model.ts';

export const skillName = (data: DeckData, id: string) => data.index.byId(id)?.name ?? id;

/** 금색처럼 육성 중에 얻어도 흰 인자로 남지 않는 스킬. 필수 스킬의 '상위 스킬'과 같은 기준이다 */
export const isUpper = ({ index }: Pick<DeckData, 'index'>, id: string) => {
  const kind = index.byId(id)?.kind;
  return (kind === 'normal' || kind === 'rare') && !factorEligible(index)(id);
};

export const supportLabel = (data: DeckData, id: string) =>
  data.catalog.support(id)?.display.label ?? id;

/**
 * 계승 고유 스킬을 고유로 가진 육성 카드 이름(부모로 두면 계승할 수 있다). 대상 고르기와 같은 기준으로
 * 볼 수 있는 카드만 준다(D223). 없으면 빈 목록
 */
export const parentCardNames = (
  { data, includeUpcoming, today }: Pick<DesignContext, 'data' | 'includeUpcoming' | 'today'>,
  id: string,
): string[] => {
  const originals = data.index.byId(id)?.parents ?? [];
  return listedCards(data.catalog, { includeUpcoming, today })
    .filter((c) => c.skills.unique.some((x) => originals.includes(x)))
    .map((c) => c.display.label);
};

/** 카드 등급(1~3) */
export const rarityLabel = (rarity: number) => ['R', 'SR', 'SSR'][rarity - 1];

/** 획득 경로 목록. 힌트·이벤트는 카드 이름을 붙인다 */
export const routesText = (data: DeckData, routes: readonly AcquireRoute[]) =>
  routes
    .map((r) => {
      const s = r.kind === 'hint' || r.kind === 'event' ? data.catalog.support(r.source) : null;
      return s ? `${s.display.name} ${m.route[r.kind]}` : m.route[r.kind];
    })
    .join(', ');
