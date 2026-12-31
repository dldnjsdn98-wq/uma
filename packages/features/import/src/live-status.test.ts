import { describe, expect, it } from 'vitest';
import { STALE_MS, staleNote, toLiveStatus } from './live-status.ts';

const base = {
  running: true,
  paused: false,
  kind: 'owned-cards' as const,
  counts: { cards: 3, supports: 1, factors: 0 },
  frames: 17,
  diag: null,
};

describe('toLiveStatus', () => {
  it('화면 종류를 이름으로, 일시정지·대기·꺼짐을 구분한다', () => {
    expect(toLiveStatus(base).screen).toBe('보유 우마무스메 목록');
    expect(toLiveStatus({ ...base, kind: 'other' }).screen).toBe('인식할 화면 대기 중');
    expect(toLiveStatus({ ...base, kind: null }).screen).toBe('연결 중');
    expect(toLiveStatus({ ...base, paused: true }).screen).toBe('일시정지');
    expect(toLiveStatus({ ...base, running: false }).running).toBe(false);
  });

  it('숫자·이름만 담는다(직렬화 가능)', () => {
    const s = toLiveStatus({ ...base, diag: '원본 720×1680 → …' });
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(s.counts).toEqual({ cards: 3, supports: 1, factors: 0 });
    expect(s).not.toHaveProperty('own');
    const own = { name: '젠틸돈나', ready: 18, check: 1 };
    expect(toLiveStatus({ ...base, own }).own).toEqual(own);
  });

  it('회차 추천은 문구만, 읽는 동안만 싣는다', () => {
    const rerollPick = { title: '추천: 재획득 3', text: '이유', more: null, note: null };
    const full = { ...rerollPick, kind: 'pick' };
    expect(toLiveStatus({ ...base, rerollPick: full }).rerollPick).toEqual(rerollPick);
    expect(toLiveStatus({ ...base, rerollPick: null })).not.toHaveProperty('rerollPick');
    expect(toLiveStatus({ ...base, rerollPick, paused: true })).not.toHaveProperty('rerollPick');
    expect(toLiveStatus({ ...base, rerollPick, running: false })).not.toHaveProperty('rerollPick');
  });

  it('초상이 가려진 것은 읽는 동안만 알린다', () => {
    expect(toLiveStatus({ ...base, ownerHidden: true }).ownerHidden).toBe(true);
    expect(toLiveStatus({ ...base, ownerHidden: false })).not.toHaveProperty('ownerHidden');
    expect(toLiveStatus({ ...base, ownerHidden: true, paused: true })).not.toHaveProperty(
      'ownerHidden',
    );
  });

  it('패널이 인자를 덮은 것은 읽는 동안만 알린다', () => {
    expect(toLiveStatus({ ...base, covered: true }).covered).toBe('factor');
    expect(toLiveStatus({ ...base, covered: false })).not.toHaveProperty('covered');
    expect(toLiveStatus({ ...base, covered: true, paused: true })).not.toHaveProperty('covered');
    expect(toLiveStatus({ ...base, covered: true, running: false })).not.toHaveProperty('covered');
  });
});

describe('staleNote(진단 줄이 옛 값일 때)', () => {
  it('마지막 프레임이 5초 넘게 지났을 때만 붙인다', () => {
    expect(staleNote(null, 10_000)).toBeNull();
    expect(staleNote(10_000, 10_000 + STALE_MS - 1)).toBeNull();
    expect(staleNote(10_000, 10_000 + 12_400)).toMatch(/^마지막 프레임 12초 전/);
  });
});
