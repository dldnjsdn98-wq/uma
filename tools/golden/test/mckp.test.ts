/**
 * 골든 대조: 새 배분(@uma/domain/budget optimizeBudget, 균형 끔)이 legacy optimizePurchases와 같은 결과를 내는지.
 * 80케이스 모두 고른 항목·비용·가치·남은 Pt, 실패 사유(숫자 포함)가 같아야 한다.
 */
import { describe, expect, it } from 'vitest';
import { optimizeBudget, type OptimizeError, type OptimizeItem } from '@uma/domain/budget';
import { readJson } from './load.ts';

interface Case {
  budget: number;
  rows: (OptimizeItem & { name: string; reason: string })[];
  expected:
    | { ok: true; ids: string[]; cost: number; value: number; remaining: number }
    | { ok: false; error: string };
}

const golden = readJson<{ cases: Case[] }>('fixtures/golden/mckp.json');

/** legacy 오류 문구(현행 그대로) — 새 코드는 code만 내고 문구는 화면이 만든다 */
function legacyMessage(e: OptimizeError): string {
  switch (e.code) {
    case 'invalid-points':
      return '보유 Pt는 0~20,000 사이 정수로 입력하세요.';
    case 'required-invalid':
      return `필수 스킬 확인: ${e.name} · ${e.reason}`;
    case 'required-over':
      return `필수 구매 ${e.required} Pt · 보유 ${e.points} Pt · ${e.short} Pt 부족합니다.`;
    case 'required-same-family':
      return '같은 스킬 계열은 최종 단계 하나만 필수로 지정하세요.';
    case 'infeasible':
      return '필수 스킬의 총 구입 비용이 보유 Pt를 초과합니다.';
  }
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;

describe('MCKP 골든(균형 끔)', () => {
  it('케이스 80개', () => expect(golden.cases).toHaveLength(80));
  golden.cases.forEach((c, i) => {
    it(`case ${i}`, () => {
      const res = optimizeBudget(c.rows, c.budget, null);
      if (!c.expected.ok) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(legacyMessage(res.error)).toBe(c.expected.error);
        return;
      }
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.items.map((x) => x.id).sort()).toEqual(c.expected.ids);
      expect(res.cost).toBe(c.expected.cost);
      expect(round(res.value)).toBe(c.expected.value);
      expect(res.remaining).toBe(c.expected.remaining);
      expect(res.balance).toEqual([]);
    });
  });
});
