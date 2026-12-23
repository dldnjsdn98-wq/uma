/**
 * 육성 시나리오 데이터(`scenarios.json`)가 출시 규칙과 예전 저장값 호환을 지키는지(실제 생성 파일).
 */
import { describe, expect, it } from 'vitest';
import { ScenariosFile } from '@uma/schema/data';
import {
  matchScenario,
  raisingInfo,
  replay,
  resolveScenario,
  scenarioOptions,
  type TrainingEntry,
} from '@uma/domain/training';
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

  it('화면에 나오는 정식 이름을 짧은 이름만으로도 맞춘다(D166)', () => {
    // 정식 이름을 별칭으로 더하기 전의 자료로도 맞아야 한다
    const bare = items.map((s) => ({ ...s, aliases: s.id === 'mujinto' ? [] : s.aliases }));
    for (const list of [items, bare]) {
      expect(matchScenario('무인도에 어서 오세요', list)?.id).toBe('mujinto');
      expect(matchScenario('무인도에 어셔 오세오', list)?.id).toBe('mujinto');
      expect(matchScenario('전혀 다른 글자', list)).toBeNull();
    }
    for (const s of items)
      for (const name of [s.nameKo, ...s.aliases])
        expect(matchScenario(name, items)?.id).toBe(s.id);
  });

  it('이름이 둘 이상 들어 있거나 두 글자 이름이 우연히 들어 있으면 모른다(D166)', () => {
    expect(matchScenario('무인도에서 개선문까지 달려 보자', items)).toBeNull();
    expect(matchScenario('온천에서 푹 쉬고 싶은 날입니다', items)).toBeNull();
  });

  it('읽은 글자로 저장된 기록도 다시 맞추고, 인자 평가로 넘긴다(D166)', () => {
    const log = [
      {
        kind: 'deck-seen',
        key: 'c1:deck:s1',
        seq: 1,
        at: 0,
        deck: { scenario: '무인도에 어서 오세요', trainee: '107702' },
      },
    ] as TrainingEntry[];
    const state = replay(log, { scenarios: items });
    expect(state.deck.scenario).toBe('mujinto');
    expect(raisingInfo(state, items)?.scenario).toBe('mujinto');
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
