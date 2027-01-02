import { signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import { getStorage, keyedStore, onRuntimeReady } from '@uma/runtime';
import type { FactorIndividual, FactorRaising } from '@uma/schema/factors';
import { mediaOf } from '@uma/storage';
import type { FactorCatalog } from '@uma/domain/factors';
import type { FactorDeps } from './actions.ts';
import { loadCatalog, loadGuides } from './data.ts';
import { guideTargetsFor, type GuideTargets } from '@uma/domain/guides';
import type { GuideFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { readIndividuals } from './inherit-only.ts';
import { rerollsStore } from './reroll/store.ts';
import {
  draftStore,
  filtersStore,
  individualsStore,
  inheritOnlyStore,
  prefsStore,
  raisingsStore,
} from './store.ts';

const log = createLogger('factors');

/** 실행 환경의 저장소·media */
export const deps = (): FactorDeps => ({
  individuals: keyedStore(individualsStore),
  prefs: getStorage().single(prefsStore),
  filters: getStorage().single(filtersStore),
  draft: getStorage().single(draftStore),
  rerolls: keyedStore(rerollsStore),
  raisings: keyedStore(raisingsStore),
  marks: keyedStore(inheritOnlyStore),
  media: mediaOf(getStorage()),
});

/** 저장된 개체 전체(최근 수정 순, 계승 전용 표시를 붙여서) */
export const individuals = signal<readonly FactorIndividual[]>([]);
export const loaded = signal(false);

/** 키운 정보(개체 id → 정보, FAC-12). 읽기 전에는 null */
export const raisings = signal<ReadonlyMap<string, FactorRaising> | null>(null);

/** 인자 사전(불러오기 전·실패 시 null) */
export const catalog = signal<FactorCatalog | null>(null);
export const catalogFailed = signal(false);

export function ensureCatalog(): Promise<FactorCatalog | null> {
  if (catalog.value) return Promise.resolve(catalog.value);
  return loadCatalog().then(
    (c) => {
      catalog.value = c;
      catalogFailed.value = false;
      return c;
    },
    (e: unknown) => {
      log.error('인자 사전을 불러오지 못했습니다', e);
      catalogFailed.value = true;
      return null;
    },
  );
}

/** 개체 목록을 이루는 store. 어느 것이 바뀌어도 다시 읽는다 */
const SHOWN = [individualsStore, inheritOnlyStore];

let version = 0;
async function reload() {
  const v = ++version;
  const list = await readIndividuals({
    individuals: keyedStore(individualsStore),
    marks: keyedStore(inheritOnlyStore),
  });
  if (v !== version) return;
  individuals.value = list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  loaded.value = true;
}

let raisingsVersion = 0;
async function reloadRaisings() {
  const v = ++raisingsVersion;
  const list = await keyedStore(raisingsStore).list();
  if (v === raisingsVersion) raisings.value = new Map(list.map((e) => [e.id, e.value]));
}

onRuntimeReady((ctx) => {
  const safeRaisings = () => {
    if (ctx.storage.isRegistered(raisingsStore.name))
      reloadRaisings().catch((e) => log.error('키운 정보를 불러오지 못했습니다', e));
  };
  ctx.storage.subscribe(raisingsStore.name, safeRaisings);
  safeRaisings();
  const safe = () => {
    if (SHOWN.every((s) => ctx.storage.isRegistered(s.name)))
      reload().catch((e) => log.error('인자 개체를 불러오지 못했습니다', e));
  };
  for (const s of SHOWN) ctx.storage.subscribe(s.name, safe);
  safe();
});

/** 영수증에서 돌아와 임시 입력이 바뀌면 올린다(편집기를 다시 읽게) */
export const draftVersion = signal(0);

/** 대회 id → 그 대회 공략(불러온 것만). 공략이 없거나 실패하면 빈 배열 */
const guidesByEvent = signal<ReadonlyMap<string, readonly GuideFile[]>>(new Map());
const guideRequests = new Set<string>();

/** 같은 목표와 공략이면 앞의 결과를 다시 쓴다(받는 쪽의 useMemo가 그릴 때마다 다시 돌지 않게) */
let lastGuide: {
  profile: GoalProfile;
  files: readonly GuideFile[];
  targets: GuideTargets | null;
} | null = null;

/**
 * 목표에 맞는 공략 값(T08 GuideTargets). 대회 목표가 아니거나 맞는 공략이 없으면 null.
 * 아직 안 읽었으면 읽기를 시작하고 null(읽으면 시그널이 바뀌어 다시 계산된다).
 */
export function guideFor(profile: GoalProfile | null): GuideTargets | null {
  if (!profile || profile.goal.target.kind !== 'competition') return null;
  const eventId = profile.goal.target.competitionId;
  const files = guidesByEvent.value.get(eventId);
  if (!files) {
    if (!guideRequests.has(eventId)) {
      guideRequests.add(eventId);
      loadGuides(eventId).then(
        (g) => (guidesByEvent.value = new Map(guidesByEvent.value).set(eventId, g)),
        (e: unknown) => {
          log.warn('공략을 불러오지 못했습니다(코스 추정 스탯 사용)', e);
          guideRequests.delete(eventId);
          guidesByEvent.value = new Map(guidesByEvent.value).set(eventId, []);
        },
      );
    }
    return null;
  }
  if (lastGuide?.profile !== profile || lastGuide.files !== files)
    lastGuide = { profile, files, targets: guideTargetsFor(files, profile.goal) };
  return lastGuide.targets;
}

/** 목표에 맞는 공략의 목표 스탯. 없으면 null */
export const guideStatsFor = (profile: GoalProfile | null): GuideTargets['stats'] | null =>
  guideFor(profile)?.stats ?? null;

/**
 * 목록 화면에서 붙여넣은 사진(APP-07). 새 개체 편집기가 열리면서 한 번 가져간다(메모리에만 둠).
 */
export const pastedImages = signal<readonly File[]>([]);
export function takePastedImages(): File[] {
  const files = [...pastedImages.value];
  pastedImages.value = [];
  return files;
}
