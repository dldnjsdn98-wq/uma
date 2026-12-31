// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { createDataClient } from '@uma/data';
import { guideProfile, type GuideItem } from '@uma/domain/guides';
import { buildSkillIndex } from '@uma/domain/skills';
import type * as DataNs from './data.ts';

// jsdom에서는 `@uma/data/node`의 import.meta.url이 파일 주소가 아니라서 직접 읽는다(테스트는 저장소 루트에서 돈다)
const client = createDataClient({
  fetchJson: async (rel) =>
    JSON.parse(await readFile(path.resolve('packages/data/generated', rel), 'utf8')),
});
const [skillIndex, skillDetails] = await Promise.all([
  client.load('skillIndex'),
  client.load('skillDetails'),
]);
const skills = buildSkillIndex(skillIndex, skillDetails).all;
const details = new Map(skillDetails.items.map((d) => [d.id, d]));
/** 화면이 읽는 것과 같은 계산(파일만 fs로 읽는다) */
async function realProfile(item: GuideItem) {
  const comp = competitions.items.find((c) => c.id === item.guide.eventId)!;
  const { course } = await client.course(comp.courseKey!);
  const card = item.runner && catalog.card(item.runner.cardId);
  return guideProfile(item, {
    skills,
    details,
    competitions: competitions.items,
    course,
    runnerSkillIds: card ? [...card.skills.unique, ...card.skills.evolution] : [],
  });
}
const [guides, competitions, catalog, scenarios, gimmicks] = await Promise.all([
  client.guides(),
  client.load('competitions'),
  client.catalog(),
  client.load('scenarios'),
  client.load('scenarioGimmicks'),
]);
const loadGuidesData = vi.fn();
const loadScenarioData = vi.fn();
const loadGuideProfile = vi.fn();
const setGoalFrom = vi.fn();
const designDeckFrom = vi.fn();
vi.mock('./data.ts', async (orig) => ({
  ...(await orig<typeof DataNs>()),
  loadGuidesData,
  loadScenarioData,
  loadGuideProfile,
}));
vi.mock('./actions.ts', () => ({
  canSetGoal: () => true,
  canDesignDeck: () => true,
  setGoalFrom,
  designDeckFrom,
}));
vi.mock('./gimmick-actions.ts', async () => {
  const { signal } = await import('@preact/signals');
  return { gimmickEdits: signal({ value: { edits: {}, added: [] } }) };
});
vi.mock('@uma/feature-collection/selectors', () => ({
  ownership: { hasCard: () => false, hasSupport: () => false, supportLB: () => null },
}));
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null) };
});
vi.mock('@uma/feature-shell/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { includeUnreleased: signal(true), krDates: (d: unknown) => d };
});

const { default: GuidesPage } = await import('./GuidesPage.tsx');
const show = (subpath: string, query = '') =>
  render(<GuidesPage subpath={subpath} query={new URLSearchParams(query)} />);

/** 첫 렌더 뒤의 effect(주소의 open 반영)까지 끝나기를 기다린다. 그 전에 누르면 effect가 되돌린다 */
const settled = () => new Promise((r) => setTimeout(r, 100));

describe('공략 화면(GDE-01·02)', () => {
  beforeEach(() => {
    loadGuidesData.mockResolvedValue({ guides, competitions: competitions.items, catalog });
    loadScenarioData.mockResolvedValue({ scenarios: scenarios.items, gimmicks: gimmicks.items });
    loadGuideProfile.mockImplementation(realProfile);
    setGoalFrom.mockResolvedValue(true);
    designDeckFrom.mockResolvedValue(true);
  });
  afterEach(cleanup);

  it('주자 공략은 카드, 공통 공략은 행으로 보이고 검색·각질로 거른다', async () => {
    show('cm39');
    const list = await screen.findByTestId('guide-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getAllByText('미보유')).toHaveLength(3);
    expect(screen.getByText('도주 공통')).toBeTruthy();
    const links = screen.getByRole('region', { name: '참고 자료' });
    fireEvent.click(within(links).getByRole('button', { name: /^참고 자료/ }));
    expect(within(links).getAllByRole('link')).toHaveLength(9);
    expect(within(links).getByRole('button').textContent).toContain('9개');
    fireEvent.click(screen.getByRole('radio', { name: '추입' }));
    expect(screen.queryByText('도주 공통')).toBeNull();
    expect(screen.getByText('추입 공통')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('주자, 스킬 검색'), { target: { value: '없는말' } });
    await waitFor(() => expect(screen.getByText('일치하는 공략이 없어요')).toBeTruthy());
  });

  it('필수 스킬도 편성도 없는 공략은 0·없음을 적지 않고 이름만 보인다(C5)', async () => {
    show('cm39');
    await screen.findByTestId('guide-list');
    const row = (name: string) => screen.getByText(name).closest('button')!.textContent;
    expect(row('추입 공통')).toBe('추입 공통');
    expect(row('도주 공통')).toBe('도주 공통 필수 스킬 5개');
    expect(row('선행 공통')).toBe('선행 공통 편성 4개');
    fireEvent.click(screen.getByRole('radio', { name: '추입' }));
    await waitFor(() => expect(screen.queryByText('도주 공통')).toBeNull());
    expect(row('추입 공통')).toBe('추입 공통');
    fireEvent.click(screen.getByText('추입 공통'));
    expect(await screen.findByTestId('guide-priority')).toBeTruthy();
  });

  it('주소의 open으로 상세를 열고, 닫고, 같은 카드를 다시 누르면 닫힌다', async () => {
    show('cm39', 'open=cm39/campaign:113301');
    const detail = await screen.findByTestId('guide-detail');
    expect(within(detail).getAllByTestId('guide-preset').length).toBeGreaterThan(0);
    await settled();
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByTestId('guide-detail')).toBeNull());
    const card = within(screen.getByTestId('guide-list')).getAllByRole('button')[0]!;
    fireEvent.click(card);
    expect(await screen.findByTestId('guide-detail')).toBeTruthy();
    fireEvent.click(card);
    await waitFor(() => expect(screen.queryByTestId('guide-detail')).toBeNull());
  });

  it('고른 편성으로 덱 설계를 보내고, 다른 공략을 열면 첫 편성으로 돌아간다', async () => {
    const id = 'cm39/campaign:113301';
    show('cm39', `open=${id}`);
    const presets = await screen.findAllByTestId('guide-preset');
    await settled();
    fireEvent.click(within(presets[1]!).getAllByRole('button')[0]!);
    fireEvent.click(screen.getByRole('button', { name: '덱 짜기' }));
    await waitFor(() => expect(designDeckFrom).toHaveBeenCalledOnce());
    const [item, preset, name, fallback] = designDeckFrom.mock.calls[0]!;
    expect(item.id).toBe(id);
    expect(preset).toBe(item.presets[1]);
    expect(name.endsWith(catalog.card('113301')!.display.name)).toBe(true);
    expect(fallback).toBeNull();
    const other = catalog.card('100202')!.display.name;
    fireEvent.click(within(screen.getByTestId('guide-list')).getAllByRole('button')[0]!);
    await screen.findByRole('dialog', { name: new RegExp(`^${other}`) });
    fireEvent.click(screen.getByRole('button', { name: '덱 짜기' }));
    await waitFor(() => expect(designDeckFrom).toHaveBeenCalledTimes(2));
    const [nextItem, nextPreset] = designDeckFrom.mock.calls[1]!;
    expect(nextItem.id).toBe('cm39/campaign:100202');
    expect(nextPreset).toBe(nextItem.presets[0]);
    await waitFor(() => {
      const goal = screen.getByRole('button', { name: '이 공략으로 정하기' }) as HTMLButtonElement;
      expect(goal.disabled).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: '이 공략으로 정하기' }));
    await waitFor(() => expect(setGoalFrom).toHaveBeenCalledOnce());
    expect(setGoalFrom.mock.calls[0]![0].id).toBe('cm39/campaign:100202');
  });

  it('주자가 없는 공략은 목표 주자가 없으면 덱 설계를 막는다', async () => {
    show('cm39', 'open=cm39/campaign:group-closer');
    await screen.findByTestId('guide-detail');
    const button = screen.getAllByRole('button', { name: '덱 짜기' })[0] as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('분류·데이터에 없는 스킬과 목표 버튼의 설명을 글자와 도움말로 읽을 수 있다(D63: 폰은 title을 못 읽음)', async () => {
    const example = structuredClone(guides);
    const closer = example.flatMap((g) => g.groups).find((g) => g.id === 'closer')!;
    closer.required = [
      { id: null, name: '힐 스킬', category: 'heal' },
      { id: null, name: '없는 스킬' },
    ] as typeof closer.required;
    loadGuidesData.mockResolvedValue({
      guides: example,
      competitions: competitions.items,
      catalog,
    });
    show('cm39', 'open=cm39/campaign:group-closer');
    const list = within(await screen.findByRole('region', { name: '필수 스킬' }));
    const row = (name: string) => list.getByText(name).closest('li')!.textContent;
    expect(row('힐 스킬')).toBe('힐 스킬목표에 맞는 스킬로 바꿔 넣어요');
    expect(row('없는 스킬')).toBe('없는 스킬앱에 아직 없는 스킬이에요');
    fireEvent.click(screen.getByRole('button', { name: '이 공략으로 정하기 도움말' }));
    const help = await screen.findByRole('tooltip');
    expect(help.textContent).toContain(
      '이 대회와 각질로 목표를 바꾸고, 이 공략과 필수 스킬을 넣어요',
    );
    expect(screen.getByRole('dialog').querySelector('[title*="요"]')).toBeNull();
    expect(setGoalFrom).not.toHaveBeenCalled();
  });

  it('스킬마다 이유 한 줄, 공략마다 근거 한 줄을 보인다(GDE-05)', async () => {
    show('cm40', 'open=cm40/campaign:109701');
    const required = within(await screen.findByRole('region', { name: '필수 스킬' }));
    await waitFor(() =>
      expect(required.getByText('충동').closest('li')!.textContent).toBe(
        '충동공략 2위예요. 이 주자의 고유와 진화 스킬이 발동하려면 필요해요',
      ),
    );
    expect(screen.getByTestId('guide-evidence').textContent).toBe(
      '참고 자료 9개, 일본 서버 기준, 2026-12-23 확인',
    );
    // 날짜는 한 덩어리로 줄을 바꾼다(D478)
    expect(screen.getByText('2026-12-23 확인').className).toBe('guides-date');
    // 우선순위는 앞 5개만 펼치고, 번호가 이미 순위라 이유에서 되풀이하지 않는다
    const priority = within(screen.getByRole('region', { name: '스킬 우선순위' }));
    expect(priority.getAllByRole('listitem')).toHaveLength(5);
    expect(priority.queryByText(/공략 \d+위/)).toBeNull();
    fireEvent.click(priority.getByRole('button', { name: '나머지 78개' }));
    await waitFor(() => expect(priority.getAllByRole('listitem')).toHaveLength(83));
    expect(priority.getAllByRole('list')[1]!.getAttribute('start')).toBe('6');
  });

  it('계산을 못 읽어도 공략과 순위는 보인다', async () => {
    loadGuideProfile.mockRejectedValue(new Error('끊김'));
    show('cm40', 'open=cm40/campaign:109701');
    const required = within(await screen.findByRole('region', { name: '필수 스킬' }));
    expect(required.getByText('충동').closest('li')!.textContent).toBe('충동공략 2위예요');
  });

  it('공략의 추천이 앱의 판정과 어긋나면 알리고, 빼지는 않는다', async () => {
    const example = structuredClone(guides);
    const bannedSkill = skills.find((s) => s.name === '혜안')!;
    const closer = example.flatMap((g) => g.groups).find((g) => g.id === 'closer')!;
    // 금지 스킬, 장거리 전용 스킬(2200m는 중거리), 정상 스킬. 접힌 줄에도 하나 둔다
    const long = skills.find((s) => s.name === '장거리 직선○')!;
    const refs = [bannedSkill, long].map((s) => ({ id: s.id, name: s.name }));
    closer.recommended = [...refs, ...closer.priority.slice(0, 6), refs[1]!];
    loadGuidesData.mockResolvedValue({
      guides: example,
      competitions: competitions.items,
      catalog,
    });
    show('cm39', 'open=cm39/campaign:group-closer');
    const list = within(await screen.findByRole('region', { name: '추천 스킬' }));
    expect(await list.findByText('대회 금지 스킬')).toBeTruthy();
    expect(list.getAllByText('대회 조건과 안 맞음')).toHaveLength(1);
    expect(list.getByText(bannedSkill.name)).toBeTruthy();
    expect(list.getByRole('button', { name: '나머지 4개, 어긋남 1개' })).toBeTruthy();
  });

  it.each([
    ['cm39', loadGuidesData, 'guide-list'],
    ['scenario/mujinto', loadScenarioData, 'gimmick-list'],
  ])('%s: 읽지 못하면 알리고 다시 시도하면 보인다', async (path, load, testId) => {
    load.mockRejectedValueOnce(new Error('끊김'));
    show(path);
    expect(await screen.findByText('공략을 불러오지 못했어요')).toBeTruthy();
    expect(screen.getByRole('tablist')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByTestId(testId)).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
