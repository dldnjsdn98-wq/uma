/**
 * 화면 인식 사건(`@uma/schema/capture`의 육성 사건·인자 사건) → 세션 기록 본문.
 * 기록 key는 인식기 key에 접두어를 붙인다(같은 key = 갱신). 데스크톱·안드로이드 공용.
 */
import type { CandidateAlternative, RecognitionEvent } from '@uma/schema/capture';
import type { TrainingDeck, TrainingEntryBody } from './session-types.ts';

/** 육성 시작 화면 카드 대조 최소 일치도 */
export const DECK_MATCH_MIN = 0.25;

const topId = (alts: readonly CandidateAlternative[] | undefined): string | null => {
  const a = alts?.[0];
  return a && a.score >= DECK_MATCH_MIN ? a.id : null;
};

/**
 * 힌트 기록 key → 그 힌트가 나온 이벤트의 기록 key. 이벤트 화면의 결과 창에서 읽은 힌트만 이벤트 key를 이어받는다
 * (이벤트 `event:e3` → 힌트 `hint:e3:1`). 훈련 화면의 힌트(`hint:n2`)는 null. 앞의 연결 접두어는 그대로 둔다
 */
export const eventKeyOfHint = (key: string): string | null => {
  const m = /^(.*)hint:(e\d+):\d+$/.exec(key);
  return m ? `${m[1]}event:${m[2]}` : null;
};

/** 기록으로 남길 사건이면 { key, body }, 아니면 null */
export function entryFromRecognition(
  e: RecognitionEvent,
): { key: string; body: TrainingEntryBody } | null {
  switch (e.type) {
    case 'training-hud':
      return {
        key: `hud:${e.key}`,
        body: {
          kind: 'hud',
          dateText: e.dateText,
          turnsLeft: e.turnsLeft,
          ...(e.turnsLeft === 0 ? { raceDay: true } : {}),
          stats: [...e.stats],
          skillPt: e.skillPt,
          moodText: e.moodText,
          energy: e.energy,
          ...(e.goal ? { goal: e.goal } : {}),
          ...(e.islandMain ? { islandMain: e.islandMain } : {}),
          ...(e.statCaps?.some((v) => v != null) ? { statCaps: [...e.statCaps] } : {}),
          ...(e.infirmary != null ? { infirmary: e.infirmary } : {}),
          ...(e.agree ? { agree: e.agree } : {}),
        },
      };
    case 'training-event':
      return {
        key: `event:${e.key}`,
        body: {
          kind: 'event',
          title: e.title,
          choices: [...e.choices],
          ...(e.energy != null ? { energy: e.energy } : {}),
          ...(e.moodText ? { moodText: e.moodText } : {}),
        },
      };
    case 'training-hint':
      return { key: `hint:${e.key}`, body: { kind: 'hint', text: e.text } };
    case 'training-skill':
      return {
        key: `skill:${e.key}`,
        body: {
          kind: 'skill-seen',
          name: e.name,
          hintLv: e.hintLv,
          cost: e.cost,
          ...(e.acquired ? { acquired: true } : {}),
        },
      };
    case 'training-start': {
      const deck: Partial<TrainingDeck> = {
        trainee: topId(e.trainee),
        supports: e.supports.map(topId),
        parents: e.parents.map(topId),
        // 읽은 글자 그대로. 어느 시나리오인지는 상태 계산이 정한다
        ...(e.scenario ? { scenario: e.scenario } : {}),
      };
      return { key: `deck:${e.key}`, body: { kind: 'deck-seen', deck } };
    }
    case 'factor':
      return {
        key: `factor:${e.key}`,
        body: {
          kind: 'factor',
          name: e.name,
          stars: e.stars,
          color: e.color,
          conflict: e.conflict,
          ...(e.owner?.role === 'self' && { own: true as const }),
          ...(e.line !== undefined && { line: e.line }),
        },
      };
    default:
      return null;
  }
}
