import type { CandidateAlternative, ScreenLayout } from '@uma/schema/capture';
import { majorityVote, type Rect, type TemplateKindName } from '@uma/vision';
import type { ScreenRecognizer } from '../registry.ts';
import { alternativesOf } from './ownership.ts';
import { attempt, covered, readRegion, region, voteKey } from './training-region.ts';

/** 시작 화면에서 칸마다 그림 대조를 하는 프레임 수(ORB는 비싸다). 가려서 못 본 프레임은 세지 않는다(D318) */
const START_MATCH_FRAMES = 3;
/** 서포트 칸을 이 폭까지 키워 대조한다: 태블릿에서는 88px이라 특징점이 모자라 못 찾는 카드가 있었다(D84) */
const SUPPORT_WIDTH = 210;
/**
 * 서포트 칸의 특징점 상한. 키운 작은 그림에서 기본값(6000)이면 약한 점까지 4000개쯤 뽑아 시간만 는다. 실기기 카드 67장을 이
 * 크기로 줄여 원본·압축·흐림으로 재면 2000개로도 모두 맞고 일치 수가 1% 안팎만 다르다(D138)
 */
const SUPPORT_FEATURES = { min: 2000, max: 2000, pxPerFeature: 1 };

/**
 * SR·R과 대조한 것은 이만큼 맞아야 쓴다. 칸 크기로 줄인 그림에서 맞는 카드는 21개 이상이었고, SSR 316장을 SR·R과 대조하면
 * 한 장만 9개로 걸렸다(D353)
 */
const LOW_MIN = 15;
const isSure = (h: { count: number }) => h.count >= LOW_MIN;

/**
 * 육성 시작 확인 화면(TRN-01): 육성마·서포트 6장·부모 2명 그림을 ORB로 대조한다.
 * 칸 위치는 regions 'trainee'·'support0'~'support5'·'parent0'·'parent1', 시나리오 이름은 'scenario'(한 줄).
 */
export function trainingStartRecognizer(): ScreenRecognizer {
  let segment = 0;
  let frames = 0;
  /** 칸을 본 프레임 수 */
  let seen = new Map<string, number>();
  let slots = new Map<string, Map<string, number>>();
  let scenarios: string[] = [];
  const add = (slot: string, hits: { id: string; count: number }[]) => {
    const m = slots.get(slot) ?? new Map<string, number>();
    slots.set(slot, m);
    for (const h of hits) m.set(h.id, (m.get(h.id) ?? 0) + h.count);
  };
  const alts = (slot: string): CandidateAlternative[] => {
    const m = slots.get(slot);
    if (!m || !m.size) return [];
    const best = new Map<string, number>();
    // 그 칸을 본 프레임의 평균 일치 수로 점수를 매긴다
    for (const [id, c] of m) best.set(id, c / Math.max(1, seen.get(slot) ?? 0));
    return alternativesOf({ hits: best }).slice(0, 3);
  };
  return {
    id: 'training:start',
    kinds: ['training-start'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) {
        segment++;
        frames = 0;
        seen = new Map();
        slots = new Map();
        scenarios = [];
      }
      const layout: ScreenLayout | null = frame.info.layout;
      const names = Object.keys(layout?.regions ?? {});
      const found: [slot: string, hits: { id: string; count: number }[]][] = [];
      /** 이번 프레임에 본 칸 */
      const looked: string[] = [];
      /** 아직 더 봐야 하고 지금 보이는 칸이면 그 자리 */
      const open = (slot: string) => {
        const rect = region(frame, slot);
        if (!rect || (seen.get(slot) ?? 0) >= START_MATCH_FRAMES || covered(frame, rect))
          return null;
        looked.push(slot);
        return rect;
      };
      /** 맞는 것이 없으면 false */
      const matchAt = async (slot: string, rect: Rect, kind: TemplateKindName) => {
        const groups = await ctx.analyzer.match(
          frame.info.id,
          rect,
          kind,
          kind !== 'cards'
            ? { minWidth: SUPPORT_WIDTH, featureBudget: SUPPORT_FEATURES }
            : undefined,
        );
        // 칸 안에서 가장 많이 맞은 묶음 하나
        const g = groups
          .map((x) => ({ x, top: Math.max(0, ...x.hits.map((h) => h.count)) }))
          .sort((a, b) => b.top - a.top)[0];
        const hits = g && (kind === 'low-supports' ? g.x.hits.filter(isSure) : g.x.hits);
        if (!hits?.length) return false;
        found.push([slot, hits]);
        return true;
      };
      const match = async (slot: string, kind: 'cards' | 'supports') => {
        const rect = open(slot);
        return !rect || (await matchAt(slot, rect, kind)) ? null : rect;
      };
      // 대조기는 한 종류의 색인만 들고 있어 종류가 바뀔 때마다 새로 만든다: 종류끼리 묶고, 다음 프레임은 앞에서 끝난
      // 종류부터 한다(프레임마다 세 번 → 한 번, D138)
      const cards = async () => {
        for (const slot of ['trainee', 'parent0', 'parent1'])
          if (names.includes(slot)) await match(slot, 'cards');
      };
      const supports = async () => {
        const empty: [slot: string, rect: Rect][] = [];
        for (let i = 0; i < 6; i++) {
          const slot = `support${i}`;
          const rect = names.includes(slot) ? await match(slot, 'supports') : null;
          if (rect) empty.push([slot, rect]);
        }
        // SSR로 찾은 칸은 SR·R과 견주지 않는다: SSR을 같은 우마무스메의 SR로 바꾸는 일이 없고, 느려지지도 않는다(D353).
        // SR·R 자료를 읽지 못하면 그 칸만 빈다
        for (const [slot, rect] of empty)
          await attempt(ctx, 'low supports', () => matchAt(slot, rect, 'low-supports'));
      };
      for (const group of frames % 2 ? [supports, cards] : [cards, supports]) await group();
      const title = open('scenario');
      const read =
        title && (await attempt(ctx, 'start scenario', () => readRegion(frame, ctx, title)));
      // 다 봤거나 남은 칸이 모두 가려 있다. 화면에 들어온 것은 한 번 알린다
      if (!looked.length && frames) return [];
      // 모든 칸을 대조한 뒤에 센다: 중간에 오류가 나면 이 프레임은 없던 것으로 하고 다음 프레임에서 다시 한다(D68)
      frames++;
      for (const slot of looked) seen.set(slot, (seen.get(slot) ?? 0) + 1);
      for (const [slot, hits] of found) add(slot, hits);
      if (read?.text) scenarios.push(read.text);
      const scenario = majorityVote(scenarios, voteKey).value;
      const e = {
        type: 'training-start' as const,
        at: frame.at,
        key: `s${segment}`,
        trainee: alts('trainee'),
        supports: [0, 1, 2, 3, 4, 5].map((i) => alts(`support${i}`)),
        parents: [0, 1].map((i) => alts(`parent${i}`)),
        ...(scenario ? { scenario } : {}),
      };
      const top = (a: CandidateAlternative[]) =>
        a[0] ? `${a[0].id}:${a[0].score.toFixed(2)}` : 'n';
      ctx.debug?.(
        `UmaCapture start key=${e.key} frame=${frames} trainee=${top(e.trainee)} supports=${e.supports.map(top).join(',')} parents=${e.parents.map(top).join(',')} scenario_len=${scenario?.length ?? 0}`,
      );
      return [e];
    },
  };
}
