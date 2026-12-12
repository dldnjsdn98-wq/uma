/**
 * 육성 시나리오 데이터(`scenarios.json`)가 출시 규칙과 예전 저장값 호환을 지키는지(실제 생성 파일).
 */
import { describe, expect, it } from 'vitest';
import { ScenariosFile } from '@uma/schema/data';
import { resolveScenario, scenarioOptions } from '@uma/domain/training';
import scenariosJson from '../../../data/generated/scenarios.json';

const file = ScenariosFile.parse(scenariosJson);
const items = file.items;

describe('scenarios.json', () => {
  it('예전 앱에 고정돼 있던 5개 이름이 그대로 읽힌다', () => {
    const old: Record<string, string> = {
      'URA 파이널즈': 'ura',
      아오하루배: 'aoharu',
      '그랜드 라이브': 'grand-live',
      '그랜드 마스터즈': 'grand-masters',
      "프로젝트 L'Arc": 'larc',
    };
    for (const [name, id] of Object.entries(old)) expect(resolveScenario(name, items)?.id).toBe(id);
  });

  it('2026-12-12 기준 출시된 11개(무인도까지), 최신이 위', () => {
    expect(
      scenarioOptions(items, { includeUpcoming: false, today: '2026-12-12' }).map((s) => s.id),
    ).toEqual([
      'mujinto',
      'legends',
      'mecha',
      'daihoshoku',
      'uaf',
      'larc',
      'grand-masters',
      'grand-live',
      'climax',
      'aoharu',
      'ura',
    ]);
  });

  it('온천은 예상일(2027-02-17) + 7일이 지나면 저절로 보인다', () => {
    const at = (today: string) => scenarioOptions(items, { includeUpcoming: false, today })[0]!.id;
    expect(at('2027-02-17')).toBe('mujinto');
    expect(at('2027-02-24')).toBe('onsen');
  });

  it('id 중복 없음, 순서 연속, 항목 근거가 meta.sources에 있다', () => {
    expect(new Set(items.map((s) => s.id)).size).toBe(items.length);
    expect(items.map((s) => s.order)).toEqual(items.map((_, i) => i + 1));
    const names = new Set(file.meta.sources.map((s) => s.name));
    for (const s of items) for (const e of s.evidence) expect(names.has(e)).toBe(true);
  });
});
