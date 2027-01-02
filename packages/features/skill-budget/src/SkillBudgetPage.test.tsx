// @vitest-environment jsdom
/**
 * 스킬 구입 화면의 지금 동작을 고정한다(요약·추천·후보 표·상세·더 보기·불러오기 실패).
 * 상태는 실제 `state.ts`를 쓰고, 데이터 로더와 현재 목표만 합성 값으로 바꿔 넣는다.
 */
import type { ComponentType } from 'preact';
import type { Signal } from '@preact/signals';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as DataNs from '@uma/data';
import type { Platform } from '@uma/platform';
import { initRuntime, intents } from '@uma/runtime';
import type { FeaturePageProps, IntentPayload, TrainingBudgetSnapshot } from '@uma/schema';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import {
  createMemoryBackend,
  createStorage,
  defineStore,
  type SingleStore,
  type StorageBackend,
} from '@uma/storage';
import * as ui from '@uma/ui';
import { m } from './messages.ts';
import type * as StateNs from './state.ts';
import { budgetStore, type BudgetBase, type BudgetState, type StoredRow } from './store.ts';
import { V1_STATE, type V1State } from './v1-schema.fixture.ts';

const h = vi.hoisted(() => ({ failLoads: 0, loads: 0, guides: 0 }));

vi.mock('@uma/data', async (orig) => {
  const skill = (id: string, name: string, cost: number, o: object = {}) => ({
    id,
    name,
    localized: true,
    rarity: 1,
    category: null,
    inherited: false,
    passive: false,
    factorEligible: true,
    cost,
    versions: [],
    parents: [],
    conditionGroups: [],
    hintSupports: [],
    eventSupports: [],
    ...o,
  });
  const files = {
    skillIndex: {
      items: [
        skill('101', '코너 회복', 170),
        skill('102', '직선 가속', 160),
        skill('103', '금색 스킬', 240, { rarity: 2 }),
        skill('104', '페이스 업', 110, { passive: true }),
        skill('105', '포지션 센스', 120),
        skill('106', '비 오는 날', 90),
        skill('108', '해방한 정념', 200, { rarity: 2, versions: ['109'] }),
        skill('109', '간절한 마음', 200, { versions: ['108'] }),
        // 자료에 비용이 없는 계승 스킬(D189)
        { ...skill('107', '새 계승 스킬', 0, { inherited: true }), cost: null },
      ],
    },
    skillDetails: {
      items: ['101', '102', '103', '104', '105', '106', '107', '108', '109'].map((id) => ({
        id,
        nameJa: null,
        description: `설명 ${id}`,
        groups: [],
      })),
    },
  };
  return {
    ...(await orig<typeof DataNs>()),
    createDataClient: () => ({
      load: async (name: keyof typeof files) => {
        h.loads++;
        if (h.failLoads > 0) {
          h.failLoads--;
          throw new Error('끊김');
        }
        return files[name];
      },
      guides: async () => {
        h.guides++;
        throw new Error('공략 없음');
      },
    }),
  };
});
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalProfileStatus: signal('none') };
});

const val = (skillId: string, o: Partial<SkillValuation>) => ({
  skillId,
  suitable: true,
  category: 'speed',
  lateAccel: false,
  recoveryPct: 0,
  recoveryTiming: null,
  value: 1,
  confidence: 'measured',
  weight: 1,
  score: 1,
  grade: 'nice',
  reasons: [],
  ...o,
});
const skills = [
  val('101', { category: 'recovery', recoveryPct: 3, recoveryTiming: 'before', score: 0.4 }),
  val('102', { category: 'acceleration', lateAccel: true, score: 0.6, grade: 'core' }),
  val('103', { score: 1.25, grade: 'required' }),
  val('104', { score: 2 }),
  val('106', { suitable: false }),
];
const profile = {
  goal: { id: 'g1', name: '시험 목표', pace: '3' },
  valuator: { measured: true },
  skills,
  index: Object.fromEntries(skills.map((s, i) => [s.skillId, i])),
  balance: [
    { kind: 'recovery', id: 'recovery', enabled: true, minPct: 5 },
    { kind: 'acceleration', id: 'acceleration', enabled: true, minCount: 1 },
  ],
} as unknown as GoalProfile;

const row = (skillId: string | null, name: string, o: Partial<StoredRow> = {}): StoredRow => ({
  key: `k-${name}`,
  skillId,
  name,
  options: skillId ? [skillId] : [],
  hintLv: 0,
  cost: null,
  screenCost: null,
  reviewed: true,
  owned: false,
  required: false,
  source: 'manual',
  raw: '',
  ...o,
});
const ROWS = [
  row('101', '코너 회복', { hintLv: 1 }),
  row('102', '직선 가속'),
  row('103', '금색 스킬', { required: true }),
  row('104', '페이스 업'),
  row('105', '포지션 센스', { hintLv: null, owned: true }),
  row('106', '비 오는 날', { screenCost: 80, cost: 80, raw: '비 오는 날 80' }),
  row(null, '모르는 이름', { reviewed: false, options: ['101', '102'] }),
];

const files = { save: vi.fn(), open: vi.fn() };
const spyToasts = () => ({
  success: vi.spyOn(ui.toast, 'success'),
  error: vi.spyOn(ui.toast, 'error'),
});
let toasts: ReturnType<typeof spyToasts>;

let S: typeof StateNs;
let shared: StorageBackend;
/** 같은 저장소를 쓰는 다른 탭의 구입장 */
let otherTab: () => Promise<SingleStore<BudgetBase>>;
/** B19 앞 버전의 탭: 그때의 형식으로 읽고 쓴다 */
let oldTab: () => Promise<SingleStore<V1State>>;
let goal: { profile: Signal<GoalProfile | null>; status: Signal<string> };
let Page: ComponentType<FeaturePageProps>;
const show = () => render(<Page {...({} as FeaturePageProps)} />);
/** 데이터를 다 읽어 설정이 보일 때까지 */
const ready = async () => {
  const r = show();
  await screen.findByRole('textbox', { name: m.settings.points });
  return r;
};
const btn = (name: string | RegExp) => screen.getByRole('button', { name });
/** 본문 셀 글자. 첫 칸은 폰에서만 보이는 둘째 줄까지 들어 있어 이름만 비교한다 */
/** 화면의 제목(줄바꿈은 빈칸으로) */
const title = () => screen.getByRole('heading', { level: 1 }).textContent!.replace('\n', ' ');
const cells = (table: HTMLElement, names: readonly string[]) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((r) => {
      const [first, ...rest] = [...r.children].map((c) => c.textContent ?? '');
      return [names.find((x) => first!.startsWith(x)), ...rest];
    });
const NAMES = ['코너 회복', '직선 가속', '금색 스킬', '페이스 업', '포지션 센스'].concat(
  '비 오는 날',
  '모르는 이름',
);
const stored = (name: string) => S.budgetState.value.value.rows.find((r) => r.name === name)!;
const setState = (patch: Partial<(typeof S.budgetState.value)['value']>) =>
  S.budgetState.update((s) => ({
    ...s,
    points: 700,
    discount: 0,
    balance: true,
    rows: ROWS,
    pointsLocked: undefined,
    discountByUser: undefined,
    link: undefined,
    removed: undefined,
    plans: undefined,
    ...patch,
  }));
const pick = async (name: string) => {
  const box = screen.getByRole('combobox', { name: m.candidates.addLabel });
  fireEvent.focusIn(box);
  fireEvent.input(box, { target: { value: name } });
  fireEvent.click(await screen.findByRole('option', { name }));
};
const openRow = (name: string) => {
  fireEvent.click(
    btn(`${m.candidates.title} ${m.candidates.count(S.budgetState.value.value.rows.length)}`),
  );
  const table = screen.getByRole('table', { name: m.candidates.caption });
  fireEvent.click(within(table).getByText(name, { exact: false }));
  return screen.getByRole('dialog');
};

beforeAll(async () => {
  const backend = createMemoryBackend();
  shared = backend;
  const storage = createStorage(backend);
  initRuntime({
    storage,
    platform: {
      kind: 'web',
      capabilities: new Set(),
      has: () => false,
      info: { appVersion: '0', os: 'test' },
      files,
    } as unknown as Platform,
  });
  const feature = (await import('./index.ts')).default;
  await storage.register(feature.storage!);
  S = await import('./state.ts');
  otherTab = async () => {
    const other = createStorage(backend);
    await other.register(feature.storage!);
    return other.single(budgetStore);
  };
  oldTab = async () => {
    const def = defineStore<V1State>({
      name: 'skill-budget.state',
      version: 1,
      schema: V1_STATE,
      defaults: () => ({ points: 0, discount: 0, balance: true, rows: [] }),
    });
    const other = createStorage(backend);
    await other.register([def]);
    return other.single(def);
  };
  const selectors = await import('@uma/feature-goal/selectors');
  goal = {
    profile: selectors.activeGoalProfile as Signal<GoalProfile | null>,
    status: selectors.goalProfileStatus as Signal<string>,
  };
  Page = (await import('./SkillBudgetPage.tsx')).default;
});
beforeEach(async () => {
  toasts = spyToasts();
  goal.profile.value = profile;
  goal.status.value = 'ready';
  await setState({});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('스킬 구입 화면', () => {
  // 데이터는 한 번 읽으면 캐시되므로 실패 경우를 맨 먼저 본다
  it('불러오기에 실패하면 [다시 시도], 누르면 데이터와 공략을 다시 읽는다', async () => {
    h.failLoads = 2;
    show();
    fireEvent.click(await screen.findByRole('button', { name: m.retry }));
    expect(screen.queryByText(m.loadFailed)).toBeNull();
    await screen.findByRole('textbox', { name: m.settings.points });
    expect(h.loads).toBe(4);
    expect(h.guides).toBeGreaterThanOrEqual(2);
  });

  it('정한 목표는 계산 근거에 있고, 목표가 없으면 정하러 가는 행이 보인다. 계산 중이면 제목이 말한다', async () => {
    await ready();
    const goalRow = () => screen.queryByRole('link', { name: new RegExp(m.goal.set) });
    expect(goalRow()).toBeNull();
    fireEvent.click(btn(m.basis.title));
    expect(screen.getByText('목표: 시험 목표, 선입')).toBeTruthy();
    expect(screen.getByText(m.basis.valuator(true), { exact: false })).toBeTruthy();
    goal.status.value = 'loading';
    await waitFor(() => expect(title()).toBe(m.headline.working));
    goal.status.value = 'none';
    goal.profile.value = null;
    await waitFor(() => expect(goalRow()?.getAttribute('href')).toBe('#/goal'));
    expect(goalRow()!.textContent).toContain(m.goal.noneHint);
  });

  it('요약과 추천 목록: 필수 → 균형 → 가치, 채운 균형은 배지·못 채운 균형은 알림', async () => {
    await ready();
    expect(title()).toBe('700 Pt로 스킬 4개를 사면 돼요');
    expect(screen.getByText('663 Pt를 쓰고 37 Pt가 남아요')).toBeTruthy();
    const balance = screen.getByTestId('spb-balance');
    // 실제값과 필요값은 글자로 보인다(폰에서는 title을 볼 수 없다)
    expect(within(balance).getByText('종반 가속 충족 1개 (필요 1개)')).toBeTruthy();
    expect(balance.querySelector('[title]')).toBeNull();
    expect(within(balance).getByText(m.balance.short('recovery', 1))).toBeTruthy();
    expect(cells(screen.getByRole('table', { name: m.result.caption }), NAMES)).toEqual([
      ['금색 스킬', '우선 구매', '필수', '240', '1.25'],
      ['코너 회복', '균형: 회복', '있으면 좋음', '153', '0.40'],
      ['직선 가속', '균형: 가속', '핵심', '160', '0.60'],
      ['페이스 업', '가치', '있으면 좋음', '110', '2.00'],
    ]);
  });

  it('회복을 채우면 배지에 실제값과 필요값(%)을 적는다', async () => {
    const [recovery, ...others] = profile.balance;
    goal.profile.value = {
      ...profile,
      balance: [{ ...recovery, minPct: 2.5 }, ...others],
    } as GoalProfile;
    await ready();
    const balance = screen.getByTestId('spb-balance');
    expect(within(balance).getByText('회복 충족 3% (필요 2.5%)')).toBeTruthy();
    expect(within(balance).queryByText(m.balance.short('recovery', 1))).toBeNull();
  });

  it('필수 비용이 보유 Pt를 넘으면 오류 한 줄', async () => {
    await setState({ points: 100 });
    await ready();
    expect(screen.getByRole('alert').textContent).toBe(
      m.error({
        code: 'required-over',
        required: 240,
        points: 100,
        short: 140,
        least: 140,
        unsure: false,
      }),
    );
    expect(screen.queryByTestId('spb-balance')).toBeNull();
  });

  it('확인 전인 자동 우선 구매는 추천을 막지 않고 알린다. 직접 정한 것은 오류로 알린다(D191)', async () => {
    const gold = row('103', '금색 스킬', { required: true, reviewed: false });
    await setState({ rows: [ROWS[0]!, ROWS[1]!, gold] });
    await ready();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(m.held(['금색 스킬']))).toBeTruthy();
    const table = screen.getByRole('table', { name: m.result.caption });
    expect(cells(table, NAMES).map((r) => r[0])).toEqual(['코너 회복', '직선 가속']);
    await setState({ rows: [ROWS[0]!, { ...gold, requiredByUser: true }] });
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        m.error({ code: 'required-invalid', id: '103', name: '금색 스킬', reason: 'unreviewed' }),
      ),
    );
  });

  it('큰 버튼은 하나: 후보가 없으면 가져오기, 확인할 스킬이 있으면 차례로 연다', async () => {
    await setState({ rows: [] });
    const { container } = await ready();
    const big = () => [...container.querySelectorAll('.uma-btn--lg')].map((b) => b.textContent);
    expect(title()).toBe(m.headline.empty.replace('\n', ' '));
    expect(big()).toEqual([m.import.title]);

    const unread = (r: StoredRow): StoredRow => ({ ...r, reviewed: false });
    await setState({ rows: [unread(ROWS[0]!), unread(ROWS[1]!)] });
    await waitFor(() => expect(title()).toBe(m.headline.check.replace('\n', ' ')));
    expect(big()).toEqual([m.check(2)]);
    for (const name of ['코너 회복', '직선 가속']) {
      fireEvent.click(container.querySelector('.uma-btn--lg')!);
      const d = screen.getByRole('dialog', { name });
      fireEvent.click(within(d).getByRole('checkbox', { name: m.detail.reviewed }));
      await waitFor(() => expect(stored(name).reviewed).toBe(true));
    }
    await waitFor(() => expect(big()).toEqual([]));
    expect(title()).toBe('700 Pt로 스킬 2개를 사면 돼요');
  });

  it('설정: 보유 Pt·할인·균형을 저장한다', async () => {
    await ready();
    const points = screen.getByRole('textbox', { name: m.settings.points }) as HTMLInputElement;
    fireEvent.input(points, { target: { value: '1200' } });
    await waitFor(() => expect(S.budgetState.value.value.points).toBe(1200));
    await waitFor(() => expect(points.value).toBe('1,200'));
    fireEvent.input(points, { target: { value: '12x' } });
    fireEvent.focusOut(points);
    await waitFor(() => expect(points.value).toBe('1,200'));
    const conditions = btn(`${m.settings.title} 할인 없음`);
    fireEvent.click(conditions);
    fireEvent.click(screen.getByRole('radio', { name: '수완가 10%' }));
    await waitFor(() => expect(S.budgetState.value.value.discount).toBe(10));
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(S.budgetState.value.value.balance).toBe(false));
    // 접어도 지금 조건이 보인다
    fireEvent.click(conditions);
    expect(conditions.textContent).toContain('할인 수완가 10%, 균형 끔');
  });

  it('보유 Pt를 비우면 모르는 것으로 두고, 비운 동안에도 벗어나도 0을 채우지 않는다(D140, B19)', async () => {
    await setState({ points: 1000, rows: [ROWS[0]!, ROWS[1]!] });
    await ready();
    const points = screen.getByRole('textbox', { name: m.settings.points }) as HTMLInputElement;
    for (const text of ['100', '10', '1', '']) {
      fireEvent.input(points, { target: { value: text } });
      await waitFor(() => expect(S.budgetState.value.value.points).toBe(Number(text)));
    }
    expect(points.value).toBe('');
    expect(title()).toBe(m.headline.points.replace('\n', ' '));
    // 이어서 적으면 앞에 0이 붙지 않는다
    fireEvent.input(points, { target: { value: '5' } });
    await waitFor(() => expect(S.budgetState.value.value.points).toBe(5));
    fireEvent.input(points, { target: { value: '' } });
    await waitFor(() => expect(S.budgetState.value.value.points).toBe(0));
    fireEvent.focusOut(points);
    expect(points.value).toBe('');
    // 0을 적으면 정말 0 Pt다
    fireEvent.input(points, { target: { value: '0' } });
    await waitFor(() => expect(title()).toBe(m.headline.more(153).replace('\n', ' ')));
    fireEvent.focusOut(points);
    expect(points.value).toBe('0');
  });

  it('전체 후보: 제외 목록과 표(효율 큰 순)', async () => {
    const { container } = await ready();
    fireEvent.click(btn(`${m.candidates.title} 7개`));
    expect(screen.getByText(m.candidates.excluded(2))).toBeTruthy();
    expect(
      [...container.querySelectorAll(`ul[aria-label="${m.basis.excluded}"] li`)].map(
        (x) => x.textContent,
      ),
    ).toEqual(['조건 불일치: 비 오는 날', '스킬 선택 필요: 모르는 이름']);
    const rows = cells(screen.getByRole('table', { name: m.candidates.caption }), NAMES);
    expect(rows).toEqual([
      ['페이스 업', '', 'Lv0', '110', '2.00', '1.82'],
      ['금색 스킬', '우선 구매', 'Lv0', '240', '1.25', '0.52'],
      ['직선 가속', '', 'Lv0', '160', '0.60', '0.38'],
      ['코너 회복', '', 'Lv1', '153', '0.40', '0.26'],
      ['포지션 센스', '습득', '—', '—', '—', '—'],
      ['비 오는 날', '조건 불일치', 'Lv0', '80', '—', '—'],
      ['모르는 이름', '스킬 선택 필요', 'Lv0', '—', '—', '—'],
    ]);
  });

  it('계산 근거: 목표가 없으면 문구가 바뀐다', async () => {
    await ready();
    fireEvent.click(btn(m.basis.title));
    expect(screen.getByText(m.basis.order(true, false))).toBeTruthy();
    goal.profile.value = null;
    await waitFor(() => expect(screen.getByText(m.basis.noGoal)).toBeTruthy());
    expect(screen.getByText(m.basis.order(false, false))).toBeTruthy();
  });

  it('스킬 추가: 이미 있으면 알리고, 없으면 확인된 Lv0 행으로 넣는다', async () => {
    await setState({ rows: [ROWS[0]!] });
    await ready();
    await pick('코너 회복');
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(m.candidates.duplicate));
    await pick('금색 스킬');
    await waitFor(() =>
      expect(toasts.success).toHaveBeenCalledWith(m.candidates.added('금색 스킬')),
    );
    expect(stored('금색 스킬')).toMatchObject({ hintLv: 0, reviewed: true, required: true });
  });

  it('스킬 추가: 다른 탭이 그사이 고친 값을 덮지 않는다', async () => {
    await setState({ rows: [ROWS[0]!], points: 700 });
    await ready();
    const tab = await otherTab();
    await tab.set({ ...(await tab.get()), points: 900, rows: [ROWS[0]!, ROWS[3]!] });
    expect(S.budgetState.value.value.points).toBe(700); // 이 화면은 아직 모른다
    await pick('금색 스킬');
    await waitFor(() =>
      expect(toasts.success).toHaveBeenCalledWith(m.candidates.added('금색 스킬')),
    );
    const names = (s: BudgetState) => s.rows.map((r) => r.name);
    const saved = await tab.get();
    expect(saved.points).toBe(900);
    expect(names(saved)).toEqual(['코너 회복', '페이스 업', '금색 스킬']);
    expect(S.budgetState.value.value).toEqual(saved);
  });

  it('스킬 추가: 다른 탭이 같은 스킬을 먼저 넣었으면 두 번 넣지 않고 이미 있다고 알린다', async () => {
    await setState({ rows: [ROWS[0]!] });
    await ready();
    const tab = await otherTab();
    await tab.set({ ...(await tab.get()), rows: [ROWS[0]!, ROWS[3]!] });
    await pick('페이스 업');
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(m.candidates.duplicate));
    expect(toasts.success).not.toHaveBeenCalled();
    expect((await tab.get()).rows.map((r) => r.key)).toEqual([ROWS[0]!.key, ROWS[3]!.key]);
  });

  it('자료에 비용이 없는 계승 스킬도 고를 수 있고, 비용을 넣으면 계산한다(D253)', async () => {
    await setState({ rows: [] });
    await ready();
    const box = screen.getByRole('combobox', { name: m.candidates.addLabel });
    fireEvent.focusIn(box);
    fireEvent.input(box, { target: { value: '새 계승' } });
    fireEvent.click(await screen.findByRole('option', { name: '새 계승 스킬' }));
    await waitFor(() => expect(stored('새 계승 스킬')).toMatchObject({ cost: null }));
    expect(await screen.findByRole('button', { name: m.check(1) })).toBeTruthy();
    const d = openRow('새 계승 스킬');
    fireEvent.input(within(d).getByRole('spinbutton'), { target: { value: '180' } });
    await waitFor(() => expect(screen.queryByRole('button', { name: m.check(1) })).toBeNull());
  });

  it('초기화: 확인을 받고 후보와 Pt를 비운다', async () => {
    await ready();
    fireEvent.click(btn(m.more));
    fireEvent.click(screen.getByRole('menuitem', { name: m.reset }));
    const dialog = screen.getByRole('dialog', { name: m.reset });
    expect(dialog.textContent).toContain(m.resetConfirm);
    fireEvent.click(within(dialog).getByRole('button', { name: m.reset }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(m.resetDone));
    expect(S.budgetState.value.value).toMatchObject({ points: 0, rows: [] });
    expect(title()).toBe(m.headline.empty.replace('\n', ' '));
  });

  it('백업 저장·불러오기', async () => {
    await ready();
    files.save.mockResolvedValue({ saved: true });
    fireEvent.click(btn(m.more));
    fireEvent.click(screen.getByRole('menuitem', { name: m.backup.export }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(m.backup.exported));
    expect(files.save.mock.calls[0]![0]).toMatchObject({
      suggestedName: '인자공방-스킬구입장.json',
    });

    const { toBackupJson } = await import('./model.ts');
    const backup = toBackupJson({ ...S.budgetState.value.value, points: 321 });
    files.open.mockResolvedValueOnce([{ text: async () => '{' }]);
    fireEvent.click(btn(m.more));
    fireEvent.click(screen.getByRole('menuitem', { name: m.backup.import }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(m.backup.errors.json));
    files.open.mockResolvedValueOnce([{ text: async () => backup }]);
    fireEvent.click(btn(m.more));
    fireEvent.click(screen.getByRole('menuitem', { name: m.backup.import }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(m.backup.restored));
    expect(S.budgetState.value.value.points).toBe(321);
  });
});

describe('목표 주자의 고유·진화가 요구하는 스킬(D122)', () => {
  beforeEach(async () => {
    const need = val('105', {
      score: 0,
      reasons: [{ code: 'runner-trigger', skillIds: ['9'], kinds: ['unique', 'evolution'] }],
    });
    goal.profile.value = {
      ...profile,
      skills: [...profile.skills, need],
      index: { ...profile.index, '105': profile.skills.length },
    } as unknown as GoalProfile;
    await setState({ rows: [ROWS[0]!, ROWS[1]!, row('105', '포지션 센스')], points: 300 });
  });

  it('점수가 0이어도 우선 구매로 추천하고 이유를 보인다. 끄면 끈 대로 둔다', async () => {
    await ready();
    const picks = () => cells(screen.getByRole('table', { name: m.result.caption }), NAMES);
    expect(picks()[0]).toEqual([
      '포지션 센스',
      '우선 구매: 고유와 진화 발동',
      '있으면 좋음',
      '120',
      '0.00',
    ]);
    const d = openRow('포지션 센스');
    expect(
      within(d).getByText('육성할 우마무스메의 고유와 진화 스킬이 발동하려면 필요해요'),
    ).toBeTruthy();
    const required = within(d).getByRole('checkbox', { name: m.detail.required });
    expect((required as HTMLInputElement).checked).toBe(true);
    // 저장된 행은 그대로라 목표를 바꾸면 우선 구매도 사라진다
    expect(stored('포지션 센스').required).toBe(false);
    fireEvent.click(required);
    await waitFor(() => expect(picks().map((r) => r[0])).not.toContain('포지션 센스'));
    expect(stored('포지션 센스')).toMatchObject({ required: false, requiredByUser: true });
  });
});

describe('후보 상세', () => {
  it('분류·설명·가치·비용 대조·원문을 보인다', async () => {
    await ready();
    const d = openRow('비 오는 날');
    await within(d).findByText('설명 106');
    expect(within(d).getByText(m.classes.normal)).toBeTruthy();
    expect(within(d).getByText(m.reasons.unsuitable)).toBeTruthy();
    expect(within(d).getByText('계산 90 Pt')).toBeTruthy();
    expect(within(d).getByText('화면 80 Pt')).toBeTruthy();
    expect(within(d).getByText(m.cost.mismatch)).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: m.detail.raw }));
    expect(within(d).getByText('비 오는 날 80')).toBeTruthy();
  });

  it('힌트·총비용·표시를 고친다(비용은 0~20,000 정수, 비우면 자동)', async () => {
    await ready();
    const d = openRow('직선 가속');
    fireEvent.change(within(d).getByRole('combobox', { name: m.detail.hintLv }), {
      target: { value: '3' },
    });
    await waitFor(() => expect(stored('직선 가속').hintLv).toBe(3));
    const cost = within(d).getByRole('spinbutton') as HTMLInputElement;
    expect(cost.placeholder).toBe('112');
    for (const [text, want] of [
      ['150', 150],
      ['99999', 20000],
      ['1.5', null],
      ['-3', 0],
      ['', null],
    ] as const) {
      fireEvent.input(cost, { target: { value: text } });
      await waitFor(() => expect(stored('직선 가속').cost).toBe(want));
    }
    fireEvent.click(within(d).getByRole('checkbox', { name: m.detail.reviewed }));
    fireEvent.click(within(d).getByRole('checkbox', { name: m.detail.required }));
    fireEvent.click(within(d).getByRole('checkbox', { name: m.detail.owned }));
    await waitFor(() =>
      expect(stored('직선 가속')).toMatchObject({ reviewed: false, required: true, owned: true }),
    );
  });

  it('이름이 미정이면 후보 안에서 스킬을 고른다', async () => {
    await ready();
    const d = openRow('모르는 이름');
    const options = within(within(d).getByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['코너 회복', '직선 가속']);
    fireEvent.click(options[1]!);
    await waitFor(() =>
      expect(S.budgetState.value.value.rows.find((r) => r.key === 'k-모르는 이름')).toMatchObject({
        skillId: '102',
        name: '직선 가속',
      }),
    );
  });

  it('삭제하면 닫고 행을 뺀다', async () => {
    await ready();
    const d = openRow('페이스 업');
    fireEvent.click(within(d).getByRole('button', { name: m.detail.remove }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith(m.detail.removed));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(stored('페이스 업')).toBeUndefined();
  });
});

describe('육성 연동(B19)', () => {
  const snap = (o: Partial<TrainingBudgetSnapshot> = {}): TrainingBudgetSnapshot => ({
    version: 1,
    activeId: 'run-1',
    generation: 1,
    revision: 1,
    turn: 31,
    observedAt: Date.UTC(2027, 0, 2, 12, 5),
    ptState: 'confirmed',
    points: 500,
    candidatesState: 'ready',
    hints: [
      { skillId: '101', hintLv: 1, screenCost: null },
      { skillId: '102', hintLv: 0, screenCost: 160 },
    ],
    owned: [],
    discount: null,
    ...o,
  });
  let answer: () => Promise<TrainingBudgetSnapshot>;
  let off = () => {};
  let revision = 100;
  /** 시험마다 더 새 답이어야 버려지지 않는다 */
  const say = (o: Partial<TrainingBudgetSnapshot> = {}) => {
    const s = snap({ revision: ++revision, ...o });
    answer = async () => s;
  };
  const back = () => fireEvent(window, new Event('focus'));
  const status = () => screen.getByTestId('spb-sync');
  const points = () => screen.getByRole('textbox', { name: m.settings.points }) as HTMLInputElement;
  beforeEach(async () => {
    off = intents.register('training', { 'training.getBudgetSnapshot': () => answer() });
    await setState({ points: 0, rows: [] });
  });
  afterEach(() => off());

  it('열면 지금 Pt와 받은 힌트가 들어오고, 어느 값인지 적는다', async () => {
    say();
    await ready();
    await waitFor(() => expect(title()).toBe('500 Pt로 스킬 2개를 사면 돼요'));
    await waitFor(() => expect(points().value).toBe('500'));
    expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy();
    expect(within(status()).getByText(m.sync.candidates.ready)).toBeTruthy();
    expect(status().textContent).toContain('31턴');
  });

  it('미연동 · 아직 못 읽음 · 정말 0 Pt · 늦은 값이 모두 다르게 보인다', async () => {
    say({
      activeId: null,
      ptState: 'unlinked',
      points: null,
      hints: [],
      candidatesState: 'unread',
    });
    await ready();
    expect(within(status()).getByText(m.sync.points.unlinked)).toBeTruthy();
    expect(points().value).toBe('');

    say({ ptState: 'pending', points: null, candidatesState: 'partial' });
    back();
    await waitFor(() => expect(within(status()).getByText(m.sync.points.pending)).toBeTruthy());
    expect(within(status()).getByText(m.sync.candidates.partial)).toBeTruthy();
    expect(title()).toBe(m.headline.pending.replace('\n', ' '));
    expect(points().value).toBe('');

    say({ points: 0 });
    back();
    await waitFor(() => expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy());
    await waitFor(() => expect(points().value).toBe('0'));
    expect(title()).toBe(m.headline.more(153).replace('\n', ' '));

    say({ ptState: 'stale', points: 305 });
    back();
    await waitFor(() => expect(within(status()).getByText(m.sync.points.stale)).toBeTruthy());
    await waitFor(() => expect(points().value).toBe('305'));
  });

  it('직접 적은 Pt는 육성이 바꾸지 않고, 육성 값으로 되돌릴 수 있다', async () => {
    say();
    await ready();
    await waitFor(() => expect(points().value).toBe('500'));
    fireEvent.input(points(), { target: { value: '900' } });
    await waitFor(() => expect(within(status()).getByText(m.sync.points.manual)).toBeTruthy());
    say({ points: 620 });
    back();
    const use = await screen.findByRole('button', { name: m.sync.useLinked(620) });
    expect(points().value).toBe('900');
    fireEvent.click(use);
    await waitFor(() => expect(points().value).toBe('620'));
    expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy();
  });

  it('늦게 온 앞의 답은 버린다', async () => {
    say();
    await ready();
    await waitFor(() => expect(points().value).toBe('500'));
    let late!: (s: TrainingBudgetSnapshot) => void;
    const old = snap({ revision: ++revision, points: 111 });
    answer = () => new Promise((r) => (late = r));
    back();
    await waitFor(() => expect(late).toBeTypeOf('function'));
    say({ activeId: 'run-2', generation: 2, points: 222, hints: [] });
    back();
    await waitFor(() => expect(points().value).toBe('222'));
    late(old);
    await new Promise((r) => setTimeout(r, 20));
    expect(points().value).toBe('222');
    expect(S.budgetState.value.value.link?.activeId).toBe('run-2');
  });

  it('앱을 가렸다 돌아오면 다시 읽기 전까지는 늦은 값이다', async () => {
    say({ generation: 3 });
    await ready();
    await waitFor(() => expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy());
    const see = (v: string) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(v as DocumentVisibilityState);
      fireEvent(document, new Event('visibilitychange'));
    };
    see('hidden');
    await waitFor(() => expect(within(status()).getByText(m.sync.points.stale)).toBeTruthy());
    say({ generation: 3, points: 40 });
    see('visible');
    await waitFor(() => expect(points().value).toBe('40'));
    expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy();
  });

  it('육성을 못 읽으면 가진 값을 늦은 값으로 둔다', async () => {
    say({ generation: 4 });
    await ready();
    await waitFor(() => expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy());
    answer = () => Promise.reject(new Error('끊김'));
    back();
    await waitFor(() => expect(within(status()).getByText(m.sync.points.stale)).toBeTruthy());
    expect(points().value).toBe('500');
  });

  it('고친 힌트 Lv은 잠기고, 지운 후보는 다시 들어오지 않는다', async () => {
    say({ generation: 5 });
    await ready();
    await waitFor(() => expect(S.budgetState.value.value.rows).toHaveLength(2));
    const d = openRow('코너 회복');
    fireEvent.change(within(d).getByRole('combobox', { name: m.detail.hintLv }), {
      target: { value: '4' },
    });
    await waitFor(() => expect(stored('코너 회복').locked).toEqual(['hintLv']));
    fireEvent.click(screen.getByText('직선 가속', { selector: '.spb-name' }));
    fireEvent.click(await screen.findByRole('button', { name: m.detail.remove }));
    await waitFor(() => expect(S.budgetState.value.value.rows).toHaveLength(1));
    say({ generation: 5, points: 480 });
    back();
    await waitFor(() => expect(points().value).toBe('480'));
    expect(S.budgetState.value.value.rows).toMatchObject([{ skillId: '101', hintLv: 4 }]);
  });
});

describe('육성 연동 1차 검수', () => {
  const base: TrainingBudgetSnapshot = {
    version: 1,
    activeId: 'run-1',
    generation: 100,
    revision: 1,
    turn: 31,
    observedAt: Date.UTC(2027, 0, 2, 12, 5),
    ptState: 'confirmed',
    points: 500,
    candidatesState: 'ready',
    hints: [
      { skillId: '101', hintLv: 1, screenCost: null },
      { skillId: '102', hintLv: 0, screenCost: 160 },
    ],
    owned: [],
    discount: null,
  };
  let now = base;
  let gen = base.generation;
  let off = () => {};
  const say = (o: Partial<TrainingBudgetSnapshot>) =>
    (now = { ...now, revision: now.revision + 1, ...o });
  const stamp = ({ activeId, generation, revision } = now) => ({
    activeId: activeId!,
    generation,
    revision,
  });
  const send = async (o: Partial<IntentPayload<'skillBudget.importCandidates'>>) => {
    const { handleImport } = await import('./actions.ts');
    return handleImport({ hints: [], open: false, ...o });
  };
  const ids = () => S.budgetState.value.value.rows.map((r) => r.skillId);
  beforeEach(async () => {
    // 시험마다 앞 시험의 어느 답보다 새것이어야 한다
    now = { ...base, generation: (gen += 10) };
    off = intents.register('training', { 'training.getBudgetSnapshot': async () => now });
    await setState({ points: 0, rows: [] });
  });
  afterEach(() => off());

  it('지운 후보는 [추천 받기]로도 돌아오지 않는다', async () => {
    const hints = now.hints.map(({ skillId, hintLv }) => ({ skillId, hintLv }));
    await send({ hints, from: stamp() });
    expect(ids()).toEqual(['101', '102']);
    const { removeRow } = await import('./model.ts');
    await S.budgetState.update((s) => removeRow(s, s.rows[1]!.key));
    await send({ hints, from: stamp() });
    await send({ hints });
    expect(ids()).toEqual(['101']);
  });

  it('보낸 뒤에 육성이나 내용이 바뀌었으면 보낸 것을 통째로 버리고 지금 값만 쓴다', async () => {
    const old = { hints: [{ skillId: '104', hintLv: 3 }], points: 999, from: stamp() };
    say({ activeId: 'run-2', generation: now.generation + 1, points: 70, hints: [] });
    expect(await send(old)).toEqual({ added: 0, updated: 0, unknown: [] });
    expect(ids()).toEqual([]);
    expect(S.budgetState.value.value).toMatchObject({ points: 70, link: { activeId: 'run-2' } });
    // 같은 육성의 앞 내용도 같다
    const before = { ...old, from: stamp() };
    say({ points: 60 });
    await send(before);
    expect(ids()).toEqual([]);
    expect(S.budgetState.value.value.points).toBe(60);
  });

  it('스냅숏이 늦게 온 것이어서 버렸으면 함께 온 후보도 버린다', async () => {
    const late = now;
    say({ activeId: 'run-2', generation: now.generation + 1, points: 70, hints: [] });
    await send({});
    now = late;
    await send({ hints: [{ skillId: '104', hintLv: 3 }], points: 999 });
    expect(ids()).toEqual([]);
    expect(S.budgetState.value.value).toMatchObject({ points: 70, link: { activeId: 'run-2' } });
  });

  it('앱을 켠 직후 기록을 여는 중이면 앞서 저장한 값을 보이지 않고 기다린다', async () => {
    await ready();
    const status = () => screen.getByTestId('spb-sync');
    await waitFor(() => expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy());
    say({ activeId: null, ptState: 'pending', points: null, hints: [] });
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(within(status()).getByText(m.sync.points.pending)).toBeTruthy());
    expect(title()).toBe(m.headline.pending.replace('\n', ' '));
    now = { ...base, generation: gen + 1 };
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(within(status()).getByText(m.sync.points.confirmed)).toBeTruthy());
  });

  it('앞 버전 탭이 다시 저장해도 연동·잠금·지운 후보·다른 육성의 계획이 남는다', async () => {
    const { editRow, setPoints } = await import('./sync-model.ts');
    const { removeRow } = await import('./model.ts');
    await send({});
    await S.budgetState.update((s) => editRow(s, s.rows[0]!.key, { hintLv: 4 }));
    say({ activeId: 'run-2', generation: now.generation + 1, points: 70 });
    await send({});
    await S.budgetState.update((s) =>
      setPoints(removeRow(editRow(s, s.rows[0]!.key, { hintLv: 5 }), s.rows[1]!.key), 300),
    );
    const before = S.budgetState.value.value;
    expect(before).toMatchObject({ pointsLocked: true, removed: [{ skillId: '102' }] });
    // 앞 버전이 아는 칸만 읽고 그대로 다시 쓴다
    const tab = await oldTab();
    await tab.update((s) => ({ ...s, balance: false }));
    await S.budgetState.reload();
    expect(S.budgetState.value.value).toEqual({ ...before, balance: false });
    expect(S.budgetState.value.value.plans?.['run-1']?.rows[0]).toMatchObject({
      hintLv: 4,
      locked: ['hintLv'],
    });
    // 그 뒤에 맞춰도 잠금과 지운 것을 지킨다
    say({ points: 80 });
    await send({});
    expect(S.budgetState.value.value).toMatchObject({ points: 300, rows: [{ hintLv: 5 }] });
    expect(ids()).toEqual(['101']);
  });

  it('전체 백업을 거쳐도 그대로고, 앞 버전의 백업을 되살리면 연동이 비워진다', async () => {
    const { removeRow } = await import('./model.ts');
    const { backup } = (await import('./index.ts')).default;
    await send({});
    await S.budgetState.update((s) => removeRow(s, s.rows[1]!.key));
    const before = S.budgetState.value.value;
    const saved = structuredClone(await backup!.export());
    await setState({ points: 5, rows: [] });
    await backup!.import(saved);
    await waitFor(() => expect(S.budgetState.value.value).toEqual(before));
    const { 'skill-budget.state': state } = saved.data as Record<string, unknown>;
    await backup!.import({ version: 1, data: { 'skill-budget.state': state } });
    await waitFor(() => expect(S.budgetState.value.value.link).toBeUndefined());
    expect(ids()).toEqual(['101']);
  });

  it('보낸 것이 어느 육성의 것인지 확인할 수 없으면 넣지 않고 실패로 알린다(2차 검수)', async () => {
    const fail = () => {
      off();
      off = intents.register('training', {
        'training.getBudgetSnapshot': async () => {
          throw new Error('읽지 못함');
        },
      });
    };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const payload = { hints: [{ skillId: '104', hintLv: 3 }], points: 999 };
    // 처음이라 견줄 육성이 없다
    fail();
    await expect(send({ ...payload, from: stamp() })).rejects.toThrow();
    expect(S.budgetState.value.value).toMatchObject({ points: 0, rows: [] });
    // 앞서 맞춘 육성과 다르다
    off();
    off = intents.register('training', { 'training.getBudgetSnapshot': async () => now });
    await send({});
    const before = S.budgetState.value.value;
    fail();
    const other = { ...stamp(), activeId: 'run-2', generation: now.generation + 1 };
    await expect(send({ ...payload, from: other })).rejects.toThrow();
    expect(S.budgetState.value.value).toEqual(before);
    // 앞서 맞춘 그 육성이면 받는다
    expect(await send({ ...payload, from: stamp() })).toMatchObject({ added: 1 });
  });

  it('내보내는 중에 육성이 바뀌어도 백업에 두 육성이 섞이지 않는다(2차 검수)', async () => {
    const { backup } = (await import('./index.ts')).default;
    await send({});
    const before = S.budgetState.value.value;
    say({ activeId: 'run-2', generation: now.generation + 1, points: 70, hints: [] });
    const { applySnapshot } = await import('./sync-model.ts');
    const snap = now;
    const [saved] = await Promise.all([
      backup!.export(),
      S.budgetState.update((s) => applySnapshot(s, snap, () => undefined)),
    ]);
    await backup!.import(structuredClone(saved));
    await S.budgetState.reload();
    expect(S.budgetState.value.value).toEqual(before);
  });

  it('하위 힌트를 몰라 살 수도 있는 우선 구매를 못 산다고 하지 않는다(2차 검수)', async () => {
    off();
    const passion = row('108', '해방한 정념', { hintLv: 3, required: true, requiredByUser: true });
    await setState({ points: 300, rows: [passion] });
    await ready();
    expect(title()).toBe(m.headline.maybeOver(40).replace('\n', ' '));
    expect(screen.getByText(m.maybe(['해방한 정념']))).toBeTruthy();
    expect(screen.queryByText(m.dropped(['해방한 정념']))).toBeNull();
    expect(screen.queryByText(/부족해요|40 Pt 부족$/)).toBeNull();
    await setState({ points: 250, rows: [passion] });
    await waitFor(() => expect(screen.getByText(m.dropped(['해방한 정념']))).toBeTruthy());
    expect(screen.queryByText(m.maybe(['해방한 정념']))).toBeNull();
  });

  describe('고치는 사이 다른 탭이 육성을 바꿔도(3차 검수)', () => {
    /** 다른 탭이 run-2로 바꾼다. 이 탭은 아직 모른다 */
    const switchElsewhere = async () => {
      const { applySnapshot } = await import('./sync-model.ts');
      const { budgetSyncStore, joinState, splitState } = await import('./store.ts');
      const storage = createStorage(shared);
      await storage.register([budgetStore, budgetSyncStore]);
      const snap = { ...now, activeId: 'run-2', generation: now.generation + 1, points: 70 };
      const names = new Map(S.budgetState.value.value.rows.map((r) => [r.skillId, r.name]));
      await storage.pair(budgetStore, budgetSyncStore).update((a, b) =>
        splitState(
          applySnapshot(joinState(a, b), snap, (id) => ({
            id,
            name: names.get(id) ?? id,
            cost: 100,
            rarity: 1,
            inherited: false,
          })),
        ),
      );
    };
    const start = async () => {
      await send({});
      // 맞추기가 끼어들지 않게 한다
      off();
      await ready();
    };
    const plans = () => {
      const s = S.budgetState.value.value;
      return { now: s, before: s.plans!['run-1']! };
    };

    it('힌트를 고치면 보던 육성의 계획만 바뀌고, 상세는 닫힌다', async () => {
      await start();
      const dialog = openRow('코너 회복');
      await switchElsewhere();
      fireEvent.change(within(dialog).getByRole('combobox', { name: m.detail.hintLv }), {
        target: { value: '5' },
      });
      await waitFor(() => expect(plans().now.link?.activeId).toBe('run-2'));
      expect(plans().before.rows[0]).toMatchObject({ skillId: '101', hintLv: 5 });
      expect(stored('코너 회복')).toMatchObject({ hintLv: 1 });
      expect(stored('코너 회복').locked ?? []).toEqual([]);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('지우면 보던 육성의 후보만 지워진다', async () => {
      await start();
      const dialog = openRow('코너 회복');
      await switchElsewhere();
      fireEvent.click(within(dialog).getByRole('button', { name: m.detail.remove }));
      await waitFor(() => expect(plans().now.link?.activeId).toBe('run-2'));
      expect(ids()).toEqual(['101', '102']);
      expect(plans().now.removed).toBeUndefined();
      expect(plans().before.rows.map((r) => r.skillId)).toEqual(['102']);
    });

    it('적은 Pt도 보던 육성의 것이 된다', async () => {
      await start();
      await switchElsewhere();
      fireEvent.input(screen.getByRole('textbox', { name: m.settings.points }), {
        target: { value: '333' },
      });
      await waitFor(() => expect(plans().now.link?.activeId).toBe('run-2'));
      expect(plans().now).toMatchObject({ points: 70 });
      expect(plans().now.pointsLocked).toBeUndefined();
      expect(plans().before).toMatchObject({ points: 333, pointsLocked: true });
    });

    /** 바뀐 것을 이 탭도 안다 */
    const notice = async (run: string | undefined) => {
      await S.budgetState.reload();
      await waitFor(() => expect(S.budgetState.value.value.link?.activeId).toBe(run));
    };
    const pointsBox = () =>
      screen.getByRole<HTMLInputElement>('textbox', { name: m.settings.points });
    const type = (el: Element, value: string) => fireEvent.input(el, { target: { value } });
    const openImport = (text: string) => {
      fireEvent.click(btn(m.import.open));
      const dialog = screen.getByRole('dialog', { name: m.import.title });
      type(within(dialog).getByRole('textbox', { name: m.import.text }), text);
      return within(dialog).getByRole('button', { name: m.import.parse });
    };
    /** 다른 탭이 앞 형식의 백업을 불러와 잇기와 넣어 둔 계획이 없어졌다 */
    const unlinkElsewhere = async () => {
      const { budgetSyncStore } = await import('./store.ts');
      const storage = createStorage(shared);
      await storage.register([budgetStore, budgetSyncStore]);
      await storage.pair(budgetStore, budgetSyncStore).update((a) => [{ ...a, points: 11 }, {}]);
    };

    it('Pt를 적는 중에 바뀌면 이어 적은 숫자가 새 육성에 잠기지 않는다(4차 검수)', async () => {
      await start();
      const box = pointsBox();
      box.focus();
      type(box, '1');
      await waitFor(() => expect(S.budgetState.value.value.points).toBe(1));
      await switchElsewhere();
      await notice('run-2');
      type(box, '15');
      await new Promise((r) => setTimeout(r, 20));
      expect(plans().now).toMatchObject({ points: 70 });
      expect(plans().now.pointsLocked).toBeUndefined();
      expect(pointsBox().value).toBe('70');
      // 적던 칸은 끝났고, 새 칸은 눌러야 적힌다
      expect(document.activeElement).not.toBe(pointsBox());
    });

    it('가져오기를 연 사이 바뀌면 닫히고, 붙여 넣은 글자가 새 육성에 남지 않는다(4차 검수)', async () => {
      await start();
      const add = openImport('페이스 업 110');
      await switchElsewhere();
      await notice('run-2');
      fireEvent.click(add);
      await new Promise((r) => setTimeout(r, 20));
      expect(ids()).toEqual(['101', '102']);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(btn(m.import.open));
      expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: m.import.text }).value).toBe(
        '',
      );
    });

    it('초기화를 확인하는 사이 바뀌면 닫히고 새 육성을 비우지 않는다(4차 검수)', async () => {
      await start();
      fireEvent.click(btn(m.more));
      fireEvent.click(screen.getByRole('menuitem', { name: m.reset }));
      const ok = within(screen.getByRole('dialog', { name: m.reset })).getByRole('button', {
        name: m.reset,
      });
      await switchElsewhere();
      await notice('run-2');
      fireEvent.click(ok);
      await new Promise((r) => setTimeout(r, 20));
      expect(ids()).toEqual(['101', '102']);
      expect(plans().now.points).toBe(70);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('스킬을 고르는 사이 바뀌면 고르기가 닫힌다(4차 검수)', async () => {
      await start();
      const box = screen.getByRole('combobox', { name: m.candidates.addLabel });
      fireEvent.focusIn(box);
      type(box, '페이스 업');
      await screen.findByRole('option', { name: '페이스 업' });
      await switchElsewhere();
      await notice('run-2');
      await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
    });

    it('잇기 전에 연 상세는 육성을 이으면 닫히고, 그사이 고친 것은 섞이지 않는다(4차 검수)', async () => {
      off();
      const mine = row('104', '페이스 업', { hintLv: 1 });
      await setState({ rows: [mine] });
      await ready();
      const dialog = openRow('페이스 업');
      await switchElsewhere();
      const hintLv = within(dialog).getByRole('combobox', { name: m.detail.hintLv });
      fireEvent.change(hintLv, { target: { value: '5' } });
      await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(m.runChanged));
      await notice('run-2');
      expect(stored('페이스 업')).toMatchObject({ hintLv: 1 });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('보던 육성의 계획이 없어졌으면 Pt와 가져온 후보를 잇지 않은 계획에 넣지 않는다(4차 검수)', async () => {
      await start();
      const add = openImport('페이스 업 110');
      await unlinkElsewhere();
      fireEvent.click(add);
      await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(m.runChanged));
      await notice(undefined);
      expect(ids()).toEqual(['101', '102']);
      expect(toasts.success).not.toHaveBeenCalled();
      cleanup();
      toasts.error.mockClear();

      await setState({ points: 0, rows: [] });
      off = intents.register('training', { 'training.getBudgetSnapshot': async () => now });
      await start();
      await unlinkElsewhere();
      type(pointsBox(), '333');
      await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(m.runChanged));
      await notice(undefined);
      expect(S.budgetState.value.value).toMatchObject({ points: 11 });
      expect(S.budgetState.value.value.pointsLocked).toBeUndefined();
    });
  });

  it('스냅숏 없이 받은 것보다 앞의 것이 늦게 오면 버린다(4차 검수)', async () => {
    await send({});
    off();
    off = intents.register('training', {
      'training.getBudgetSnapshot': async () => {
        throw new Error('읽지 못함');
      },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const at = (n: number, points: number) =>
      send({ points, from: { ...stamp(), revision: now.revision + n } });
    await at(3, 999);
    await expect(at(2, 888)).rejects.toThrow();
    expect(S.budgetState.value.value.link?.points).toBe(999);
    // 같은 것은 다시 받아도 된다
    await at(3, 999);
    // 함께 와도 같다
    const both = await Promise.allSettled([at(5, 555), at(4, 444)]);
    expect(both.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(S.budgetState.value.value.link?.points).toBe(555);
    // 늦게 온 앞의 스냅숏도 덮지 않는다
    off();
    off = intents.register('training', { 'training.getBudgetSnapshot': async () => now });
    await send({});
    expect(S.budgetState.value.value.link?.points).toBe(555);
  });

  it('육성 값을 읽지 못해도 같은 육성이 보낸 새 Pt로 계산한다(3차 검수)', async () => {
    await send({});
    off();
    off = intents.register('training', {
      'training.getBudgetSnapshot': async () => {
        throw new Error('읽지 못함');
      },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await send({ points: 999, from: { ...stamp(), revision: now.revision + 1 } });
    const { budgetPlan } = await import('./selectors.ts');
    expect(budgetPlan.value).toMatchObject({ points: 999, pointsState: 'stale' });
  });
});
