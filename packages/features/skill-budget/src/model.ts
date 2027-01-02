/**
 * 구입장 상태 변경(순수 함수). 화면·intent·백업이 같이 쓴다.
 */
import { createId } from '@uma/core';
import { MAX_POINTS, type PurchaseRead } from '@uma/domain/budget';
import type { IntentPayload, IntentResult } from '@uma/schema';
import type { GoalProfile, GradeReason } from '@uma/schema/goal';
import { budgetStateSchema, type BudgetState, type RowSource, type StoredRow } from './store.ts';

/** 행 계산·기본값에 쓰는 스킬 정보(SkillIndex의 SkillEntry가 이 모양을 따른다) */
export interface SkillInfo {
  id: string;
  name: string;
  cost: number | null;
  rarity: number;
  inherited: boolean;
  /** 진화 전 스킬(진화만) */
  evolvesFrom?: { skillId: string } | null | undefined;
}
export type SkillLookup = (id: string) => SkillInfo | undefined;

/**
 * 스킬 획득 화면에 나올 수 있는 스킬. 계승 스킬은 자료에 비용이 아직 없어도 넣는다(화면에서 읽은 비용을 쓴다, D189).
 * 비용 없는 나머지(고유·진화·시나리오)는 이 화면에서 살 수 없다. 고유와 이름이 같으면 계승이 골라진다
 */
export const isPurchasable = (s: { cost: number | null; inherited: boolean }): boolean =>
  s.cost != null || s.inherited;

/** 금색(레어) 스킬·계승기는 기본 필수 구매 */
export const defaultRequired = (s: Pick<SkillInfo, 'rarity' | 'inherited'> | undefined): boolean =>
  !!s && (s.rarity === 2 || s.inherited);

export const clampPt = (n: number) => Math.min(MAX_POINTS, Math.max(0, Math.round(n)));
export const clampHint = (n: number) => Math.min(5, Math.max(0, Math.round(n)));

/** 새 행의 키 */
export const newRowKey = () => createId('row');

export function newRow(
  o: Partial<StoredRow> & Pick<StoredRow, 'skillId' | 'name' | 'source'>,
): StoredRow {
  return {
    key: newRowKey(),
    options: o.skillId ? [o.skillId] : [],
    hintLv: null,
    cost: null,
    screenCost: null,
    reviewed: false,
    owned: false,
    required: false,
    raw: '',
    ...o,
  };
}

export type LockField = NonNullable<StoredRow['locked']>[number];

/** 잠금을 적기 전에 만든 행: 사진·글자는 확인했으면, 직접 더한 것은 값을 고쳤으면 사용자의 값으로 본다 */
function lockedBefore(row: StoredRow): boolean {
  if (row.synced || row.source === 'training') return false;
  if (row.source === 'manual') return row.cost != null || (row.hintLv ?? 0) > 0 || row.owned;
  return row.reviewed;
}
/**
 * 잠금을 적기 전에 만든 행이 이미 잠근 칸. 값이 있는 것만: 비운 칸과 습득하지 않음은 직접 정한 것이 아니라 육성을 따라간다.
 * 맞추면 행에 적어 둔다(적지 않으면 다음에 맞출 때 육성의 행으로 보여 덮인다)
 */
export function locksOf(row: StoredRow): readonly LockField[] {
  if (row.locked) return row.locked;
  if (!lockedBefore(row)) return [];
  const hint = row.source === 'manual' ? (row.hintLv ?? 0) > 0 : row.hintLv != null;
  return [
    ...(row.cost != null ? (['cost'] as const) : []),
    ...(hint ? (['hintLv'] as const) : []),
    ...(row.owned ? (['owned'] as const) : []),
    ...(row.reviewed && row.source !== 'manual' ? (['reviewed'] as const) : []),
  ];
}
export const isLocked = (row: StoredRow, field: LockField): boolean => locksOf(row).includes(field);

/** 근거 원문 보관 길이(저장 형식의 raw 최대 길이) */
const RAW_MAX = 400;

/** 확인 전 행에 새로 읽은 값을 합친다: 빈 값은 채우고, 서로 다르면 비운다(충돌) */
function mergeRow(prev: StoredRow, r: PurchaseRead): { row: StoredRow; conflict: boolean } {
  const hintClash = r.hintLv != null && prev.hintLv != null && r.hintLv !== prev.hintLv;
  const costClash =
    r.screenCost != null && prev.screenCost != null && r.screenCost !== prev.screenCost;
  return {
    row: {
      ...prev,
      hintLv: hintClash ? null : (prev.hintLv ?? r.hintLv),
      screenCost: costClash ? null : (prev.screenCost ?? r.screenCost),
      cost: costClash ? null : (prev.cost ?? r.screenCost),
      raw: `${prev.raw}\n${r.raw}`.slice(0, RAW_MAX),
    },
    conflict: hintClash || costClash,
  };
}

/** 육성에서 온 값이 그 칸을 덮지 않게 한다. 적지 않은 앞 버전의 잠금도 함께 적는다(하나만 적으면 나머지가 풀린다) */
const withLock = (row: StoredRow, field: 'owned'): StoredRow => ({
  ...row,
  locked: [...new Set([...locksOf(row), field])],
});

/** 사진·텍스트에서 읽은 후보를 더한다. 같은 스킬이 확인 전이면 값이 다를 때 충돌로 비운다 */
export function mergeReads(
  state: BudgetState,
  reads: readonly PurchaseRead[],
  source: Extract<RowSource, 'photo' | 'text'>,
  lookup: SkillLookup,
): { state: BudgetState; added: number; conflicts: number; owned: number } {
  const rows = [...state.rows];
  let added = 0;
  let conflicts = 0;
  let owned = 0;
  for (const r of reads) {
    const at = r.skillId ? rows.findIndex((x) => x.skillId === r.skillId) : -1;
    if (at >= 0) {
      const prev = rows[at]!;
      if (r.owned && !prev.owned) {
        rows[at] = { ...withLock(prev, 'owned'), owned: true, reviewed: true };
        owned++;
      }
      if (r.owned || prev.reviewed || prev.owned) continue;
      const merged = mergeRow(prev, r);
      if (merged.conflict) conflicts++;
      rows[at] = merged.row;
      continue;
    }
    const skill = r.skillId ? lookup(r.skillId) : undefined;
    // 고유와 이름이 같은 스킬은 육성마의 고유일 수 있고, 다른 후보의 비용에도 영향이 없어 새로 넣지 않는다(D191)
    if (r.owned && skill?.inherited) continue;
    const isOwned = !!r.owned && !!skill;
    if (isOwned) owned++;
    else added++;
    rows.push(
      newRow({
        skillId: r.skillId,
        name: skill?.name ?? r.name,
        options: [...r.options],
        hintLv: r.hintLv,
        screenCost: r.screenCost,
        // 화면 비용이 있으면 그것을 총비용 후보로(확인 전까지 계산 제외)
        cost: r.screenCost,
        required: !isOwned && defaultRequired(skill),
        owned: isOwned,
        reviewed: isOwned,
        ...(isOwned ? { locked: ['owned' as const] } : {}),
        source,
        raw: r.raw.slice(0, RAW_MAX),
      }),
    );
  }
  return { state: { ...state, rows }, added, conflicts, owned };
}

/** 직접 추가(힌트 Lv0, 확인됨). 이미 있으면 null. 저장할 때 두 번 불릴 수 있어 키는 밖에서 정한다 */
export function addSkill(
  state: BudgetState,
  skill: SkillInfo,
  key: string = newRowKey(),
): BudgetState | null {
  if (state.rows.some((r) => r.skillId === skill.id)) return null;
  const row = newRow({
    key,
    skillId: skill.id,
    name: skill.name,
    hintLv: 0,
    reviewed: true,
    required: defaultRequired(skill),
    source: 'manual',
  });
  const removed = state.removed?.filter((r) => r.skillId !== skill.id);
  return { ...state, rows: [...state.rows, row], ...(removed ? { removed } : {}) };
}

export function updateRow(
  state: BudgetState,
  key: string,
  patch: Partial<Omit<StoredRow, 'key'>>,
): BudgetState {
  return { ...state, rows: state.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) };
}

/** 이름(스킬) 고르기: 같은 이름 후보 중 하나로 정하거나 바꾼다. 필수 기본값도 다시 정한다 */
export function chooseSkill(state: BudgetState, key: string, skill: SkillInfo): BudgetState {
  const prev = state.rows.find((r) => r.key === key);
  return updateRow(state, key, {
    skillId: skill.id,
    name: skill.name,
    required: defaultRequired(skill),
    requiredByUser: undefined,
    // 이제 사람이 정한 행이다. 육성에 없는 스킬이어도 지우지 않는다
    ...(prev?.source === 'training' ? { source: 'manual', synced: undefined } : {}),
  });
}

export type RunnerTrigger = Extract<GradeReason, { code: 'runner-trigger' }>;

/**
 * 목표 주자의 고유·진화가 발동하려면 먼저 써야 하는 스킬(D122). 자체 점수가 0이라 점수로는 고르지 않는다.
 * 목표에서 제외했거나 쓸 수 없는 스킬에는 이 근거가 붙지 않는다.
 */
export function runnerTriggers(
  profile: Pick<GoalProfile, 'skills'> | null,
): ReadonlyMap<string, RunnerTrigger> {
  const out = new Map<string, RunnerTrigger>();
  for (const s of profile?.skills ?? []) {
    const reason = s.reasons.find((r) => r.code === 'runner-trigger');
    if (reason) out.set(s.skillId, reason);
  }
  return out;
}

/**
 * 목표가 요구하는 스킬(발동 조건, 진화 전 스킬)을 우선 구매로 본 행(저장하지 않는다. 목표를 바꾸면 따라 바뀐다).
 * 직접 켜거나 끈 행은 그대로 두고, 이미 습득했거나 같은 스킬이 앞에 있으면 건너뛴다(우선 구매 오류가 되지 않게).
 */
export function withRunnerTriggers(
  rows: readonly StoredRow[],
  triggers: Pick<ReadonlyMap<string, unknown>, 'has' | 'size'>,
): readonly StoredRow[] {
  if (triggers.size === 0) return rows;
  const done = new Set(rows.filter((r) => r.owned).map((r) => r.skillId));
  return rows.map((r) => {
    if (!r.skillId || !triggers.has(r.skillId) || done.has(r.skillId)) return r;
    done.add(r.skillId);
    return r.required || r.requiredByUser ? r : { ...r, required: true };
  });
}

/** 후보를 지운다. 이어진 육성에서 다시 들어오지 않게 지운 것을 적어 둔다 */
export function removeRow(state: BudgetState, key: string): BudgetState {
  const row = state.rows.find((r) => r.key === key);
  const rows = state.rows.filter((r) => r.key !== key);
  const id = row?.skillId;
  // 아직 잇지 않았어도 육성에서 온 것이면 적는다: 힌트를 다시 보내도 돌아오지 않게
  if (!id || !(state.link || row.source === 'training')) return { ...state, rows };
  const others = (state.removed ?? []).filter((r) => r.skillId !== id);
  return { ...state, rows, removed: [...others, { skillId: id, owned: row.owned }] };
}

/** 직접 지운 후보인지. 다시 넣지 않되, 지운 뒤에 배웠으면 상위의 비용이 달라지므로 넣는다 */
export function isRemoved(state: BudgetState, skillId: string, owned: boolean): boolean {
  const gone = state.removed?.find((r) => r.skillId === skillId);
  return !!gone && (gone.owned || !owned);
}

/** 초기화(SPB-07): 후보와 보유 Pt를 비우고 할인·균형 설정은 둔다. 이어진 육성의 값은 다음에 맞출 때 다시 들어온다 */
export function resetState(state: BudgetState): BudgetState {
  const { pointsLocked: _p, link: _l, removed: _r, ...rest } = state;
  return { ...rest, points: 0, rows: [] };
}

/**
 * intent skillBudget.importCandidates(육성 도우미 힌트) 반영.
 * 힌트로 들어온 행은 구조화된 값이라 확인된 행으로 넣고, 비용은 힌트 Lv로 자동 계산한다.
 * 육성에서 온 행은 새 힌트 Lv을 그대로 따르고(내려가기도 한다), 그 밖의 행은 더 큰 쪽으로만 올린다. 직접 고친 칸은 둔다(B19).
 * 있던 행을 바꿀 때는 바꾸기 전의 잠금을 적어 둔다. 적지 않으면 여기서 넣은 값이 다음에 직접 고친 값으로 보인다
 */
export function applyImport(
  state: BudgetState,
  payload: IntentPayload<'skillBudget.importCandidates'>,
  lookup: SkillLookup,
): { state: BudgetState; result: IntentResult<'skillBudget.importCandidates'> } {
  let rows = payload.mode === 'replace' ? [] : [...state.rows];
  const unknown: string[] = [];
  let added = 0;
  let updated = 0;
  const known = (id: string) => {
    const s = lookup(id);
    if (!s || !isPurchasable(s)) {
      if (!unknown.includes(id)) unknown.push(id);
      return undefined;
    }
    return s;
  };
  // 같은 스킬 힌트가 여러 번 오면 큰 Lv
  const hints = new Map<string, number>();
  for (const h of payload.hints) {
    if (!Number.isFinite(h.hintLv)) continue;
    hints.set(h.skillId, Math.max(hints.get(h.skillId) ?? 0, clampHint(h.hintLv)));
  }
  for (const [id, lv] of hints) {
    const skill = known(id);
    if (!skill) continue;
    const at = rows.findIndex((r) => r.skillId === id);
    if (at >= 0) {
      const prev = rows[at]!;
      const hintLv = prev.source === 'training' ? lv : Math.max(prev.hintLv ?? 0, lv);
      const locked = [...locksOf(prev)];
      if (hintLv !== prev.hintLv && !locked.includes('hintLv')) {
        // 직접 확인한 비용이 아니면 새 힌트로 다시 계산되게 비운다
        const cost = prev.reviewed || locked.includes('cost') ? prev.cost : null;
        const reviewed = locked.includes('reviewed') ? prev.reviewed : true;
        rows[at] = { ...prev, hintLv, cost, screenCost: null, reviewed, locked };
        updated++;
      }
      continue;
    }
    if (isRemoved(state, id, false)) continue;
    rows.push(
      newRow({
        skillId: id,
        name: skill.name,
        hintLv: lv,
        reviewed: true,
        required: defaultRequired(skill),
        source: 'training',
      }),
    );
    added++;
  }
  for (const id of new Set(payload.owned ?? [])) {
    const skill = known(id);
    if (!skill) continue;
    const at = rows.findIndex((r) => r.skillId === id);
    if (at >= 0) {
      const prev = rows[at]!;
      const locked = [...locksOf(prev)];
      if (locked.includes('owned')) continue;
      const reviewed = locked.includes('reviewed') ? prev.reviewed : true;
      if (prev.owned && prev.reviewed === reviewed) continue;
      updated++;
      rows[at] = { ...prev, owned: true, reviewed, locked };
    } else if (!isRemoved(state, id, true)) {
      rows.push(
        newRow({ skillId: id, name: skill.name, owned: true, reviewed: true, source: 'training' }),
      );
      added++;
    }
  }
  rows = rows.slice(0, 2000);
  const sent =
    payload.points != null && Number.isFinite(payload.points) ? clampPt(payload.points) : null;
  // 새 육성으로 비우는데 Pt가 없으면 앞 육성의 Pt도 남기지 않는다
  const points = sent ?? (payload.mode === 'replace' ? 0 : state.points);
  // 이어진 육성의 Pt는 link의 것으로 계산한다. 스냅숏 없이 받았으면 언제 읽은 값인지는 모른다
  const linked = sent ?? (payload.mode === 'replace' ? null : (state.link?.points ?? null));
  const link: BudgetState['link'] =
    state.link && linked !== state.link.points
      ? {
          ...state.link,
          points: linked,
          ptState: linked == null ? 'pending' : 'confirmed',
          turn: null,
          observedAt: null,
        }
      : state.link;
  return {
    state: {
      ...state,
      rows,
      points: state.pointsLocked ? state.points : points,
      ...(link ? { link } : {}),
    },
    result: { added, updated, unknown },
  };
}

// ─── 백업(SPB-08) ─────────────────────────────────────

const BACKUP_KIND = 'skill-budget-v1';
export const backupFileName = () => '인자공방-스킬구입장.json';

export function toBackupJson(state: BudgetState): string {
  return JSON.stringify({ kind: BACKUP_KIND, version: 1, ...state }, null, 2);
}

export type BackupError = 'json' | 'kind' | 'invalid' | 'unknown-skill';

/** 백업 읽기: 형식·범위·스킬 id를 검사한다(사진은 들어 있지 않다) */
export function parseBackup(
  text: string,
  lookup: SkillLookup,
): { ok: true; state: BudgetState } | { ok: false; error: BackupError } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!data || typeof data !== 'object') return { ok: false, error: 'kind' };
  const { kind, version, ...rest } = data as Record<string, unknown>;
  if (kind !== BACKUP_KIND || version !== 1) return { ok: false, error: 'kind' };
  const parsed = budgetStateSchema.safeParse(rest);
  if (!parsed.success) return { ok: false, error: 'invalid' };
  for (const { rows } of [parsed.data, ...Object.values(parsed.data.plans ?? {})]) {
    const keys = new Set<string>();
    for (const r of rows) {
      if (keys.has(r.key)) return { ok: false, error: 'invalid' };
      keys.add(r.key);
      if (r.skillId && !lookup(r.skillId)) return { ok: false, error: 'unknown-skill' };
    }
  }
  return { ok: true, state: parsed.data };
}
