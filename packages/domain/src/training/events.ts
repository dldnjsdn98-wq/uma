/**
 * 화면 인식 사건(`@uma/schema/capture`의 육성 사건·인자 사건) → 세션 기록 본문.
 * 기록 key는 인식기 key에 접두어를 붙인다(같은 key = 갱신). 데스크톱·안드로이드 공용.
 */
import type { CandidateAlternative, RecognitionEvent } from '@uma/schema/capture';
import type { TrainingDeck, TrainingEntryBody } from './session.ts';

/** 육성 시작 화면 카드 대조 최소 일치도 */
export const DECK_MATCH_MIN = 0.25;

const topId = (alts: readonly CandidateAlternative[] | undefined): string | null => {
  const a = alts?.[0];
  return a && a.score >= DECK_MATCH_MIN ? a.id : null;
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
          stats: [...e.stats],
          skillPt: e.skillPt,
          moodText: e.moodText,
          energy: e.energy,
        },
      };
    case 'training-event':
      return {
        key: `event:${e.key}`,
        body: { kind: 'event', title: e.title, choices: [...e.choices] },
      };
    case 'training-hint':
      return { key: `hint:${e.key}`, body: { kind: 'hint', text: e.text } };
    case 'training-skill':
      return {
        key: `skill:${e.key}`,
        body: { kind: 'skill-seen', name: e.name, hintLv: e.hintLv, cost: e.cost },
      };
    case 'training-start': {
      const deck: Partial<TrainingDeck> = {
        trainee: topId(e.trainee),
        supports: e.supports.map(topId),
        parents: e.parents.map(topId),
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
        },
      };
    default:
      return null;
  }
}
