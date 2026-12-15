/**
 * 서포트 상세 카드명 교차 확인(CAP-04): 실제 SSR 도감 전체로 이름·칭호 대조가 자기 자신을 가리키는지 확인한다.
 * OCR 오독은 결정적으로 흉내 낸다(한 글자 바꾸기·빼기). 동명이인 의상(같은 캐릭터 SSR 여러 장)은 칭호로 가린다.
 */
import { describe, expect, it } from 'vitest';
import { createSupportNameIndex } from '@uma/capture';
import { supportNames } from '../../../fixtures/capture/screens.mjs';

const list = [...supportNames()].map(([id, v]) => ({ id, ...v }));
const idx = createSupportNameIndex(list);
const krTitled = list.filter((s) => s.title);
const sameChar = new Map<string, number>();
for (const s of list) sameChar.set(s.name, (sameChar.get(s.name) ?? 0) + 1);

/** 결정적 오독: 가운데 글자 하나를 비슷한 글자로 바꾸거나 뺀다 */
function noisy(s: string, k: number): string {
  const chars = [...s];
  const i = Math.floor(chars.length / 2) + (k % 3) - 1;
  if (i <= 0 || i >= chars.length - 1) return s;
  if (k % 2) chars.splice(i, 1);
  else chars[i] = chars[i] === '이' ? '어' : '이';
  return chars.join('');
}

describe('서포트 카드명 대조(실제 SSR 도감)', () => {
  it('한국어 칭호가 있는 카드는 이름+칭호로 모두 자기 자신', () => {
    const miss = krTitled.filter((s) => idx.match(s.title, s.name).id !== s.id);
    expect(miss.map((s) => s.id)).toEqual([]);
  });

  it('칭호 한 글자 오독에도 98% 이상 자기 자신, 다른 카드로 정하는 일은 없다', () => {
    let ok = 0;
    let wrong = 0;
    krTitled.forEach((s, k) => {
      const m = idx.match(noisy(s.title!, k), s.name);
      if (m.id === s.id) ok++;
      else if (m.id) wrong++;
    });
    expect(ok / krTitled.length).toBeGreaterThanOrEqual(0.98);
    expect(wrong).toBe(0);
  });

  it('이름 한 글자 오독: 캐릭터 SSR이 하나뿐이면 이름만으로, 여럿이면 칭호와 함께 정한다', () => {
    let ok = 0;
    let wrong = 0;
    krTitled.forEach((s, k) => {
      const m = idx.match(s.title, noisy(s.name, k));
      if (m.id === s.id) ok++;
      else if (m.id) wrong++;
    });
    expect(ok / krTitled.length).toBeGreaterThanOrEqual(0.95);
    expect(wrong).toBe(0);
  });

  it('동명이인 의상: 칭호를 못 읽으면 정하지 않고 캐릭터 후보만', () => {
    const multi = krTitled.filter((s) => sameChar.get(s.name)! > 1);
    expect(multi.length).toBeGreaterThan(50);
    for (const s of multi) {
      const m = idx.match(null, s.name);
      expect(m.id).toBeNull();
      expect(m.character).toContain(s.id);
    }
  });
});
