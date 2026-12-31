/**
 * 인벤 이벤트 선택지·보상 HTML 파서(순수 함수, DOM 없이 문자열만 다룬다).
 *
 * 입력(선택지 1개):
 *   <div class="word">선택지 문구</div>
 *   <div class="reward"><div>스피드+10</div><div class="red">체력-5</div><div><a data-uma-skill-code="200352">코너 회복○</a> 힌트 LV+1</div>…</div>
 *
 * - 보상 줄 하나 = `<div>` 하나. "성공 시 :", "G1 :", "또는", "정열 존 상태일 때" 같은 줄은 결과 분기 머리로 본다.
 * - 알아보지 못한 줄은 버리지 않고 해당 분기의 `raw`에 원문 텍스트로 남긴다(리포트에서 집계).
 */
import type { EventChoice, EventOutcome, EventReward, StatKey } from '@uma/schema/data';
import { textOf } from './html';

const STAT: Record<string, StatKey> = {
  스피드: 'speed',
  스태미나: 'stamina',
  파워: 'power',
  근성: 'guts',
  지능: 'wit',
};
const STEP_MARKS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

/** "취재① : …"처럼 머리말 끝에 붙은 단계 번호 */
const HEAD_STEP = /^[^\s①-⑳]+([①-⑳])\s*[:：]/;

/** 이벤트명 앞의 단계 번호(①②…)를 떼어 step으로. 머리말에 붙은 번호는 이름에 그대로 두고 step만 채운다 */
export function splitStep(rawName: string): { nameKo: string; step: number | null } {
  const name = textOf(rawName);
  const i = STEP_MARKS.indexOf(name[0] ?? '');
  if (i >= 0) return { nameKo: name.slice(1).trim(), step: i + 1 };
  const head = HEAD_STEP.exec(name)?.[1];
  return { nameKo: name, step: head ? STEP_MARKS.indexOf(head) + 1 : null };
}

export interface ParsedLine {
  /** 원문 텍스트(태그 제거·엔티티 복원) */
  text: string;
  /** 분기 머리면 그 이름("성공 시 : 체력-5"처럼 같은 줄에 보상이 붙으면 rewards도 있음) */
  branch?: string;
  /** 해석 결과. "효과 없음"처럼 보상이 없다고 적힌 줄은 빈 배열 */
  rewards?: EventReward[];
}

const NUM = String.raw`([+-]\s*\d+)(?:\s*~\s*([+-]?\s*\d+))?`;
const num = (s: string): number => Number(s.replace(/\s+/g, ''));
/** 값과 범위(최댓값). "-30~-5"처럼 앞이 작은 쪽이면 value가 작은 값 */
function range(a: string, b: string | undefined): { value: number; max?: number } {
  const v = num(a);
  if (b === undefined) return { value: v };
  let m = num(b);
  // "+5~8" 처럼 뒤 부호 생략 → 앞 부호를 따른다
  if (!/^[+-]/.test(b.trim()) && v < 0) m = -m;
  return { value: Math.min(v, m), max: Math.max(v, m) };
}

const RANDOM_PREFIX = /^랜덤(?:으로|하게)?\s+/;
const randomFlag = (random: boolean) => (random ? { random: true as const } : {});
/** "LV+1~3" → hintLv 1, hintLvMax 3 */
const hintRange = (a: string, b: string | undefined): { hintLv: number; hintLvMax?: number } =>
  b === undefined ? { hintLv: Number(a) } : { hintLv: Number(a), hintLvMax: Number(b) };
const names = (s: string): string[] => [...s.matchAll(/『([^』]+)』/g)].map((x) => x[1]!);

/** 숫자형 보상(스탯·체력·컨디션·스킬 Pt·우정도). 앞의 "랜덤으로"는 떼고 random으로 */
function numeric(body: string, random: boolean): EventReward | null {
  const rnd = randomFlag(random);
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`^(스피드|스태미나|파워|근성|지능)\\s*${NUM}$`).exec(body)))
    return { type: 'stat', stat: STAT[m[1]!]!, ...range(m[2]!, m[3]), ...rnd };
  if ((m = new RegExp(`^모든\\s*파라미터\\s*${NUM}$`).exec(body)))
    return { type: 'stat', stat: 'all', ...range(m[1]!, m[2]), ...rnd };
  if ((m = new RegExp(`^(?:랜덤\\s*)?파라미터\\s*(\\d+)\\s*개\\s*${NUM}$`).exec(body)))
    return { type: 'stat', stat: 'random', count: Number(m[1]), ...range(m[2]!, m[3]), ...rnd };
  if ((m = new RegExp(`^직전에\\s*한\\s*트레이닝에\\s*따른\\s*파라미터\\s*${NUM}$`).exec(body)))
    return { type: 'stat', stat: 'lastTrained', ...range(m[1]!, m[2]), ...rnd };
  if ((m = new RegExp(`^(?:최대\\s*체력|체력\\s*최대치)\\s*${NUM}$`).exec(body)))
    return { type: 'maxEnergy', ...range(m[1]!, m[2]), ...rnd };
  if ((m = new RegExp(`^체력\\s*${NUM}$`).exec(body)))
    return { type: 'energy', ...range(m[1]!, m[2]), ...rnd };
  if ((m = new RegExp(`^(?:컨디션|의욕)\\s*(?:상승|하락)?\\s*${NUM}$`).exec(body)))
    return { type: 'mood', ...range(m[1]!, m[2]), ...rnd };
  if ((m = /^(?:컨디션|의욕)\s*(상승|하락|업|다운)$/.exec(body)))
    return { type: 'mood', value: m[1] === '상승' || m[1] === '업' ? 1 : -1, ...rnd };
  if ((m = new RegExp(`^스킬\\s*P(?:t|oint)\\s*${NUM}$`, 'i').exec(body)))
    return { type: 'skillPt', ...range(m[1]!, m[2]), ...rnd };
  if (
    (m = new RegExp(
      `^편성\\s*서포트\\s*카드\\s*중\\s*랜덤(?:으로)?\\s*(\\d+)\\s*장의\\s*우정도?\\s*${NUM}$`,
    ).exec(body))
  )
    return { type: 'bond', target: null, count: Number(m[1]), ...range(m[2]!, m[3]), random: true };
  if ((m = new RegExp(`^(.+?)의\\s*우정도?\\s*${NUM}$`).exec(body)))
    return { type: 'bond', target: m[1]!.trim(), ...range(m[2]!, m[3]), ...rnd };
  return null;
}

/**
 * 링크 글자에 문장이 통째로 들어간 경우("랜덤으로 『애교○』 또는 게이트 난동 획득")를 후보별로 나눈다.
 * 감싸지 않은 후보가 링크 id를 가진 스킬, 『』로 감싼 후보는 컨디션 상태(애교○ = 愛嬌◯) 획득이다.
 */
function splitLink(
  skillId: string,
  label: string,
): { skillId: string | null; nameKo: string; status?: true }[] {
  if (!/또는/.test(label)) return [{ skillId, nameKo: label }];
  return label
    .replace(RANDOM_PREFIX, '')
    .replace(/\s*획득$/, '')
    .split(/\s*또는\s*/)
    .filter(Boolean)
    .map((part) => {
      const b = /^『([^』]+)』$/.exec(part);
      return b
        ? { skillId: null, nameKo: b[1]!, status: true as const }
        : { skillId, nameKo: part };
    });
}

/** 콜론 없이 한 줄로 적힌 조건. 보상 문구와 헷갈리지 않게 줄 전체의 모양으로 본다 */
const CONDITION_LINES = [
  /^(?:외출 이벤트 해금 \+ )?정열 존 상태(?:일|가 아닐) 때$/,
  /^시나리오 링크 시$/,
  // "컨디션 최상", "컨디션 양호 또는 보통", "컨디션 저조 이상"
  /^컨디션 (?:최상|양호|보통|저조|최악)(?: (?:이상|이하|또는 (?:양호|보통|저조|최악)))?$/,
  // 앞 이벤트에서 고른 선택지에 따라 갈림
  /^「.+」\s*이벤트에서 (?:\d+번째|다른) 선택지 선택(?: 후 성공 시)?$/,
  // "스마트 팔콘 편성 시", "스마트 팔콘 미편성 시"
  /^\S.* 미?편성 시$/,
];

/**
 * 분기 머리: "성공 시 :", "G1 :", "공통 :", "또는" / 같은 줄에 보상이 붙은 "꽝 : 컨디션-1"
 */
function parseBranchHead(html: string, text: string): ParsedLine | null {
  // 콜론은 링크 앞 글자에서만 찾는다(링크 HTML을 살려 둔 채 나머지를 다시 해석)
  const colon = /^((?:(?!<a\b)[^:：])*)[:：]([\s\S]*)$/.exec(html);
  const label = colon ? textOf(colon[1]!).replace(/[\s:：]+$/, '') : '';
  if (colon && label.length >= 1 && label.length <= 30 && !/^정열 존/.test(label)) {
    const restHtml = colon[2]!;
    if (!textOf(restHtml).replace(/[\s:：.,·]/g, '')) return { text, branch: label };
    const rest = parseRewardLine(restHtml);
    if (rest.rewards) return { text, branch: label, rewards: rest.rewards };
  }
  if (CONDITION_LINES.some((re) => re.test(text))) return { text, branch: text };
  if (text === '또는') return { text, branch: '또는' };
  return null;
}

/**
 * 스킬 링크(data-uma-skill-code)가 있는 줄. 링크가 없으면 null.
 * 링크는 있는데 나머지 문구를 모르면 다른 규칙으로 넘기지 않고 미해석(text만)으로 둔다
 */
function parseSkillLinks(html: string, text: string, random: boolean): ParsedLine | null {
  const links = [
    ...html.matchAll(/<a\b[^>]*data-uma-skill-code="(\d+)"[^>]*>([\s\S]*?)<\/a>/g),
  ].flatMap((x) => splitLink(x[1]!, textOf(x[2]!)));
  if (!links.length) return null;
  // 링크를 뺀 나머지에서 연결어(랜덤으로·또는·쉼표·『』)를 지우면 "힌트LV+n" 또는 "획득"만 남아야 한다
  const rest = textOf(html.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, '')).replace(
    /랜덤(?:으로)?|또는|[,、『』\s]/g,
    '',
  );
  const rnd = randomFlag(random || links.length > 1);
  const hint = /^힌트LV\+(\d+)(?:(?:~|or)\+?(\d+))?$/i.exec(rest);
  if (hint) {
    const lv = hintRange(hint[1]!, hint[2]);
    return {
      text,
      rewards: links.map(({ status, ...l }): EventReward =>
        status
          ? { type: 'status', nameKo: l.nameKo, gain: true, ...rnd }
          : { type: 'skillHint', ...l, ...lv, ...rnd },
      ),
    };
  }
  if (rest === '획득')
    return {
      text,
      rewards: links.map(({ status, ...l }): EventReward =>
        status
          ? { type: 'status', nameKo: l.nameKo, gain: true, ...rnd }
          : { type: 'skill', ...l, ...rnd },
      ),
    };
  return { text };
}

function parseHintText(body: string, random: boolean): EventReward[] | null {
  let m: RegExpExecArray | null;
  // 링크 없는 스킬 힌트: 『…』 힌트 LV+n / 랜덤으로 『…』 힌트 획득
  if (
    (m =
      /^((?:『[^』]+』\s*(?:또는\s*)?)+)\s*(?:의\s*)?힌트\s*(?:LV\s*\+\s*(\d+)(?:\s*(?:~|or)\s*\+?(\d+))?|획득)$/i.exec(
        body,
      ))
  ) {
    const list = names(m[1]!);
    const lv = m[2] ? hintRange(m[2], m[3]) : { hintLv: null };
    return list.map((nameKo) => ({
      type: 'skillHint',
      skillId: null,
      nameKo,
      ...lv,
      ...randomFlag(random || list.length > 1),
    }));
  }
  // 괄호·링크 없는 스킬 힌트: "쥐어짜기 힌트 LV+1or3" (id는 정규화에서 카탈로그 이름으로 찾는다)
  if (
    (m = /^([^『』\d:：]{1,30}?)\s*힌트\s*LV\s*\+\s*(\d+)(?:\s*(?:~|or)\s*\+?(\d+))?$/i.exec(body))
  ) {
    return [
      {
        type: 'skillHint',
        skillId: null,
        nameKo: m[1]!.trim(),
        ...hintRange(m[2]!, m[3]),
        ...randomFlag(random),
      },
    ];
  }
  return null;
}

/** 상태 이상 해소, 컨디션 상태 획득·해소 */
function parseStatusText(body: string, random: boolean): EventReward[] | null {
  let m: RegExpExecArray | null;
  // 상태 이상 해소
  if ((m = /^(?:상태\s*이상\s*(\d+)\s*개|모든\s*상태\s*이상)\s*(?:해소|회복|치료)$/.exec(body))) {
    return [
      {
        type: 'status',
        nameKo: '상태 이상',
        gain: false,
        ...(m[1] ? { count: Number(m[1]) } : {}),
        ...randomFlag(random),
      },
    ];
  }
  // 컨디션 상태: 『살찜 주의』 획득·해소 / 괄호 없는 "정열 존: …", "긍정적인 사고" 획득
  if ((m = /^((?:『[^』]+』\s*(?:또는\s*)?)+)\s*(획득|해소|회복|치료)$/.exec(body))) {
    const list = names(m[1]!);
    const gain = m[2] === '획득';
    return list.map((nameKo) => ({
      type: 'status',
      nameKo,
      gain,
      ...randomFlag(random || list.length > 1),
    }));
  }
  if ((m = /^((?:정열 존\s*[:：]\s*)?[^\d『』+:：]{2,24}?)\s*(획득|해소)$/.exec(body))) {
    return [{ type: 'status', nameKo: m[1]!.trim(), gain: m[2] === '획득', ...randomFlag(random) }];
  }
  return null;
}

/**
 * 인벤의 표기를 하나로 맞춘다. "-5/-15"는 둘 가운데 하나라는 뜻이라 "1or3"처럼 범위로 읽는다.
 * "++1"과 "우정도)+10"은 잘못 적힌 것이다
 */
const tidyLine = (html: string): string =>
  html
    .replace(/\+\+(?=\d)/g, '+')
    .replace(/(\d)\/(?=[+-]\d)/g, '$1~')
    .replace(/우정도\)(?=[+-]\d)/g, '우정도');

/** 보상 줄 하나를 해석한다. 해석 못 하면 rewards 없이 text만 돌려준다. 규칙은 위에서부터 먼저 맞는 것 */
export function parseRewardLine(source: string): ParsedLine {
  const html = tidyLine(source);
  // 유니코드 빼기(−)·전각 기호를 ASCII로
  const text = textOf(html).replace(/[−–]/g, '-').replace(/＋/g, '+');
  if (!text) return { text };
  const branch = parseBranchHead(html, text);
  if (branch) return branch;

  // 보상 없음 / 연속 이벤트 종료
  if (/^(?:효과|변화)\s*없음$/.test(text)) return { text, rewards: [] };
  if (/^연속 이벤트 종료$|^\d+회차 이벤트가 발생하지 않음$/.test(text))
    return { text, rewards: [{ type: 'chainEnd' }] };

  const random = RANDOM_PREFIX.test(text) || /또는/.test(text);
  const linked = parseSkillLinks(html, text, random);
  if (linked) return linked;

  const body = text.replace(RANDOM_PREFIX, '');
  const n = numeric(body, random);
  const rewards = n ? [n] : (parseHintText(body, random) ?? parseStatusText(body, random));
  return rewards ? { text, rewards } : { text };
}

/** 선택지 HTML의 보상 줄(`div.reward` 안의 `<div>` 하나하나) 원문 */
export function rewardLines(choiceHtml: string): string[] {
  const start = choiceHtml.search(/<div class="reward">/);
  if (start < 0) return [];
  const body = choiceHtml.slice(start + '<div class="reward">'.length).replace(/<\/div>\s*$/, '');
  return [...body.matchAll(/<div\b[^>]*>([\s\S]*?)<\/div>/g)].map((x) => x[1]!);
}

/** 고르는 선택지가 아니라 결과가 갈리는 조건을 적은 문구(대사와 헷갈리지 않게 문구 전체의 모양으로 본다) */
const CONDITION_LABELS = [
  // "7승", "4~6승", "교토 경기장 3~4승 이상", "3승 (트리플 티아라 달성)"
  /\d+(?:\s*~\s*\d+)?\s*승(?:\s*(?:이상|이하))?(?:\s*\(.*달성\))?$/,
  // "(이벤트①에서 1번째 선택지 선택)", "「…」 이벤트에서 모두 1번째 선택지 선택", "… 서로 다른 선택지 선택"
  /^\(이벤트[①-⑳]/,
  /이벤트에서 (?:(?:모두 )?\d+번째|서로 다른) 선택지 선택$/,
  /」\s*이벤트 (?:모두|중 \d+개만) (?:성공|실패)$/,
  // "(육성 종료 시, …)", "육성 종료 시 (인연 최대)"
  /^\(?육성 종료 시/,
  // "사일런스 스즈카와 외출", "(…와 외출 가능 시 …에 발생)", "(…와 첫 트레이닝 후 발생)"
  /[와과] 외출$/,
  /[와과] (?:외출 가능 시|첫 트레이닝 후|트레이닝 실패 시) .*발생\)?$/,
  // "팬 60,000명 이상", "컨디션 최상", "컨디션 양호 또는 보통", "컨디션 보통 이하", "12~13회", "14회 이상", "G1 레이스에서 3착"
  /^팬 [\d,]+명 (?:이상|미만)$/,
  /^컨디션 (?:최상|양호|보통|저조|최악)(?: (?:이상|이하|또는 (?:양호|보통|저조|최악)))?$/,
  /^\d+(?:~\d+)?회(?: 이상)?$/,
  /레이스에서 \d+착$/,
  // "트리플 티아라 미달성", "봄/가을 시니어 3관 중 1개만 달성"
  /^(?:트리플 티아라|봄\/가을) .*달성(?: \+ .*우승)?(?: 실패)?$/,
  // "4개 레이스 모두 우승", "타카라즈카 기념 우승", "호프풀 S, …, 텐노상 (봄) 우승"
  /(?:레이스 모두|기념|\(봄\)|\(가을\)) 우승$/,
  /^\((?:주니어|클래식|시니어)급\)$/,
  /^선택지 없는 경우$/,
];
/** 우정도 대상이 "시나리오에 따른 …"이면 다음 줄들은 대상 세부("URA 아키카와 이사장") */
const SCENARIO_TARGET = /^시나리오에 따른/;

/** 선택지 HTML 하나 → 선택지 구조. `(이벤트 발생 조건)`이면 condition만 채운다. */
export function parseChoiceHtml(
  html: string,
  index: number,
): { choice: EventChoice | null; condition: string[] | null } {
  const word = /<div class="word">([\s\S]*?)<\/div>/.exec(html);
  const label = word ? textOf(word[1]!) : '';
  const lines = rewardLines(html);

  if (label === '(이벤트 발생 조건)') {
    return { choice: null, condition: lines.map((l) => textOf(l)).filter(Boolean) };
  }

  const outcomes: EventOutcome[] = [];
  let cur: EventOutcome = { when: null, rewards: [], raw: [] };
  const flush = () => {
    if (cur.when !== null || cur.rewards.length || cur.raw.length) outcomes.push(cur);
  };
  for (const line of lines) {
    const p = parseRewardLine(line);
    if (!p.text) continue;
    if (p.branch !== undefined) {
      flush();
      cur = { when: p.branch, rewards: [], raw: [] };
      if (p.rewards) cur.rewards.push(...p.rewards);
      continue;
    }
    const prev = cur.rewards.at(-1);
    if (
      !p.rewards &&
      prev?.type === 'bond' &&
      prev.target &&
      SCENARIO_TARGET.test(prev.target) &&
      !/\d/.test(p.text)
    ) {
      prev.detail = [...(prev.detail ?? []), p.text];
    } else if (p.rewards) cur.rewards.push(...p.rewards);
    else cur.raw.push(p.text);
  }
  flush();

  const none = label === '(선택지 없음)' || label === '';
  const kind: EventChoice['kind'] = none
    ? 'none'
    : CONDITION_LABELS.some((re) => re.test(label))
      ? 'condition'
      : 'choice';
  return { choice: { index, label: none ? null : label, kind, outcomes }, condition: null };
}
