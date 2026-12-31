/**
 * 앱 데이터 빌드: legacy/dist/data + tools/build-data/sources + overrides → packages/data/generated
 * 같은 입력이면 바이트 단위로 같은 출력을 만든다(시각·난수·환경 의존 없음).
 * 변환은 steps/*, 원본을 읽어 산출 파일로 내는 일은 emit/*가 맡고, 여기서는 순서만 정한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as S from '@uma/schema/data';
import type { KrOverride } from '@uma/schema/data';
import { addDays, todayKst } from '@uma/data/server-date';
import { emitCatalog, emitSupports } from './emit/catalog';
import { emitCompetitions } from './emit/competitions';
import { createEmitter, legacy, source, type BuildContext, type OutFile } from './emit/context';
import { emitCourses, emitRaces } from './emit/courses';
import { crossCheck } from './emit/cross-check';
import { emitFactors } from './emit/factors';
import { emitFuture } from './emit/future';
import { emitGuides, emitScenarioGimmicks } from './emit/guides';
import { emitMargins } from './emit/margins';
import { emitOffset } from './emit/offset';
import { emitPerformance } from './emit/performance';
import { emitScenarios, emitScenarioSkills } from './emit/scenarios';
import { emitSkills } from './emit/skills';
import { emitSupportSkillBonus } from './emit/support-skill-bonus';
import { emitSupportSkillOptions } from './emit/support-skill-options';
import { checkEventSkills, emitTrainingEvents, fillEventSkills } from './emit/training-events';
import { OVERRIDES } from './paths';
import { unreleasedCardSkills } from './steps/korean-name';
import { cmpStr, readJson, sha256, stringify } from './util';

/** 추정일이 이만큼(일) 지났는데 krDate가 없으면 경고한다 */
export const STALE_ESTIMATE_DAYS = 7;

/**
 * 재발 방지 경고: 한국 예상일이 오늘(KST)보다 STALE_ESTIMATE_DAYS일 이상 지났는데 krDate가 없는 항목.
 * 출시됐는데 출시일 수집이 빠졌을 가능성이 높다(→ collect kr-presence 또는 overrides). 실패로 막지 않는다.
 * 산출물이 아니라 경고라 오늘 날짜에 따라 달라져도 결정적 출력에 영향이 없다.
 */
export function staleEstimates(
  groups: Record<string, readonly { id: string; dates: S.ServerDates }[]>,
  today: string = todayKst(),
  days = STALE_ESTIMATE_DAYS,
): string[] {
  const limit = addDays(today, -days);
  const out: string[] = [];
  for (const [kind, items] of Object.entries(groups)) {
    for (const x of items) {
      const est = x.dates.krEstimated;
      if (!x.dates.krDate && est && est <= limit) out.push(`${kind} ${x.id}(예상 ${est})`);
    }
  }
  return out;
}

export function buildAll(today: string = todayKst()): {
  files: OutFile[];
  warnings: string[];
  stale: string[];
} {
  const files: OutFile[] = [];
  const ctx: BuildContext = {
    emit: createEmitter(files),
    warnings: [],
    overrides: loadOverrides(),
  };

  // 여러 단계가 같이 쓰는 원본
  const skills = legacy('skills.json');
  const inheritedSkills = legacy('inherited-skills.json');
  const releases = source('releases.json');
  const racetracks = source('racetracks.json');
  const tracksSrc = source('tracks.json');
  const trackNames = new Map<string, string>(tracksSrc.items.map((t: any) => [t.trackId, t.name]));

  const model = emitOffset(ctx, releases);
  const { cat, catMeta } = emitCatalog(ctx, model, skills, releases);
  const unreleased = unreleasedCardSkills(cat.cards, inheritedSkills);
  const sk = emitSkills(ctx, skills, inheritedSkills, unreleased);
  emitScenarios(ctx);
  emitScenarioSkills(ctx, sk.index);
  const perf = emitPerformance(ctx);
  emitSupportSkillBonus(ctx, perf);
  emitFactors(ctx, unreleased);
  const courses = emitCourses(ctx, racetracks, tracksSrc, trackNames);
  emitRaces(ctx, courses);
  const courseKeys = new Set(courses.map((c) => c.courseKey));
  const competitions = emitCompetitions(ctx, racetracks, trackNames, courseKeys);
  emitMargins(ctx, courseKeys);
  emitGuides(ctx, {
    competitions: new Set(competitions.map((c) => c.id)),
    cards: new Set(cat.cards.map((c) => c.id)),
    supports: new Set(cat.supports.map((c) => c.id)),
    skills: new Set(sk.index.map((x) => x.id)),
  });
  emitScenarioGimmicks(ctx);
  emitFuture(ctx, cat, model, competitions, courses);
  const krEvents = emitTrainingEvents(ctx, cat, sk);
  // cat.supports를 고치므로 supports.json과 교차 검증보다 먼저
  const supportNotes = fillEventSkills(cat, sk, krEvents);
  emitSupports(ctx, cat, catMeta, supportNotes);
  emitSupportSkillOptions(ctx, cat.supports, krEvents);
  crossCheck(cat, sk, perf, ctx.warnings);
  checkEventSkills(cat, sk, krEvents);

  files.sort((a, b) => cmpStr(a.path, b.path));
  files.push(buildManifest(files));

  // 인벤 한국 목록에 있는 항목은 출시(또는 발표)는 확인됐고 공식 날짜만 없다 → 표시해 실제로 확인이 필요한 것과 구분
  const listed = new Set(cat.presenceFilled);
  const stale = staleEstimates(
    { card: cat.cards, support: cat.supports, competition: competitions },
    today,
  ).map((s) => (listed.has(s.replace(/\(.*$/, '')) ? s.replace(/\)$/, ', 인벤 목록 있음)') : s));
  return { files, warnings: ctx.warnings, stale };
}

/** 산출 파일 목록(크기·해시). 경로순으로 정렬된 files를 받는다 */
function buildManifest(files: readonly OutFile[]): OutFile {
  const entries = files.map((f) => ({
    path: f.path,
    bytes: Buffer.byteLength(f.content),
    sha256: sha256(f.content),
    items: f.items,
  }));
  const manifest = {
    schemaVersion: 1 as const,
    contentHash: sha256(entries.map((e) => `${e.path}:${e.sha256}`).join('\n')),
    files: entries,
  };
  S.DataManifest.parse(manifest);
  return { path: 'manifest.json', content: stringify(manifest, true), items: entries.length };
}

function loadOverrides(): KrOverride[] {
  if (!fs.existsSync(OVERRIDES)) return [];
  return fs
    .readdirSync(OVERRIDES)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .flatMap((f) => S.KrOverridesFile.parse(readJson(path.join(OVERRIDES, f))).items);
}
