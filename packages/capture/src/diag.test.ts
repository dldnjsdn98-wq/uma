import { describe, expect, it } from 'vitest';
import type { ScreenKind } from '@uma/schema/capture';
import type { ScreenCandidate } from '@uma/vision';
import { diagText, focusCandidates } from './diag.ts';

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

  it('판정 진단: 맞은 비율 높은 후보 둘, 안 맞은 탐침의 기대 색≠실제 색', () => {
    expect(
      diagText({
        kind: 'other',
        profileId: 'portrait-tall+portrait-9x16',
        width: 720,
        height: 1640,
        area: { width: 720, height: 1640 },
        candidates: [
          {
            kind: 'owned-cards',
            origin: 'base',
            hits: 1,
            total: 3,
            misses: [
              { index: 1, want: [110, 190, 70], got: [52, 60, 71] },
              { index: 3, want: [240, 140, 40], got: [36, 46, 32], hidden: true },
            ],
          },
          {
            kind: 'training-hud',
            origin: 'override',
            hits: 0,
            total: 2,
            misses: [{ index: 1, want: null, got: [1, 2, 3] }],
          },
          { kind: 'support-list', origin: 'base', hits: 0, total: 3, misses: [] },
        ],
      }),
    ).toBe(
      'other · portrait-tall+portrait-9x16 · 720×1640 · 영역 720×1640 · 후보 owned-cards(기준) 1/3 #1 (110,190,70)≠(52,60,71) #3 (240,140,40)≠(36,46,32)(가림) / training-hud(예외) 0/2 #1 (질감)≠(1,2,3)',
    );
  });

  it('안드로이드: 자른 이유(검정·막대·기둥)를 게임 영역 뒤에 붙인다', () => {
    expect(
      diagText(
        {
          kind: 'other',
          profileId: 'portrait-tall',
          width: 720,
          height: 1640,
          area: { width: 720, height: 1640 },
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
      '원본 720×1680 → 게임 0,40 720×1640(0.4390) [위 40(막대 40)] · other · portrait-tall · 720×1640 · 영역 720×1640',
    );
  });

  it('안드로이드: 알림 겹침으로 보내지 않은 프레임 수를 보인다', () => {
    expect(
      diagText(
        {
          kind: 'training-hud',
          profileId: 'phone-21x9',
          width: 720,
          height: 1680,
          area: { width: 720, height: 1680 },
        },
        { x: 0, y: 0, width: 720, height: 1680, fullWidth: 720, fullHeight: 1680, held: 3 },
      ),
    ).toBe(
      '원본 720×1680 → 게임 0,0 720×1680(0.4286) · 알림 보류 3 · training-hud · phone-21x9 · 720×1680 · 영역 720×1680',
    );
  });

  it('안드로이드: 네이티브 프레임 번호와 받은 수(뒤에서 처리가 밀리는지)', () => {
    expect(
      diagText(
        {
          kind: 'other',
          profileId: 'p',
          width: 720,
          height: 1680,
          area: { width: 720, height: 1680 },
        },
        {
          x: 0,
          y: 0,
          width: 720,
          height: 1680,
          fullWidth: 720,
          fullHeight: 1680,
          seq: 120,
          received: 58,
        },
      ),
    ).toBe(
      '원본 720×1680 → 게임 0,0 720×1680(0.4286) · 네이티브 #120 받음 58 · other · p · 720×1680 · 영역 720×1680',
    );
  });
});

describe('focusCandidates', () => {
  const c = (kind: ScreenKind, hits: number): ScreenCandidate => ({
    kind,
    origin: 'base',
    hits,
    total: 3,
    misses: [],
  });
  it('앞 둘에 없는 관심 화면 종류를 종류마다 가장 잘 맞은 것 하나씩', () => {
    const cs = [
      c('support-detail', 2),
      c('factor-detail', 2),
      c('training-event', 1),
      c('training-start', 1),
      c('training-event', 0),
      c('owned-cards', 0),
    ];
    expect(focusCandidates(cs, (k) => k.startsWith('training-')).map((x) => x.kind)).toEqual([
      'training-event',
      'training-start',
    ]);
  });

  it('diagText에 "육성 후보"로 붙는다', () => {
    const text = diagText(
      {
        kind: 'other',
        profileId: 'p',
        width: 720,
        height: 1148,
        area: { width: 720, height: 1148 },
        candidates: [c('support-detail', 2), c('factor-detail', 2), c('training-start', 1)],
      },
      null,
      (k) => k.startsWith('training-'),
    );
    expect(text).toContain(' · 육성 후보 training-start(기준) 1/3');
  });
});
