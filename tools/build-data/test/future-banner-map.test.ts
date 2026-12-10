import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FutureBannersFile } from '@uma/schema/data';
import { readJson } from '../src/util';
import { GENERATED } from '../src/paths';
import {
  jamo,
  mapBannerTargets,
  nameScore,
  parseSupportNick,
  type MapCandidate,
} from '../src/future/banner-map';

const C = (id: string, name: string, krDate: string): MapCandidate => ({
  id,
  kind: 'card',
  name,
  krDate,
});
const S = (id: string, name: string, type: MapCandidate['type'], krDate: string): MapCandidate => ({
  id,
  kind: 'support',
  name,
  type,
  krDate,
});

describe('약칭 해석', () => {
  it('능력 접두어', () => {
    expect(parseSupportNick('스태타루마에')).toEqual({ type: 'stamina', core: '타루마에' });
    expect(parseSupportNick('쓰비블')).toEqual({ type: 'speed', core: '비블' });
    expect(parseSupportNick('능유니')).toEqual({ type: 'wit', core: '유니' });
    expect(parseSupportNick('근성 데어링하트')).toEqual({ type: 'guts', core: '데어링하트' });
    expect(parseSupportNick('키요코(친구카드)')).toEqual({ type: 'friend', core: '키요코' });
    expect(parseSupportNick('료카')).toEqual({ type: null, core: '료카' });
  });

  it('자모 비교: 받침·모음이 달라도 가깝다', () => {
    expect(jamo('올페')).toBe('ㅇㅗㄹㅍㅔ');
    expect(nameScore('올페', '오르페브르')).toBe(1);
    expect(nameScore('트레센드', '트랜센드')).toBeGreaterThan(0.8);
    expect(nameScore('비진', '오르페브르')).toBeLessThan(0.5);
  });
});

describe('픽업 하나 매핑', () => {
  const all = [
    C('1', '두라멘테', '2025-06-14'),
    S('11', '젠틸돈나', 'speed', '2025-06-14'),
    S('12', '오르페브르', 'guts', '2025-06-14'),
    S('13', '츠루기 료카', 'friend', '2025-06-15'),
    S('14', '오르페브르', 'guts', '2025-09-01'), // 기간 밖
    C('2', '스테이 골드', '2026-12-13'),
    S('21', '스테이 골드', 'guts', '2026-12-13'),
    S('22', '어드마이어 그루브', 'speed', '2026-12-13'),
  ];

  it('출시일 창 + 이름', () => {
    const r = mapBannerTargets('2025-06-14', ['두라멘테'], ['올페', '료카'], all);
    expect(r.mapped.map((m) => [m.nickname, m.id, m.reason])).toEqual([
      ['두라멘테', '1', 'name'],
      ['올페', '12', 'name'],
      ['료카', '13', 'name'],
    ]);
    expect(r.unmapped).toEqual([]);
  });

  it('같은 종류 후보가 하나 남으면 배정(근배겨 → 근성 스테이 골드)', () => {
    const r = mapBannerTargets('2026-12-13', [], ['쓰굴비', '근배겨'], all);
    expect(r.mapped.map((m) => [m.nickname, m.id, m.reason])).toEqual([
      ['쓰굴비', '22', 'name'],
      ['근배겨', '21', 'only'],
    ]);
  });

  it("'+' 없는 픽업의 능력 단어는 서포트", () => {
    const r = mapBannerTargets('2026-12-13', ['근성 스테이 골드'], [], all);
    expect(r.mapped[0]).toMatchObject({ id: '21', kind: 'support' });
  });

  it('보정 표가 우선, null은 대상 아님', () => {
    const r = mapBannerTargets('2025-06-14', ['복각'], ['올페'], all, [
      { start: '2025-06-14', nickname: '올페', id: '14', kind: 'support', reason: '테스트' },
      { start: '2025-06-14', nickname: '복각', id: null, reason: '복각' },
    ]);
    expect(r.mapped).toEqual([
      expect.objectContaining({ nickname: '올페', id: '14', reason: 'manual' }),
    ]);
    expect(r.excluded).toEqual(['복각']);
  });

  it('후보가 없으면 미매핑', () => {
    expect(mapBannerTargets('2030-01-01', ['없는말'], [], all).unmapped).toEqual(['없는말']);
  });
});

describe('실제 시트 픽업(generated/future/banners.json)', () => {
  const file = readJson(path.join(GENERATED, 'future/banners.json')) as FutureBannersFile;
  const supports = new Map<string, string>(
    (
      readJson(path.join(GENERATED, 'supports.json')) as {
        items: { id: string; name: string | null }[];
      }
    ).items.map((s) => [s.id, s.name ?? '']),
  );
  const cards = new Map<string, string>(
    (
      readJson(path.join(GENERATED, 'cards.json')) as {
        items: { id: string; name: string | null }[];
      }
    ).items.map((s) => [s.id, s.name ?? '']),
  );
  const byStart = (d: string) =>
    file.items.find((b) => (b.dates.krDate ?? b.dates.krEstimated) === d)!;

  it('매핑률과 미매핑 목록이 meta에 있고, 미매핑 0', () => {
    const note = file.meta.notes!.find((n) => n.startsWith('픽업 대상 매핑'))!;
    expect(note).toMatch(/미매핑 0$/);
    expect(file.items.filter((b) => b.targetNames.length > 0)).toEqual([]);
  });

  it('표본 확인', () => {
    const b = byStart('2026-12-13');
    expect(b.targets.cards.map((id) => cards.get(id))).toEqual(['스틸 인 러브']);
    expect(b.targets.supports.map((id) => supports.get(id))).toEqual([
      '어드마이어 그루브',
      '스테이 골드',
    ]);
    expect(byStart('2025-06-14').targets.supports.map((id) => supports.get(id))).toEqual([
      '오르페브르',
      '츠루기 료카',
    ]);
    expect(byStart('2027-04-16').targets.supports.map((id) => supports.get(id))).toEqual([
      '에어 그루브',
      '파인 모션',
    ]);
  });
});
