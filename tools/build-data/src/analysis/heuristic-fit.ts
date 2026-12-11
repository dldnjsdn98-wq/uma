/**
 * 휴리스틱 평가기 계수 재검토(GOAL-03): 수집 마신차가 있는 모든 코스·각질에서
 * 휴리스틱 특징(효과 × 조건 적합도)과 실측 마신의 최소제곱(절편 없음)을 맞춘다.
 *
 *   pnpm --filter @uma/build-data fit-heuristic [--out <보고서.md>]
 *
 * 앱 코드와 같은 경로(buildGoalProfile)로 발동 구간·효과·적합도를 계산하고, 평가기 자리에서 특징을 기록한다.
 * 회복 스킬(healPct > 0)·발동 구간 없음·실측 없음은 뺀다(회복은 필요량 기준 별도 식).
 */
import fs from 'node:fs';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { buildSkillIndex } from '@uma/domain/skills';
import {
  HEURISTIC,
  buildGoalProfile,
  conditionFitness,
  spanLength,
  type GoalData,
  type SkillValuator,
} from '@uma/domain/goal';
import type { Goal } from '@uma/schema/goal';

const FEATURES = ['speed', 'current', 'accel', 'stat', 'minorStat'] as const;
type Feature = (typeof FEATURES)[number];
const CATEGORY = { 1: '단거리', 2: '마일', 3: '중거리', 4: '장거리' } as Record<number, string>;
const PACES = ['1', '2', '3', '4'] as const;

interface Sample {
  course: string;
  category: number;
  style: string;
  x: number[];
  y: number;
}

/** 정규방정식(작은 차원) */
function leastSquares(samples: readonly Sample[]): number[] {
  const k = FEATURES.length;
  const a = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  for (const s of samples)
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) a[i]![j]! += s.x[i]! * s.x[j]!;
      a[i]![k]! += s.x[i]! * s.y;
    }
  // 가우스 소거(부분 피벗)
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    const d = a[c]![c]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let j = c; j <= k; j++) a[c]![j]! /= d;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = a[r]![c]!;
      for (let j = c; j <= k; j++) a[r]![j]! -= f * a[c]![j]!;
    }
  }
  return a.map((row) => row[k]!);
}

const predict = (coef: readonly number[], s: Sample) =>
  Math.max(
    0,
    s.x.reduce((t, v, i) => t + v * coef[i]!, 0),
  );

function rank(xs: readonly number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  // 동점은 평균 순위
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    for (let t = i; t <= j; t++) r[idx[t]![1]] = (i + j) / 2;
    i = j + 1;
  }
  return r;
}
function pearson(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}
const spearman = (a: readonly number[], b: readonly number[]) => pearson(rank(a), rank(b));

export interface ErrorStats {
  n: number;
  mae: number;
  rmse: number;
  bias: number;
  /** 코스·각질별 순위 상관의 평균 */
  rho: number;
}

function errors(coef: readonly number[], samples: readonly Sample[]): ErrorStats {
  let ae = 0;
  let se = 0;
  let bias = 0;
  for (const s of samples) {
    const e = predict(coef, s) - s.y;
    ae += Math.abs(e);
    se += e * e;
    bias += e;
  }
  const groups = new Map<string, Sample[]>();
  for (const s of samples) {
    const key = `${s.course}:${s.style}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const rhos = [...groups.values()]
    .filter((g) => g.length >= 10)
    .map((g) =>
      spearman(
        g.map((s) => predict(coef, s)),
        g.map((s) => s.y),
      ),
    );
  const n = samples.length || 1;
  return {
    n: samples.length,
    mae: ae / n,
    rmse: Math.sqrt(se / n),
    bias: bias / n,
    rho: rhos.length ? rhos.reduce((t, v) => t + v, 0) / rhos.length : 0,
  };
}

export async function collectSamples(): Promise<Sample[]> {
  const data = createDataClient({ fetchJson: readFromDirectory() });
  const [idx, details, comps, courses, marginsIndex] = await Promise.all([
    data.load('skillIndex'),
    data.load('skillDetails'),
    data.load('competitions'),
    data.load('coursesIndex'),
    data.load('marginsIndex'),
  ]);
  const index = buildSkillIndex(idx, details);
  const detailMap = new Map(details.items.map((d) => [d.id, d]));
  const category = new Map(courses.items.map((c) => [c.courseKey, c.distanceCategory]));
  const samples: Sample[] = [];
  for (const { courseKey } of marginsIndex.items) {
    const [course, margins] = await Promise.all([data.course(courseKey), data.margins(courseKey)]);
    if (!margins) continue;
    const measured = new Map(margins.items.map((r) => [`${r.skillId}:${r.style}`, r.lengths]));
    const gd: GoalData = {
      skills: index.all,
      details: detailMap,
      competitions: comps.items,
      course: course.course,
      margins: null,
    };
    for (const pace of PACES) {
      const spy: SkillValuator = {
        id: 'spy',
        label: 'spy',
        measured: false,
        value(skill, ctx) {
          const y = measured.get(`${skill.id}:${pace}`);
          const e = ctx.effects;
          if (y == null || !skill.detail || e.healPct > 0) return null;
          if (spanLength(ctx.zones) <= 0) return null;
          const fit = conditionFitness(skill.detail.groups, ctx.pace);
          const x = FEATURES.map((f: Feature) => e[f] * fit);
          if (x.every((v) => v === 0)) return null;
          samples.push({
            course: courseKey,
            category: category.get(courseKey) ?? 0,
            style: pace,
            x,
            y: Math.max(0, y),
          });
          return null;
        },
      };
      const goal: Goal = {
        id: 'fit',
        name: 'fit',
        target: { kind: 'race', courseKey, season: 0, weather: 0, condition: 0 },
        pace,
        runnerCardId: null,
        adjustments: { required: [], excluded: [], weights: {} },
        balance: null,
        valuator: 'auto',
        createdAt: '',
        updatedAt: '',
      };
      buildGoalProfile(goal, gd, { valuator: spy });
    }
  }
  return samples;
}

const f4 = (n: number) => n.toFixed(4);
const f3 = (n: number) => n.toFixed(3);

export async function fitHeuristic(opts: { out?: string }): Promise<void> {
  const samples = await collectSamples();
  const current = FEATURES.map((f) => HEURISTIC[f]);
  const all = leastSquares(samples);
  const courses = new Set(samples.map((s) => s.course));
  const lines: string[] = [];
  lines.push(
    `# 휴리스틱 계수 재검토`,
    '',
    `수집 마신차 ${courses.size}코스 × 각질 4종, 표본 ${samples.length}행(회복·발동 구간 없음·실측 없음 제외).`,
    '',
    '## 계수(최소제곱, 절편 없음)',
    '',
    `| 범위 | 코스 | 표본 | ${FEATURES.join(' | ')} |`,
    `|---|---|---|${FEATURES.map(() => '---').join('|')}|`,
    `| 처음(HEURISTIC) | 한신 2200 | 1998 | ${current.map(f4).join(' | ')} |`,
    `| 전체 | ${courses.size} | ${samples.length} | ${all.map(f4).join(' | ')} |`,
  );
  const fits = new Map<string, number[]>();
  const subsets: [string, Sample[]][] = [
    ...Object.entries(CATEGORY).map(
      ([c, name]) => [name, samples.filter((s) => s.category === Number(c))] as [string, Sample[]],
    ),
    ...PACES.map((p) => [`각질 ${p}`, samples.filter((s) => s.style === p)] as [string, Sample[]]),
  ];
  for (const [name, sub] of subsets) {
    if (sub.length < 50) continue;
    const coef = leastSquares(sub);
    fits.set(name, coef);
    lines.push(
      `| ${name} | ${new Set(sub.map((s) => s.course)).size} | ${sub.length} | ${coef.map(f4).join(' | ')} |`,
    );
  }
  lines.push(
    '',
    '## 오차(실측 대비, 마신)',
    '',
    'MAE·RMSE·bias(예측−실측 평균)는 행 단위, ρ는 코스·각질별 스피어만 순위 상관의 평균.',
    '',
    '| 범위 | 표본 | 처음 MAE | 처음 RMSE | 처음 bias | 처음 ρ | 전체계수 MAE | 전체계수 RMSE | 전체계수 bias | 전체계수 ρ | 구분계수 MAE | 구분계수 ρ |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  );
  const row = (name: string, sub: Sample[], own?: number[]) => {
    const a = errors(current, sub);
    const b = errors(all, sub);
    const c = own ? errors(own, sub) : null;
    lines.push(
      `| ${name} | ${sub.length} | ${f3(a.mae)} | ${f3(a.rmse)} | ${f3(a.bias)} | ${f3(a.rho)} | ${f3(b.mae)} | ${f3(b.rmse)} | ${f3(b.bias)} | ${f3(b.rho)} | ${c ? f3(c.mae) : '-'} | ${c ? f3(c.rho) : '-'} |`,
    );
  };
  row('전체', samples);
  for (const [name, sub] of subsets) if (sub.length) row(name, sub, fits.get(name));

  // 코스 하나 빼고 맞추기: 실측이 없는 코스에 계수를 쓸 때의 오차 추정
  const loco = (pick: (s: Sample) => boolean) => {
    const pred: Sample[] = [];
    const coefs: number[][] = [];
    for (const c of courses) {
      const train = samples.filter((s) => s.course !== c && pick(s));
      const test = samples.filter((s) => s.course === c && pick(s));
      if (!test.length || train.length < 50) continue;
      const coef = leastSquares(train);
      coefs.push(coef);
      for (const s of test) pred.push({ ...s, y: s.y, x: [predict(coef, s)] });
    }
    return { pred, coefs };
  };
  lines.push(
    '',
    '## 코스 하나 빼고 맞추기(실측 없는 코스 일반화)',
    '',
    '각 코스를 빼고 나머지로 맞춘 계수로 그 코스를 예측. 계수 범위는 코스별 재적합 계수의 최소~최대.',
    '',
    `| 범위 | 표본 | MAE | RMSE | bias | ρ | ${FEATURES.map((f) => `${f} 범위`).join(' | ')} |`,
    `|---|---|---|---|---|---|${FEATURES.map(() => '---').join('|')}|`,
  );
  const unit = [1];
  const locoRow = (name: string, pick: (s: Sample) => boolean) => {
    const { pred, coefs } = loco(pick);
    if (!pred.length) return;
    const e = errors(unit, pred);
    const ranges = FEATURES.map((_, i) => {
      const v = coefs.map((c) => c[i]!);
      return `${f4(Math.min(...v))}~${f4(Math.max(...v))}`;
    });
    lines.push(
      `| ${name} | ${e.n} | ${f3(e.mae)} | ${f3(e.rmse)} | ${f3(e.bias)} | ${f3(e.rho)} | ${ranges.join(' | ')} |`,
    );
  };
  locoRow('전체 계수', () => true);
  for (const [c, name] of Object.entries(CATEGORY))
    locoRow(`${name} 계수`, (s) => s.category === Number(c));
  const report = lines.join('\n') + '\n';
  if (opts.out) fs.writeFileSync(opts.out, report);
  console.log(report);
}
