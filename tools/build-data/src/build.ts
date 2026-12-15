/**
 * 앱 데이터 빌드: legacy/dist/data + tools/build-data/sources + overrides → packages/data/generated
 * 같은 입력이면 바이트 단위로 같은 출력을 만든다(시각·난수·환경 의존 없음).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import * as S from '@uma/schema/data';
import type { FileMeta, KrJpOffsetModel, KrOverride, TrainingEventsFile } from '@uma/schema/data';
import { GENERATED, LEGACY_DATA, OVERRIDES, SOURCES } from './paths';
import {
  TRAINING_EVENTS_COMMON_PATH,
  coursePath,
  guidePath,
  marginsPath,
  trainingEventsPath,
} from '@uma/data';
import { addDays, isoToKstDate, makeKrEstimator, todayKst } from '@uma/data/server-date';
import { cmpStr, readJson, sha256, stringify, writeFile } from './util';
import { buildCatalog } from './steps/catalog';
import { buildSkills } from './steps/skills';
import { buildPerformance } from './steps/performance';
import { buildAffinity, buildFactorCatalog, buildFactorDetails } from './steps/misc';
import { buildCompetitions } from './steps/competitions';
import { buildCourses } from './steps/courses';
import { buildRaces } from './steps/races';
import type { RacesSource } from './collect/races';
import { MARGINS_SCOPE, buildMargins } from './steps/margins';
import { UTOOLS_MARGINS_DIR, type UtoolsMarginsSource } from './collect/utools-margins';
import { UTOOLS_BASE } from './collect/utools-parse';
import { fitKrJpOffset } from './steps/offset';
import { applyOverrides } from './steps/overrides';
import { attachPrevIds, buildFuture, cardNames, type FutureIdAliases } from './steps/future';
import { mapSheetBanners, type MapCandidate } from './future/banner-map';
import { parseBannerName } from './future/sheet';
import { KrNoticesFile } from './future/kr-notices';
import { buildTrainingEvents } from './steps/training-events';
import { mergeEventSkills, missingEventSkills } from './steps/event-skills';
import {
  checkGuide,
  convertLegacyCampaign,
  convertLegacyRevision,
  guideEntry,
  readAuthoredGuides,
  type GuideRefs,
} from './steps/guides';

export interface OutFile {
  path: string;
  content: string;
  items: number | null;
}

const legacy = (f: string) => readJson(path.join(LEGACY_DATA, f));
const source = (f: string) => readJson(path.join(SOURCES, f));

const GT = 'GameTora';
const UT = 'ウマ娘.攻略.tools';
/** 원본 수집 시각(ISO) → KST 날짜 */
const kstDay = (v: unknown): string | undefined =>
  typeof v === 'string' && v ? isoToKstDate(v) : undefined;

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
  const warnings: string[] = [];
  const emit = <T extends z.ZodTypeAny>(
    rel: string,
    schema: T,
    value: z.input<T>,
    opts: { pretty?: boolean; items?: number | null } = {},
  ) => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      throw new Error(
        `스키마 검증 실패: ${rel}\n${parsed.error.issues
          .slice(0, 10)
          .map((i) => `  ${i.path.join('.')}: ${i.message}`)
          .join('\n')}`,
      );
    }
    if (files.some((f) => f.path === rel)) throw new Error(`산출 경로 중복: ${rel}`);
    const v = value as any;
    files.push({
      path: rel,
      content: stringify(value, opts.pretty),
      items:
        opts.items !== undefined ? opts.items : Array.isArray(v?.items) ? v.items.length : null,
    });
  };

  // ── 원본 ──────────────────────────────────────────────
  const catalog = legacy('catalog.json');
  const ko = legacy('ko.json');
  const skills = legacy('skills.json');
  const skillDetails = legacy('skill-details.json');
  const releases = source('releases.json');
  // 인벤 한국 목록 스냅숏(collect kr-presence). 없으면 보충하지 않는다
  const presence = fs.existsSync(path.join(SOURCES, 'kr-presence.json'))
    ? source('kr-presence.json')
    : null;
  const racetracks = source('racetracks.json');
  const tracksSrc = source('tracks.json');
  const krCms = source('kr-champions-meetings.json');
  const trackNames = new Map<string, string>(tracksSrc.items.map((t: any) => [t.trackId, t.name]));

  // ── 한·일 격차 모델 ───────────────────────────────────
  const pairs = [...releases.cards, ...releases.supports]
    .filter((r: any) => r.jp && r.kr)
    .map((r: any) => ({ jp: r.jp, kr: r.kr }));
  const fitted = fitKrJpOffset(pairs);
  const model: KrJpOffsetModel = {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${GT} 카드·서포트 출시일(일본/한국)`,
          url: 'https://gametora.com/ko/umamusume',
          checkedAt: releases.collectedAt,
        },
      ],
      notes: [
        `근거 쌍 ${pairs.length}개(육성 카드 + 서포트 카드). 사용자 보정은 런타임에서 기준점을 추가해 적용한다.`,
      ],
    },
    ...fitted,
  };
  emit('kr-jp-offset.json', S.KrJpOffsetModel, model, {
    pretty: true,
    items: model.anchors.length,
  });

  // ── 카탈로그 ──────────────────────────────────────────
  const cat = buildCatalog({ catalog, ko, skills, releases, model, presence });
  warnings.push(...cat.warnings);
  const overrides = loadOverrides();
  applyOverrides(
    overrides,
    { card: cat.cards, support: cat.supports },
    warnings,
    makeKrEstimator(model),
  );

  const catMeta: FileMeta = {
    sources: [
      { name: `${UT} (일본 DB)`, url: catalog.source, checkedAt: kstDay(catalog.collectedAt) },
      { name: `${GT} 한국어 명칭·출시일`, url: ko.source, checkedAt: kstDay(ko.collectedAt) },
      ...(presence
        ? [
            {
              name: '인벤 이벤트 선택지 검색기 목록(한국 출시 여부)',
              url: presence.source,
              checkedAt: presence.checkedAt,
            },
          ]
        : []),
    ],
    notes: [
      'dates.krDate = 한국 출시일, jpDate = 일본 출시일, krEstimated = 한국 미출시 항목의 격차 모델 예상일',
      ...(cat.presenceFilled.length
        ? [
            `다음 항목은 한국 출시일 원본이 없고 인벤 한국 목록(발표·출시분)에만 있어 krEstimated에 격차 모델 추정일을 넣었다(확정 아님). 공식 날짜가 확인되면 overrides로 krDate를 적는다: ${cat.presenceFilled.join(', ')}`,
          ]
        : []),
    ],
  };
  emit('characters.json', S.CharactersFile, {
    schemaVersion: 1,
    meta: catMeta,
    items: cat.characters,
  });
  emit('cards.json', S.CardsFile, { schemaVersion: 1, meta: catMeta, items: cat.cards });
  // supports.json은 한국 이벤트 스킬을 합친 뒤(육성 이벤트 단계) 쓴다

  // ── 스킬 ──────────────────────────────────────────────
  const inheritedSrc = legacy('inherited-skills.json');
  const sk = buildSkills(skills, skillDetails, inheritedSrc);
  warnings.push(...sk.warnings);
  applyOverrides(overrides, { skill: sk.index }, warnings);
  const skMeta: FileMeta = {
    sources: [
      { name: `${GT} 스킬(한국 서버)`, url: skills.source, checkedAt: kstDay(skills.collectedAt) },
      { name: `${GT} 스킬 상세`, url: skillDetails.sourceData, checkedAt: skillDetails.checkedAt },
    ],
    notes: [...(skillDetails.notes ?? [])],
  };
  emit('skills/index.json', S.SkillIndexFile, { schemaVersion: 1, meta: skMeta, items: sk.index });
  emit('skills/details.json', S.SkillDetailsFile, {
    schemaVersion: 1,
    meta: skMeta,
    items: sk.details,
  });
  emit('skills/conditions.json', S.SkillConditionsFile, {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${GT} 스킬 조건 정의`,
          url: skillDetails.source,
          checkedAt: skillDetails.checkedAt,
        },
      ],
    },
    items: sk.conditions,
  });
  emit('inherited-skills.json', S.InheritedSkillsFile, {
    schemaVersion: 1,
    meta: { sources: [{ name: `${GT} 계승 스킬`, url: inheritedSrc.source }] },
    items: sk.inherited,
  });

  // ── 육성 시나리오(T15 TRN-01): 손으로 정리한 원본 그대로, 출처는 meta.sources ──
  const scenarioSrc = source('scenarios.json');
  emit(
    'scenarios.json',
    S.ScenariosFile,
    {
      schemaVersion: 1,
      meta: { sources: scenarioSrc.sources, notes: [scenarioSrc.note] },
      items: [...scenarioSrc.items].sort((a: any, b: any) => a.order - b.order),
    },
    { pretty: true },
  );

  // ── 서포트 성능 ───────────────────────────────────────
  const lbSrc = source('limit-break.json');
  const limitBreak: S.LimitBreakFile = {
    schemaVersion: 1,
    meta: {
      sources: lbSrc.evidence.map((e: any) => ({
        name: e.name,
        url: e.url,
        checkedAt: e.checkedAt,
      })),
      notes: [
        'levels[i] = 돌파 i(0~4)의 레벨 상한. 돌파마다 +5. R·SR은 계산 때 풀돌 가정(02 문서 4.1.1)',
      ],
    },
    items: lbSrc.items,
  };
  emit('limit-break.json', S.LimitBreakFile, limitBreak, { pretty: true });
  const perfSrc = legacy('support-performance.json');
  const perf = buildPerformance(
    perfSrc,
    new Map(limitBreak.items.map((r) => [r.rarity, r.levels])),
  );
  const perfMeta: FileMeta = {
    sources: [
      {
        name: `${UT} 서포트 효과표`,
        url: 'https://xn--gck1f423k.xn--1bvt37a.tools',
        checkedAt: perfSrc.checkedAt,
      },
    ],
    notes: [
      'levels[i] = 돌파 i(0~4)의 레벨(limit-break.json). R·SR은 계산 때 풀돌(마지막 값) 가정',
      ...perf.notes,
      `지표: ${perf.metrics.map((m) => `${m.key}=${m.label}(${m.unit})`).join(', ')}`,
    ],
  };
  emit('support-performance.json', S.SupportPerformanceFile, {
    schemaVersion: 1,
    meta: perfMeta,
    items: perf.slim,
  });
  emit('support-performance-detail.json', S.SupportPerformanceDetailFile, {
    schemaVersion: 1,
    meta: perfMeta,
    items: perf.detail,
  });

  // ── 상성·인자 ─────────────────────────────────────────
  const aff = legacy('affinity.json');
  emit('affinity.json', S.AffinityFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ name: `${GT} 상성(한국 서버)`, url: aff.source, checkedAt: aff.checkedAt }],
    },
    items: buildAffinity(aff),
  });
  const fcat = legacy('factor-catalog.json');
  const fc = buildFactorCatalog(fcat);
  emit('factor-catalog.json', S.FactorCatalogFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ name: '인벤·GameTora·gacha-data 인자 분류', checkedAt: fcat.checkedAt }],
      notes: fc.notes,
    },
    items: fc.items,
    raceNames: fc.raceNames,
    specialFactorCounts: fc.specialFactorCounts,
  });
  const fdet = legacy('factor-details.json');
  emit('factor-details.json', S.FactorDetailsFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ name: `${GT} 인자 효과`, url: fdet.source, checkedAt: fdet.checkedAt }],
      notes: [...(fdet.notes ?? [])],
    },
    items: buildFactorDetails(fdet),
  });

  // ── 코스 ──────────────────────────────────────────────
  const courses = buildCourses(racetracks.tracks, trackNames);
  const courseMeta: FileMeta = {
    sources: [
      { name: `${GT} 경기장 코스`, url: racetracks.source, checkedAt: racetracks.collectedAt },
    ],
  };
  for (const c of courses) {
    emit(
      coursePath(c.courseKey),
      S.CourseFile,
      { schemaVersion: 1, meta: courseMeta, course: c },
      { items: null },
    );
  }
  // ── 레이스 목록(T06) ──────────────────────────────────
  const racesSrc = source('races.json') as RacesSource;
  const races = buildRaces(
    racesSrc,
    new Map(courses.map((c) => [c.courseKey, { trackId: c.trackId, length: c.length }])),
  );
  emit('races.json', S.RacesFile, {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${GT} 레이스 목록·육성 일정`,
          url: racesSrc.source,
          checkedAt: racesSrc.collectedAt,
        },
      ],
      notes: races.notes,
    },
    items: races.items,
  });
  emit('courses/index.json', S.CoursesIndex, {
    schemaVersion: 1,
    meta: {
      ...courseMeta,
      notes: [
        '경기장 한국어 이름은 GameTora 스킬 명칭에서 추출. verified=false인 경기장은 한국 미출시 임시 표기',
      ],
    },
    tracks: tracksSrc.items.map((t: any) => ({
      trackId: t.trackId,
      name: t.name,
      nameJa: t.nameJa,
    })),
    items: courses.map((c) => ({
      courseKey: c.courseKey,
      trackId: c.trackId,
      length: c.length,
      terrain: c.terrain,
      turn: c.turn,
      inout: c.inout,
      distanceCategory: c.distanceCategory,
      file: coursePath(c.courseKey),
    })),
  });

  // ── 대회 ──────────────────────────────────────────────
  const events = legacy('events.json');
  const competitions = buildCompetitions(events, krCms, racetracks.tracks, trackNames);
  applyOverrides(overrides, { competition: competitions }, warnings);
  const courseKeys = new Set(courses.map((c) => c.courseKey));
  for (const c of competitions)
    if (!courseKeys.has(c.courseKey)) throw new Error(`대회 ${c.id}: 없는 코스 ${c.courseKey}`);
  emit(
    'competitions.json',
    S.CompetitionsFile,
    {
      schemaVersion: 1,
      meta: {
        sources: [
          {
            name: `${GT} 한국 서버 챔피언스 미팅 일정`,
            url: krCms.source,
            checkedAt: krCms.collectedAt,
          },
          {
            name: '카카오게임즈 공식 안내(금지 스킬)·legacy events.json',
            checkedAt: events.checkedAt,
          },
        ],
        notes: ['날짜는 한국 서버(KST). status=estimated는 공식 공지 전 예상 일정'],
      },
      items: competitions,
    },
    { pretty: true },
  );

  // ── 마신차 ────────────────────────────────────────────
  // sources/utools-margins/{courseKey}.json(collect utools-margins가 받은 행) → margins/{courseKey}.json
  const marginSources = fs.existsSync(UTOOLS_MARGINS_DIR)
    ? fs
        .readdirSync(UTOOLS_MARGINS_DIR)
        .filter((f) => /^\d+\.json$/.test(f))
        .map((f) => readJson<UtoolsMarginsSource>(path.join(UTOOLS_MARGINS_DIR, f)))
        .sort((a, b) => Number(a.courseKey) - Number(b.courseKey))
    : [];
  const marginIndex: { courseKey: string; file: string; rows: number }[] = [];
  let marginsChecked = '';
  for (const src of marginSources) {
    const m = buildMargins(src);
    if (!courseKeys.has(m.courseKey)) throw new Error(`마신차: 없는 코스 ${m.courseKey}`);
    if (m.checkedAt > marginsChecked) marginsChecked = m.checkedAt;
    emit(marginsPath(m.courseKey), S.MarginsFile, {
      schemaVersion: 1,
      meta: { sources: [{ name: `${UT} 스킬 마신차`, url: m.source, checkedAt: m.checkedAt }] },
      courseKey: m.courseKey,
      scope: m.scope,
      assumptions: m.assumptions,
      coverage: m.coverage,
      items: m.items,
    });
    marginIndex.push({
      courseKey: m.courseKey,
      file: marginsPath(m.courseKey),
      rows: m.items.length,
    });
  }
  emit('margins/index.json', S.MarginsIndex, {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${UT} 스킬 마신차`,
          url: UTOOLS_BASE,
          ...(marginsChecked ? { checkedAt: marginsChecked } : {}),
        },
      ],
      notes: [MARGINS_SCOPE],
    },
    items: marginIndex,
  });

  // ── 공략(T08) ─────────────────────────────────────────
  // legacy 공략 2종은 변환하고, sources/guides/{eventId}/{slug}.json(직접 작성)을 모은다.
  // 같은 키면 직접 작성한 파일이 이긴다. 매니페스트는 키 순서.
  const guideRefs: GuideRefs = {
    competitions: new Set(competitions.map((c) => c.id)),
    cards: new Set(cat.cards.map((c) => c.id)),
    supports: new Set(cat.supports.map((c) => c.id)),
    skills: new Set(sk.index.map((x) => x.id)),
  };
  const guideInputs = new Map<string, { value: unknown; where: string }>();
  for (const [f, convert] of [
    ['cm39-guide.json', convertLegacyCampaign],
    ['leader-guide-6191261.json', convertLegacyRevision],
  ] as const) {
    const g = convert(legacy(f));
    guideInputs.set(g.key, { value: g, where: `legacy/${f}` });
  }
  for (const a of readAuthoredGuides(path.join(SOURCES, 'guides')))
    guideInputs.set(a.key, { value: a.value, where: path.relative(SOURCES, a.file) });
  const guides: S.GuideFile[] = [];
  for (const [key, { value, where }] of [...guideInputs].sort(([a], [b]) => cmpStr(a, b))) {
    const parsed = S.GuideFile.safeParse(value);
    if (!parsed.success)
      throw new Error(
        `공략 형식 오류: ${where}\n${parsed.error.issues
          .slice(0, 10)
          .map((i) => `  ${i.path.join('.')}: ${i.message}`)
          .join('\n')}`,
      );
    if (parsed.data.key !== key) throw new Error(`공략 ${where}: key는 파일 경로와 같은 '${key}'`);
    const errors = checkGuide(parsed.data, guideRefs);
    if (errors.length) throw new Error(errors.join('\n'));
    guides.push(parsed.data);
    emit(guidePath(key), S.GuideFile, parsed.data, { items: null });
  }
  emit(
    'guides/manifest.json',
    S.GuidesManifest,
    {
      schemaVersion: 1,
      meta: {
        sources: [{ name: '커뮤니티 공략(디시 우마무스메 갤러리 등)' }],
        notes: [
          '공략 본문은 GuideFile v3(v2도 읽힘). 새 공략은 tools/build-data/sources/guides/{eventId}/{slug}.json에 추가(packages/features/guides/README.md)',
        ],
      },
      items: guides.map((g) => guideEntry(g, guidePath(g.key))),
    },
    { pretty: true },
  );

  // ── 시나리오 기믹 공략(GDE-04, T08) ───────────────────
  // 원본은 sources/scenario-gimmicks.json(직접 작성). 없으면 빈 목록. 시나리오 순서 → 시점 순서로 정렬
  const gimmickSrc = path.join(SOURCES, 'scenario-gimmicks.json');
  const gimmicks: S.ScenarioGimmick[] = fs.existsSync(gimmickSrc) ? readJson(gimmickSrc).items : [];
  emit(
    'guides/scenario-gimmicks.json',
    S.ScenarioGimmicksFile,
    {
      schemaVersion: 1,
      meta: {
        sources: [{ name: '공개 공략 요약(인벤·나무위키 등, 항목마다 원문 링크)' }],
        notes: [
          '원문 문장을 옮기지 않고 항목으로 요약. 기믹마다 source·checkedAt 필수. 작성법은 packages/features/guides/README.md',
        ],
      },
      items: [...gimmicks].sort((a, b) => cmpStr(a.scenarioId, b.scenarioId) || cmpStr(a.id, b.id)),
    },
    { pretty: true },
  );

  // ── 미래시(T14) ───────────────────────────────────────
  const futureSrc = (f: string) => {
    const p = path.join(SOURCES, 'future', f);
    return fs.existsSync(p) ? readJson(p) : null;
  };
  // 시트 픽업 약칭 → 도감 id(자동 추정 + 보정 표)
  const krOf = (d: { krDate: string | null; krEstimated: string | null }) =>
    d.krDate ?? d.krEstimated;
  const mapCandidates: MapCandidate[] = [
    ...cat.cards
      .filter((c) => c.rarity >= 2)
      .map((c) => ({
        id: c.id,
        kind: 'card' as const,
        name: c.name ?? c.nameJa,
        krDate: krOf(c.dates),
      })),
    ...cat.supports
      .filter((c) => c.rarity === 3)
      .map((c) => ({
        id: c.id,
        kind: 'support' as const,
        name: c.name ?? c.nameJa,
        type: c.type,
        krDate: krOf(c.dates),
      })),
  ];
  const sheetBanners = S.FutureBannersFile.parse(futureSrc('banners.json'));
  const targetFix = futureSrc('banner-targets.json')?.items ?? [];
  const mappedBanners = mapSheetBanners(
    sheetBanners.items,
    mapCandidates,
    targetFix,
    parseBannerName,
  );
  const mr = mappedBanners.report;
  if (mr.unmapped.length)
    warnings.push(
      `미래시 픽업 약칭 미매핑 ${mr.unmapped.length}건(sources/future/banner-targets.json에 보정): ${mr.unmapped
        .map((u) => `${u.start} ${u.nickname}`)
        .join(', ')}`,
    );
  const fut = buildFuture(
    {
      income: futureSrc('income.json'),
      banners: {
        ...sheetBanners,
        meta: {
          ...sheetBanners.meta,
          notes: [
            ...(sheetBanners.meta.notes ?? []),
            `픽업 대상 매핑 ${mr.mapped}/${mr.total}(이름 ${mr.byReason.name}, 하나 남음 ${mr.byReason.only}, 보정 ${mr.byReason.manual}), 대상 아님 ${mr.excluded.length}, 미매핑 ${mr.unmapped.length}${mr.unmapped.length ? `: ${mr.unmapped.map((u) => `${u.start} ${u.nickname}`).join(', ')}` : ''}`,
          ],
        },
        items: mappedBanners.banners,
      },
      gachaRules: futureSrc('gacha-rules.json'),
      news: futureSrc('news-notices.json'),
      kr: futureSrc('kr-notices.json') ? KrNoticesFile.parse(futureSrc('kr-notices.json')) : null,
    },
    model,
    cardNames(cat.cards, cat.supports),
  );
  // 날짜 없는 id로 바꾸기 전 id(고정 표) → prevIds. 저장된 뽑기 계획·숨김을 옮길 때 쓴다
  const aliases = (futureSrc('id-aliases.json') as FutureIdAliases | null) ?? {
    banners: {},
    income: {},
  };
  fut.income.items = attachPrevIds(fut.income.items, aliases.income, '미래시 수입원', warnings);
  fut.banners.items = attachPrevIds(fut.banners.items, aliases.banners, '미래시 픽업', warnings);
  emit('future/income.json', S.FutureIncomeFile, fut.income);
  emit('future/banners.json', S.FutureBannersFile, fut.banners, { pretty: true });
  emit('future/events.json', S.FutureEventsFile, fut.events, { pretty: true });
  emit('future/gacha-rules.json', S.GachaRulesFile, fut.gachaRules, { pretty: true });
  // ── 육성 이벤트(한국어, 인벤) ─────────────────────────
  const skillIdSet = new Set(sk.index.map((s) => s.id));
  let supportEvents = new Map<string, TrainingEventsFile>();
  const supportNotes: string[] = [];
  const krEventsDir = path.join(SOURCES, 'training-events-kr');
  if (fs.existsSync(krEventsDir)) {
    const kr = (k: string) => readJson(path.join(krEventsDir, `${k}.json`));
    const te = buildTrainingEvents(
      { chara: kr('chara'), support: kr('support'), common: kr('common') },
      { cards: cat.cards, supports: cat.supports, skills: sk.index },
    );
    warnings.push(...te.warnings);
    for (const o of te.owners)
      emit(trainingEventsPath(o.kind, o.file.owner.id), S.TrainingEventsFile, o.file);
    emit(TRAINING_EVENTS_COMMON_PATH, S.TrainingEventsCommonFile, te.common);
    // 서포트 이벤트에 나오는 스킬 중 hint/event 목록에 없는 것을 eventSkills에 합친다(T07)
    supportEvents = new Map(
      te.owners.filter((o) => o.kind === 'support').map((o) => [o.file.owner.id, o.file]),
    );
    const merged = mergeEventSkills(cat.supports, supportEvents, skillIdSet);
    if (merged.length)
      supportNotes.push(
        `eventSkills 보충(인벤 한국 이벤트 데이터 ${te.common.meta.sources[0]?.checkedAt ?? ''}, 일본 DB 목록에 없던 스킬) ${merged.length}장: ${merged.map((m) => `${m.supportId}(${m.added.join('·')})`).join(', ')}`,
      );
    // 제목 색인(덱을 모를 때 대조): 주인 파일 순서 그대로, id 중복 없음
    emit('events/titles.json', S.TrainingEventTitlesFile, {
      schemaVersion: 1,
      meta: {
        ...te.common.meta,
        notes: ['서포트·육성마 이벤트의 id·제목·주인만 모은 색인(T15, 덱을 모를 때 제목 대조)'],
      },
      attribution: te.common.attribution,
      items: te.owners.flatMap((o) =>
        o.file.items.map((e) => ({
          id: e.id,
          nameKo: e.nameKo,
          owner: o.kind,
          ownerId: o.file.owner.id,
        })),
      ),
    });
  } else {
    warnings.push(
      '육성 이벤트 소스 없음(sources/training-events-kr): collect training-events --source inven 필요',
    );
  }

  emit('supports.json', S.SupportsFile, {
    schemaVersion: 1,
    meta: { ...catMeta, notes: [...(catMeta.notes ?? []), ...supportNotes] },
    items: cat.supports,
  });

  // ── 교차 검증 ─────────────────────────────────────────
  crossCheck(cat, sk, perf, warnings);
  // check:data 규칙: 서포트 이벤트 스킬이 hint/event 목록에서 빠지면 실패
  const missing = missingEventSkills(cat.supports, supportEvents, skillIdSet);
  if (missing.length)
    throw new Error(`서포트 이벤트 스킬이 hintSkills·eventSkills에 없음: ${missing.join(', ')}`);

  files.sort((a, b) => cmpStr(a.path, b.path));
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
  files.push({ path: 'manifest.json', content: stringify(manifest, true), items: entries.length });
  // 인벤 한국 목록에 있는 항목은 출시(또는 발표)는 확인됐고 공식 날짜만 없다 → 표시해 실제로 확인이 필요한 것과 구분
  const listed = new Set(cat.presenceFilled);
  const stale = staleEstimates(
    { card: cat.cards, support: cat.supports, competition: competitions },
    today,
  ).map((s) => (listed.has(s.replace(/\(.*$/, '')) ? s.replace(/\)$/, ', 인벤 목록 있음)') : s));
  return { files, warnings, stale };
}

function loadOverrides(): KrOverride[] {
  if (!fs.existsSync(OVERRIDES)) return [];
  return fs
    .readdirSync(OVERRIDES)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .flatMap((f) => S.KrOverridesFile.parse(readJson(path.join(OVERRIDES, f))).items);
}

function crossCheck(
  cat: ReturnType<typeof buildCatalog>,
  sk: ReturnType<typeof buildSkills>,
  perf: ReturnType<typeof buildPerformance>,
  warnings: string[],
): void {
  const chars = new Set(cat.characters.map((c) => c.id));
  for (const c of cat.cards)
    if (!chars.has(c.characterId)) throw new Error(`card ${c.id}: 없는 캐릭터 ${c.characterId}`);
  const skillIds = new Set(sk.index.map((s) => s.id));
  let missingSkill = 0;
  for (const c of cat.cards)
    for (const list of Object.values(c.skills))
      for (const id of list) if (!skillIds.has(id)) missingSkill++;
  for (const s of cat.supports)
    for (const id of [...s.hintSkills, ...s.eventSkills]) if (!skillIds.has(id)) missingSkill++;
  if (missingSkill)
    warnings.push(`카드·서포트가 참조하는 스킬 중 스킬 인덱스에 없는 것: ${missingSkill}건`);
  const supportIds = new Set(cat.supports.map((s) => s.id));
  for (const p of perf.slim)
    if (!supportIds.has(p.id)) throw new Error(`support-performance ${p.id}: 없는 서포트`);
  const perfIds = new Set(perf.slim.map((p) => p.id));
  const noPerf = cat.supports.filter((s) => !perfIds.has(s.id)).map((s) => s.id);
  if (noPerf.length) warnings.push(`성능 자료 없는 서포트: ${noPerf.join(', ')}`);
}

/** 출력 폴더를 산출물로 맞춘다(생성 목록에 없는 파일은 지운다). */
export function writeAll(files: OutFile[], root = GENERATED): { written: number; removed: number } {
  const want = new Set(files.map((f) => f.path));
  let removed = 0;
  for (const rel of listFiles(root)) {
    if (!want.has(rel)) {
      fs.rmSync(path.join(root, rel));
      removed++;
    }
  }
  let written = 0;
  for (const f of files) {
    const abs = path.join(root, f.path);
    if (fs.existsSync(abs) && fs.readFileSync(abs, 'utf8') === f.content) continue;
    writeFile(abs, f.content);
    written++;
  }
  return { written, removed };
}

/** root 아래 모든 파일의 상대 경로('/' 구분) */
function listFiles(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const walk = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  return walk(root).map((abs) => path.relative(root, abs).split(path.sep).join('/'));
}

/** 디스크의 산출물이 지금 빌드 결과와 같은지(결정적 출력·커밋 누락·남은 옛 파일 확인). */
export function diffAll(files: OutFile[], root = GENERATED): string[] {
  const diffs: string[] = [];
  const want = new Set(files.map((f) => f.path));
  for (const rel of listFiles(root)) if (!want.has(rel)) diffs.push(`남은 파일: ${rel}`);
  for (const f of files) {
    const abs = path.join(root, f.path);
    if (!fs.existsSync(abs)) diffs.push(`없음: ${f.path}`);
    else if (fs.readFileSync(abs, 'utf8') !== f.content) diffs.push(`다름: ${f.path}`);
  }
  return diffs;
}
