/**
 * 육성 도우미(T15) 인식 정확도: 합성 육성 녹화를 육성 인식기 파이프라인에 흘리고,
 * 나온 사건을 `@uma/domain/training` 세션 기록으로 바꿔 상태를 만든 뒤 정답과 비교한다(완료 기준 1).
 * 합성 기준이다(실제 게임 화면 아님).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import { createFrameAnalyzer, createPooledOrbMatcher, type OcrEngine } from '@uma/vision';
import {
  buildEventIndex,
  buildSkillDictionary,
  entryFromRecognition,
  matchEventTitle,
  parseTrainingDate,
  replay,
  type TrainingEntry,
  type TrainingState,
} from '@uma/domain/training';
import type {
  ScenarioEventsFile,
  TrainingEventsCommonFile,
  TrainingEventsFile,
} from '@uma/schema/data';
import { loadCv, readTemplates, ROOT, syntheticProfiles } from './harness.ts';

const DATA = path.join(ROOT, 'packages/data/generated');
const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8')) as T;

export interface TrainingTruth {
  deck: { trainee: string; supports: string[]; parents: string[] };
  turns: {
    turn: number;
    dateText: string;
    turnsLeft: number;
    stats: number[];
    pt: number;
    mood: number;
    energy: number;
  }[];
  events: {
    id: string;
    title: string;
    choices: string[];
    hint: { skillId: string; name: string; lv: number };
  }[];
  hints: Record<string, number>;
  skillRows: { id: string; name: string; hintLv: number; cost: number }[];
}

export interface TrainingRun {
  events: RecognitionEvent[];
  kinds: string[];
  ms: number[];
  state: TrainingState;
  log: TrainingEntry[];
}

/** 스킬 사전·덱 이벤트 대조표(공개 데이터) */
function trainingContext(deck: TrainingTruth['deck']) {
  const skills = buildSkillDictionary(
    readJson<{ items: { id: string; name: string; cost: number | null; localized: boolean }[] }>(
      'skills/index.json',
    ).items.map((s) => ({ id: s.id, name: s.name, cost: s.cost })),
  );
  const file = (p: string) =>
    fs.existsSync(path.join(DATA, p)) ? readJson<TrainingEventsFile>(p) : null;
  const events = buildEventIndex({
    supports: deck.supports.map((id) => ({ id, file: file(`events/support/${id}.json`) })),
    chara: { id: deck.trainee, file: file(`events/chara/${deck.trainee}.json`) },
    common: readJson<TrainingEventsCommonFile>('events/common.json'),
    scenario: readJson<ScenarioEventsFile>('events/scenario.json').items,
  });
  return { skills, events };
}

export async function runTraining(
  frames: (() => Promise<{ width: number; height: number; data: Uint8ClampedArray }>)[],
  deck: TrainingTruth['deck'],
  ocr: OcrEngine | null,
  /** 진단 줄 받기(인식기 ctx.debug) */
  debug?: (line: string) => void,
): Promise<TrainingRun> {
  const { cv } = await loadCv();
  const matcher = createPooledOrbMatcher(cv);
  const analyzer = localAnalyzer(
    createFrameAnalyzer({ matcher, templates: async (k) => readTemplates(k) }),
  );
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  const events: RecognitionEvent[] = [];
  const kinds: string[] = [];
  const ms: number[] = [];
  const log: TrainingEntry[] = [];
  let seq = 0;
  const pipeline = createCapturePipeline({
    source: arraySource(frames, { intervalMs: 1000 / 3 }),
    analyzer,
    profiles: syntheticProfiles(),
    registry,
    ocr,
    // 합성 프레임은 바로 앞 프레임과 같을 수 있다: 측정은 모든 프레임을 처리한다
    sampler: { fps: 3, skipSimilar: false },
    ...(debug ? { debug: () => debug } : {}),
    onEvent: (e) => {
      events.push(e);
      const x = entryFromRecognition(e);
      if (x) log.push({ ...x.body, key: x.key, seq: ++seq, at: e.at });
    },
    onFrame: (info, s) => {
      kinds.push(info.kind);
      ms.push(s.lastMs);
    },
  });
  await pipeline.run();
  matcher.dispose();
  return { events, kinds, ms, log, state: replay(log, trainingContext(deck)) };
}

export interface TrainingScore {
  /** 항목 → [맞음, 전체] */
  rows: Record<string, [number, number]>;
  /** 오인식(정답에 없는 것) 수 */
  wrong: Record<string, number>;
}

export function scoreTraining(
  run: TrainingRun,
  truth: TrainingTruth,
  frameKinds: string[],
): TrainingScore {
  const rows: TrainingScore['rows'] = {};
  const wrong: TrainingScore['wrong'] = {};
  const s = run.state;
  rows['화면 판별'] = [run.kinds.filter((k, i) => k === frameKinds[i]).length, run.kinds.length];

  const deckTruth = [truth.deck.trainee, ...truth.deck.supports, ...truth.deck.parents];
  const deckGot = [s.deck.trainee, ...s.deck.supports, ...s.deck.parents];
  rows['덱(육성마·서포트 6·부모 2)'] = [
    deckTruth.filter((id, i) => deckGot[i] === id).length,
    deckTruth.length,
  ];

  const turnOk = { date: 0, stats: 0, pt: 0, mood: 0, energy: 0, left: 0 };
  const moods = ['worst', 'bad', 'normal', 'good', 'best'];
  for (const t of truth.turns) {
    const got = s.turns.find((x) => x.turn === t.turn);
    if (!got) continue;
    if (parseTrainingDate(got.dateText)?.turn === t.turn) turnOk.date++;
    turnOk.stats += t.stats.filter((v, i) => got.stats[i] === v).length;
    if (got.skillPt === t.pt) turnOk.pt++;
    if (got.mood === moods[t.mood]) turnOk.mood++;
    if (got.energy != null && Math.abs(got.energy - t.energy) <= 5) turnOk.energy++;
    if (got.turnsLeft === t.turnsLeft) turnOk.left++;
  }
  const n = truth.turns.length;
  rows['HUD 시기(턴)'] = [turnOk.date, n];
  rows['HUD 스탯 칸'] = [turnOk.stats, n * 5];
  rows['HUD 스킬 Pt'] = [turnOk.pt, n];
  rows['HUD 의욕'] = [turnOk.mood, n];
  rows['HUD 체력(±5)'] = [turnOk.energy, n];
  rows['HUD 남은 턴'] = [turnOk.left, n];
  wrong['HUD 턴'] = s.turns.filter((x) => !truth.turns.some((t) => t.turn === x.turn)).length;

  const truthEvents = new Set(truth.events.map((e) => e.id));
  const seen = Object.keys(s.seen);
  rows['이벤트(제목 → DB)'] = [seen.filter((id) => truthEvents.has(id)).length, truthEvents.size];
  wrong['이벤트'] =
    seen.filter((id) => !truthEvents.has(id)).length +
    s.unresolved.filter((u) => u.kind === 'event').length;

  const ctx = trainingContext(truth.deck);
  const evRecs = new Map<string, Extract<RecognitionEvent, { type: 'training-event' }>>();
  for (const e of run.events) if (e.type === 'training-event') evRecs.set(e.key, e);
  let choicesOk = 0;
  for (const t of truth.events) {
    const rec = [...evRecs.values()].find(
      (e) => matchEventTitle(ctx.events, e.title)[0]?.id === t.id,
    );
    if (rec && rec.choices.length === t.choices.length) choicesOk++;
  }
  rows['이벤트 선택지 수'] = [choicesOk, truth.events.length];

  // 힌트: 스킬 화면을 보기 전(힌트 문구만) / 최종(스킬 화면 반영)
  const hintOnly = replay(
    run.log.filter((e) => e.kind !== 'skill-seen'),
    trainingContext(truth.deck),
  );
  const truthHints = Object.entries(truth.hints);
  rows['힌트 문구 → 스킬·Lv'] = [
    truthHints.filter(([id, lv]) => hintOnly.hints[id]?.hintLv === lv).length,
    truthHints.length,
  ];
  wrong['힌트 문구'] =
    Object.keys(hintOnly.hints).filter((id) => !truth.hints[id]).length +
    hintOnly.unresolved.filter((u) => u.kind === 'hint').length;
  rows['힌트 최종(스킬 화면 반영)'] = [
    truthHints.filter(([id, lv]) => s.hints[id]?.hintLv === lv).length,
    truthHints.length,
  ];
  wrong['힌트 최종'] = Object.keys(s.hints).filter((id) => !truth.hints[id]).length;

  const skillRecs = new Map<string, Extract<RecognitionEvent, { type: 'training-skill' }>>();
  for (const e of run.events) if (e.type === 'training-skill') skillRecs.set(e.key, e);
  const got = [...skillRecs.values()].map((e) => ({
    id: e.name ? (ctx.skills.match(e.name)?.skill.id ?? null) : null,
    e,
  }));
  const rowIds = new Map(truth.skillRows.map((r) => [r.id, r]));
  const found = new Set(got.filter((g) => g.id && rowIds.has(g.id)).map((g) => g.id));
  rows['스킬 화면 줄(이름)'] = [found.size, truth.skillRows.length];
  rows['스킬 화면 힌트 Lv'] = [
    got.filter((g) => g.id && rowIds.has(g.id) && (g.e.hintLv ?? 0) === rowIds.get(g.id)!.hintLv)
      .length,
    truth.skillRows.length,
  ];
  wrong['스킬 줄'] = got.filter((g) => !g.id || !rowIds.has(g.id)).length;
  return { rows, wrong };
}
