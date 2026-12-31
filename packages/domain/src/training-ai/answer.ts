/**
 * AI의 답 확인(TRN-17). 답은 믿지 않는다: 앱이 준 번호가 아니면 버리고, 이유가 규칙을 어기면 이유만 버린다. 제공자가 답의
 * 모양을 지켜 준다고 해도 여기서 다시 본다
 */
import type { TurnAction } from '../training-advice/index.ts';
import { REASON_LIMIT } from './knowledge.ts';
import type { AskRequest } from './request.ts';

export interface AiAnswer {
  pick: TurnAction;
  alt: TurnAction | null;
  /** 규칙에 맞지 않으면 null: 고른 행동만 보인다 */
  reason: string | null;
}

/** 쓸 수 없는 답이면 null */
export function readAnswer(
  json: unknown,
  { actions, facts }: Pick<AskRequest, 'actions' | 'facts'>,
): AiAnswer | null {
  if (typeof json !== 'object' || json === null) return null;
  const { pick, alt, reason } = json as Record<string, unknown>;
  const at = (n: unknown) => (Number.isInteger(n) ? actions[(n as number) - 1] : undefined);
  const chosen = at(pick);
  if (!chosen) return null;
  const other = at(alt);
  return {
    pick: chosen,
    alt: other && other !== chosen ? other : null,
    reason: typeof reason === 'string' ? cleanReason(reason, facts) : null,
  };
}

/** 확률·점수를 말함. '실패율'은 게임이 보여 준 값이라 숫자만 확인한다 */
const FORBIDDEN =
  /확률|가능성|승률|성공률|승산|기대값|기댓값|점수|평점|만점|\d\s*(?:점|프로|퍼센트)|%p/;
/** 주소나 꾸밈 글자는 이유에 필요 없다 */
const ODD = /https?:|www\.|[<>`*_#[\]{}|\\]/;
/** 앞에 붙은 영문까지: 'G1', 'Lv5', '3,752', '12.5%', '6만' */
const NUMBERS = /[A-Za-z]*\d[\d,]*(?:\.\d+)?(?:\s*%|[만천백](?!큼))?/g;

const numbersIn = (text: string) =>
  (text.normalize('NFKC').match(NUMBERS) ?? []).map((x) => x.replace(/[\s,]/g, ''));

/** 이유를 그대로 쓸 수 있으면 다듬은 글, 아니면 null */
function cleanReason(raw: string, facts: string): string | null {
  // 줄바꿈이나 보이지 않는 글자가 있으면 한 문장이 아니거나 화면을 흐트러뜨린다
  const text = raw.trim();
  if (!text || text.length > REASON_LIMIT || /\p{C}|[\u2028\u2029]/u.test(text)) return null;
  const plain = text.normalize('NFKC');
  if (FORBIDDEN.test(plain) || ODD.test(plain)) return null;
  // ASCII가 아닌 숫자는 견줄 수 없다
  if (/[^\P{Nd}0-9]/u.test(plain)) return null;
  // 퍼센트로 말한 값은 퍼센트로 보낸 것만 맞다
  const sent = new Set(numbersIn(facts));
  const ok = (x: string) => sent.has(x) || sent.has(`${x}%`);
  return numbersIn(text).every(ok) ? text : null;
}
