/**
 * 현행 `인자평가-백업.json`(kind: factor-evaluation-backup, v1) 가져오기(FAC-10).
 * 모든 개체에 새 id를 주고 기존 개체 뒤에 더한다(최대 200개). 판정 기준은 백업 값으로 덮어쓴다.
 * 대회·각질·직접 입력 대회는 가져오지 않는다(리빌드는 목표를 쓴다).
 */
import { base64ToBytes, createId } from '@uma/core';
import {
  FACTOR_LIMITS,
  FactorCrop,
  type FactorCategory,
  type FactorColor,
  type FactorCriteria,
  type FactorEntry,
} from '@uma/schema/factors';
import { categoryFromData, isValidStars } from '@uma/domain/factors';
import {
  DEFAULT_CROP,
  newIndividual,
  saveIndividual,
  whileHolding,
  type FactorDeps,
} from './actions.ts';
import { ownerOf } from './store.ts';

/** 현행 파일 상한 */
const LEGACY_MAX_BYTES = 150 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp']);

interface LegacyFile {
  name?: string;
  type?: string;
  data?: string;
}
interface LegacyBackup {
  kind?: string;
  version?: number;
  model?: {
    criteria?: {
      minSkills?: number;
      minHidden?: number;
      required?: { name?: string; stars?: number }[];
    };
    individuals?: {
      id?: string;
      name?: string;
      complete?: boolean;
      imageSettings?: { crop?: unknown; columns?: number };
      factors?: Record<string, unknown>[];
    }[];
  };
  media?: {
    id?: string;
    files?: LegacyFile[];
    composite?: { file?: LegacyFile; sourceCount?: number } | null;
  }[];
}

const COLOR: Record<string, FactorColor> = { 청인자: 'stat', 적인자: 'aptitude', 녹인자: 'unique' };

function decode(f: LegacyFile | undefined): Blob | null {
  if (!f || typeof f.data !== 'string' || !IMAGE_TYPES.has(f.type ?? '')) return null;
  if (f.data.length > 64_000_000 || f.data.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data))
    return null;
  return new Blob([base64ToBytes(f.data) as Uint8Array<ArrayBuffer>], { type: f.type });
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

export function legacyFactor(f: Record<string, unknown>): FactorEntry | null {
  const name = str(f.name, FACTOR_LIMITS.name)?.trim();
  if (!name) return null;
  const stars = isValidStars(f.stars) ? f.stars : null;
  const category =
    typeof f.category === 'string' ? (categoryFromData(f.category) as FactorCategory) : undefined;
  const pos = f.position as { image?: number; column?: number; row?: number } | undefined;
  const variants = Array.isArray(f.variants)
    ? (f.variants as unknown[]).map((v) => (isValidStars(v) ? v : null)).slice(0, 10)
    : undefined;
  return {
    id: createId('r'),
    name,
    stars,
    reviewed: f.reviewed === true && stars != null && f.conflict !== true,
    sources: Array.isArray(f.sources)
      ? (f.sources as unknown[])
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.slice(0, 120))
          .slice(0, 20)
      : [],
    origin: f.origin === 'ocr' ? 'ocr' : 'manual',
    ...(category && category !== 'unclassified' ? { category } : {}),
    ...(typeof f.colorCategory === 'string' && COLOR[f.colorCategory]
      ? { colorCategory: COLOR[f.colorCategory] }
      : {}),
    ...(f.conflict === true ? { conflict: true } : {}),
    ...(variants ? { variants } : {}),
    ...(str(f.raw, 400) ? { raw: str(f.raw, 400) } : {}),
    ...(typeof f.confidence === 'number' && f.confidence >= 0 && f.confidence <= 100
      ? { confidence: f.confidence }
      : {}),
    ...(pos && [pos.image, pos.column, pos.row].every((n) => Number.isInteger(n) && n! >= 0)
      ? { position: { image: pos.image!, column: pos.column!, row: pos.row! } }
      : {}),
  };
}

type LegacyModel = NonNullable<LegacyBackup['model']>;
type LegacyIndividual = NonNullable<LegacyModel['individuals']>[number];
type LegacyMedia = NonNullable<LegacyBackup['media']>[number];

/** 개체의 사진·합성본을 owner 소유로 저장한다(읽을 수 없는 사진은 뺀다) */
async function importMedia(deps: FactorDeps, files: LegacyMedia | undefined, owner: string) {
  const images: string[] = [];
  for (const f of (files?.files ?? []).slice(0, FACTOR_LIMITS.imagesPerIndividual)) {
    const blob = decode(f);
    if (blob) images.push((await deps.media.put(blob, { owner })).id);
  }
  let composite: { mediaId: string; sourceCount: number } | null = null;
  const cb = decode(files?.composite?.file);
  if (cb)
    composite = {
      mediaId: (await deps.media.put(cb, { owner })).id,
      sourceCount: Math.min(
        FACTOR_LIMITS.imagesPerIndividual,
        Math.max(0, files?.composite?.sourceCount ?? images.length),
      ),
    };
  return { images, composite };
}

async function importIndividual(
  deps: FactorDeps,
  old: LegacyIndividual,
  files: LegacyMedia | undefined,
) {
  const id = createId('f');
  // 사진을 먼저 잡고 개체를 나중에 쓴다
  await whileHolding(ownerOf(id), () => importWithId(deps, id, old, files));
}

async function importWithId(
  deps: FactorDeps,
  id: string,
  old: LegacyIndividual,
  files: LegacyMedia | undefined,
) {
  const { images, composite } = await importMedia(deps, files, ownerOf(id));
  const crop = FactorCrop.safeParse(old.imageSettings?.crop);
  const ind = newIndividual(deps, {
    id,
    name: str(old.name, FACTOR_LIMITS.name)?.trim() || '가져온 개체',
    complete: old.complete === true,
    source: 'legacy',
    images,
    composite,
    imageSettings: {
      crop: crop.success ? crop.data : { ...DEFAULT_CROP },
      columns: old.imageSettings?.columns === 1 ? 1 : 2,
    },
    factors: (old.factors ?? [])
      .slice(0, FACTOR_LIMITS.factorsPerIndividual)
      .map(legacyFactor)
      .filter((f): f is FactorEntry => f != null),
  });
  // 저장이 실패해도 put으로 잡은 사진은 다음 시작 때 reconcileFactors가 정리한다
  await saveIndividual(deps, ind);
}

/** 판정 기준. 형식이 틀린 값은 0, 틀린 조건 인자는 뺀다 */
function legacyCriteria(c: NonNullable<LegacyModel['criteria']>): FactorCriteria {
  const required = (c.required ?? [])
    .filter((r) => typeof r.name === 'string' && r.name.trim() && isValidStars(r.stars))
    .slice(0, FACTOR_LIMITS.required)
    .map((r) => ({
      name: r.name!.trim().slice(0, FACTOR_LIMITS.name),
      stars: r.stars as 1 | 2 | 3,
    }));
  const int = (v: unknown) =>
    Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 999 ? (v as number) : 0;
  return { minSkills: int(c.minSkills), minHidden: int(c.minHidden), required };
}

/** 가져온 개체 수를 돌려준다. 형식이 틀리면 오류 */
export async function importLegacyBackup(deps: FactorDeps, data: LegacyBackup): Promise<number> {
  if (
    data?.kind !== 'factor-evaluation-backup' ||
    data.version !== 1 ||
    !Array.isArray(data.model?.individuals)
  )
    throw new Error('지원하지 않는 평가 백업입니다');
  const list = data.model!.individuals!;
  const existing = (await deps.individuals.list()).length;
  if (existing + list.length > FACTOR_LIMITS.individuals)
    throw new Error(`개체는 최대 ${FACTOR_LIMITS.individuals}개입니다`);
  const media = new Map((data.media ?? []).map((x) => [x.id, x]));
  for (const old of list) await importIndividual(deps, old, media.get(old.id));
  const c = data.model!.criteria;
  if (c) {
    const prefs = await deps.prefs.get();
    await deps.prefs.set({ ...prefs, criteria: legacyCriteria(c) });
  }
  return list.length;
}

export async function importLegacyFile(deps: FactorDeps, file: Blob) {
  if (file.size > LEGACY_MAX_BYTES)
    throw new Error('평가 백업은 150MB 이내로 나누어 저장해 주세요');
  return importLegacyBackup(deps, JSON.parse(await file.text()) as LegacyBackup);
}
