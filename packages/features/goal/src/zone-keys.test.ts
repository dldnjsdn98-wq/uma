/**
 * 실제 스킬 데이터의 위치 조건 키를 빠짐없이 다루는지 확인한다(D238).
 * 모르는 위치 키는 "제약 없음"이 되어 발동 구간이 조용히 넓어지므로, 새 키가 오면 여기서 실패하게 한다.
 */
import { expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { parseCondition } from '@uma/domain/conditions';
import { ZONE_KEYS } from '@uma/domain/goal';

/** 이름이 코스 위 위치를 말하는 듯한 키 */
const LOOKS_LIKE_ZONE =
  /phase|corner|straight|slope|spurt|distance_rate|remain|furlong|half|quarter|middle|_start|_end/;

/** 위치 조건이 아닌 키 */
const NOT_ZONE: Record<string, string> = {
  lastspurt: "스퍼트할 여력(설명문의 '여력이 충분하면'). 위치는 is_lastspurt가 따로 정한다",
  run_at_full_speed_random: '전력 스퍼트 중인 상태',
  corner_count: '코스의 코너 수',
  remain_distance_viewer_id: '다른 주자의 남은 거리',
  activate_count_start: '초반에 발동한 스킬 수',
  activate_count_middle: '중반에 발동한 스킬 수',
  activate_count_later_half: '후반에 발동한 스킬 수',
  activate_count_end_after: '종반 이후 발동한 스킬 수',
  change_order_up_middle: '중반에 추월한 수',
  change_order_up_end_after: '종반 이후 추월한 수',
  change_order_up_finalcorner_after: '최종 코너 이후 추월한 수',
};

/** 위치 조건이지만 아직 구간으로 바꾸지 않은 키(구간이 실제보다 넓게 나온다) */
const NOT_YET: Record<string, string> = {
  straight_front_type: '코스 분석에 직선 종류(정면·건너편)가 없다',
  furlong: '몇 번째 펄롱인지',
  up_slope_random_later_half: '레이스 후반의 오르막',
};

it('위치처럼 보이는 조건 키는 모두 구간으로 바꾸거나 이유를 적어 뒀다', async () => {
  const { items } = await createDataClient({ fetchJson: readFromDirectory() }).load('skillDetails');
  const seen = new Map<string, string>();
  for (const s of items)
    for (const g of s.groups)
      for (const expr of [g.precondition, g.condition])
        for (const t of parseCondition(expr).branches.flat())
          if (t.kind === 'compare' && !seen.has(t.key)) seen.set(t.key, `${s.id} ${expr}`);
  expect(seen.size).toBeGreaterThan(100);

  const unknown = [...seen].filter(
    ([key]) =>
      LOOKS_LIKE_ZONE.test(key) && !ZONE_KEYS.has(key) && !(key in NOT_ZONE) && !(key in NOT_YET),
  );
  expect(unknown, 'zones.ts에서 구간으로 바꾸거나 위 목록에 이유를 적어 주세요').toEqual([]);

  // 목록에 적은 키가 구간으로 바뀌었거나 데이터에서 사라졌으면 목록에서 지운다
  for (const key of [...Object.keys(NOT_ZONE), ...Object.keys(NOT_YET)]) {
    expect(ZONE_KEYS.has(key), key).toBe(false);
    expect(seen.has(key), key).toBe(true);
  }
});
