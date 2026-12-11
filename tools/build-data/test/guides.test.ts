/**
 * T08 공략: legacy 변환, 직접 작성한 공략 모으기, 참조 검사.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GuideFile } from '@uma/schema/data';
import { readJson } from '../src/util';
import { LEGACY_DATA } from '../src/paths';
import {
  checkGuide,
  convertLegacyCampaign,
  convertLegacyRevision,
  guideEntry,
  readAuthoredGuides,
  type GuideRefs,
} from '../src/steps/guides';

const campaign = GuideFile.parse(
  convertLegacyCampaign(readJson(path.join(LEGACY_DATA, 'cm39-guide.json'))),
);
const revision = GuideFile.parse(
  convertLegacyRevision(readJson(path.join(LEGACY_DATA, 'leader-guide-6191261.json'))),
);

describe('legacy 공략 변환', () => {
  it('대회 공략: 주자 3명, 대도주·선행 그룹, 본육성 편성', () => {
    expect(campaign.key).toBe('cm39/campaign');
    expect(campaign.groups.map((g) => [g.id, g.pace])).toEqual([
      ['escape', 'escape'],
      ['leader', '2'],
    ]);
    expect(campaign.runners.map((r) => [r.cardId, r.group])).toEqual([
      ['100202', 'escape'],
      ['106601', 'escape'],
      ['113301', 'leader'],
    ]);
    const chrono = campaign.runners[2]!;
    expect(chrono.presets.map((p) => [p.id, p.purpose, p.cards.length])).toEqual([
      ['guide', 'main', 6],
      ['fine', 'main', 6],
    ]);
    expect(campaign.links.map((l) => l.label)).toEqual(['인자작 공략', '대도주 공략', '선행 공략']);
  });
  it('이름만 있던 계승기는 공략의 계승기 목록에서 id를 찾는다', () => {
    const escape = campaign.groups.find((g) => g.id === 'escape')!;
    expect(escape.parentSkills).toEqual([
      { name: '앵글링×스키밍', id: '900201' },
      { name: '훌륭한 진수성찬!', id: '910681' },
    ]);
    expect(escape.required.map((s) => s.id)).toEqual(['201262', '200452', '210052', '201601']);
  });
  it('개정 공략: 주자 한정 없는 선행 그룹 + 인자작 편성 4종(대여 칸 유지)', () => {
    expect(revision.key).toBe('cm39/revision-6191261');
    expect(revision.runners).toEqual([]);
    const [g] = revision.groups;
    expect(g).toMatchObject({ id: 'leader', pace: '2', required: [] });
    expect(g!.recommended).toHaveLength(59);
    expect(g!.presets.map((p) => [p.purpose, p.rental])).toEqual([
      ['factor', null],
      ['factor', null],
      ['factor', null],
      ['factor', '30224'],
    ]);
    expect(g!.presets[0]!.targets.map((t) => t.name)).toEqual([
      '교묘한 스텝',
      '포지션 센스',
      '직활강',
      '터다지기',
    ]);
  });
  it('매니페스트 항목은 링크 주소를 겹치지 않게 모은다', () => {
    expect(guideEntry(campaign, 'guides/cm39/campaign.json')).toMatchObject({
      key: 'cm39/campaign',
      kind: 'campaign',
      sources: campaign.links.map((l) => l.url),
    });
  });
});

const sample = (over: Partial<GuideFile> = {}): GuideFile =>
  GuideFile.parse({
    schemaVersion: 2,
    key: 'cm39/sample',
    eventId: 'cm39',
    kind: 'campaign',
    title: '예시',
    publishedAt: null,
    checkedAt: null,
    links: [],
    scenario: null,
    groups: [
      {
        id: 'leader',
        pace: '2',
        note: null,
        source: null,
        required: [{ id: '1', name: '스킬1' }],
        recommended: [{ id: null, name: '못 찾은 스킬' }],
        conditional: [],
        parentSkills: [],
        presets: [],
      },
    ],
    runners: [
      {
        cardId: '100101',
        name: '주자',
        group: 'leader',
        condition: null,
        conditionSource: null,
        presets: [
          {
            id: 'a',
            label: '편성',
            purpose: 'main',
            cards: ['1', '2', '3', '4', '5', '6'],
            rental: '6',
            targets: [],
            note: null,
            source: null,
          },
        ],
      },
    ],
    ...over,
  });

const refs: GuideRefs = {
  competitions: new Set(['cm39']),
  cards: new Set(['100101']),
  supports: new Set(['1', '2', '3', '4', '5', '6']),
  skills: new Set(['1']),
};

describe('공략 형식·참조 검사', () => {
  it('정상 공략은 오류가 없다(id 없는 스킬은 표시용으로 허용)', () => {
    expect(checkGuide(sample(), refs)).toEqual([]);
  });
  it('없는 대회·카드·서포트·스킬을 잡는다', () => {
    const errors = checkGuide(sample({ eventId: 'cm99', key: 'cm99/sample' }), {
      ...refs,
      cards: new Set(),
      supports: new Set(['1']),
      skills: new Set(),
    });
    expect(errors.join('\n')).toMatch(/없는 대회 cm99/);
    expect(errors.join('\n')).toMatch(/없는 육성 카드 100101/);
    expect(errors.join('\n')).toMatch(/없는 서포트 2/);
    expect(errors.join('\n')).toMatch(/없는 스킬 1/);
  });
  it('스킬 우선순위(v3)의 id도 검사한다', () => {
    const g = sample();
    const withPriority = GuideFile.parse({
      ...g,
      groups: [{ ...g.groups[0]!, priority: [{ id: '999', name: '없는 스킬' }] }],
      runners: [{ ...g.runners[0]!, priority: [{ id: '998', name: '없는 스킬' }] }],
    });
    expect(withPriority.schemaVersion).toBe(3);
    const errors = checkGuide(withPriority, refs).join('\n');
    expect(errors).toMatch(/그룹 leader: 없는 스킬 999/);
    expect(errors).toMatch(/주자 100101: 없는 스킬 998/);
  });
  it('스키마가 없는 그룹·편성에 없는 대여 카드·6장 아닌 편성을 거부한다', () => {
    const base = sample();
    const bad = (patch: (g: GuideFile) => void) => {
      const g = structuredClone(base);
      patch(g);
      return GuideFile.safeParse(g).success;
    };
    expect(bad((g) => (g.runners[0]!.group = 'none'))).toBe(false);
    expect(bad((g) => (g.runners[0]!.presets[0]!.rental = '9'))).toBe(false);
    expect(bad((g) => g.runners[0]!.presets[0]!.cards.pop())).toBe(false);
    expect(bad(() => {})).toBe(true);
  });
});

describe('직접 작성한 공략 모으기', () => {
  it('sources/guides/{eventId}/{slug}.json을 키 순서로 읽는다', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guides-'));
    fs.mkdirSync(path.join(dir, 'cm39'));
    fs.writeFileSync(path.join(dir, 'cm39', 'b.json'), '{"x":2}');
    fs.writeFileSync(path.join(dir, 'cm39', 'a.json'), '{"x":1}');
    fs.writeFileSync(path.join(dir, 'cm39', 'README.md'), '');
    expect(readAuthoredGuides(dir).map((g) => [g.key, g.value])).toEqual([
      ['cm39/a', { x: 1 }],
      ['cm39/b', { x: 2 }],
    ]);
    expect(readAuthoredGuides(path.join(dir, 'none'))).toEqual([]);
    fs.rmSync(dir, { recursive: true });
  });
});
