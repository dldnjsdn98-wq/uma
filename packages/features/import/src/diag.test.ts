import { describe, expect, it } from 'vitest';
import { diagText } from './diag.ts';

describe('diagText', () => {
  it('판정·프로필·크기를 한 줄로, 프로필이 없으면 비율을 보인다', () => {
    expect(
      diagText({
        kind: 'owned-cards',
        profileId: 'phone-21x9',
        width: 720,
        height: 1680,
        area: { width: 720, height: 1680 },
      }),
    ).toBe('owned-cards · phone-21x9 · 720×1680 · 영역 720×1680');
    expect(
      diagText({
        kind: 'other',
        profileId: null,
        width: 720,
        height: 1600,
        area: { width: 700, height: 1500 },
      }),
    ).toBe('other · 프로필 없음(비율 0.4667) · 720×1600 · 영역 700×1500');
  });

  it('안드로이드: 네이티브가 자른 게임 영역과 비율을 앞에 붙인다', () => {
    expect(
      diagText(
        {
          kind: 'owned-cards',
          profileId: 'portrait-tall',
          width: 720,
          height: 1560,
          area: { width: 720, height: 1560 },
        },
        { x: 0, y: 40, width: 720, height: 1560, fullWidth: 720, fullHeight: 1680 },
      ),
    ).toBe(
      '원본 720×1680 → 게임 0,40 720×1560(0.4615) · owned-cards · portrait-tall · 720×1560 · 영역 720×1560',
    );
  });

  it('자른 이유와 판정 실패 후보(탐침 맞은 수)를 붙인다', () => {
    expect(
      diagText(
        {
          kind: 'other',
          profileId: 'portrait-tall',
          width: 720,
          height: 1640,
          area: { width: 720, height: 1640 },
          hits: [
            { kind: 'support-list', hit: 1, total: 3 },
            { kind: 'owned-cards', hit: 2, total: 3 },
          ],
        },
        {
          x: 0,
          y: 40,
          width: 720,
          height: 1640,
          fullWidth: 720,
          fullHeight: 1680,
          note: '위 40(막대 40)',
        },
      ),
    ).toBe(
      '원본 720×1680 → 게임 0,40 720×1640(0.4390) [위 40(막대 40)] · other · portrait-tall · 720×1640 · 영역 720×1640 · 후보 owned-cards 2/3, support-list 1/3',
    );
  });
});
