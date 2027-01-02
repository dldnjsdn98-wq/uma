/**
 * 기능 간 요청(intent) 목록. 기능끼리는 이 목록에 있는 요청으로만 주고받는다.
 * 소유: 총괄. 새 intent를 추가·변경하는 PR은 설명에 "계약 변경"을 적는다.
 *
 * 각 항목: { payload: 보내는 값; result: 돌려받는 값 }
 * 받는 쪽은 FeatureModule.intents에 처리기를 넣고, 보내는 쪽은 `@uma/runtime`의 `intents.send()`를 쓴다.
 */

import type { FactorEntryInput, FactorRaisingInput } from './factors.ts';
import type { GoalPace, GoalTarget } from './goal.ts';

/** 서포트 돌파: 0~4, 모르면 null(계산은 풀돌 취급) */
export type LimitBreak = 0 | 1 | 2 | 3 | 4 | null;

/** `@uma/storage` media 저장소의 이미지 id(T10이 만든다). */
export type MediaId = string;

/** 화면 이동용 경로(해시 라우트). 예: '/factors' */
export type RoutePath = string;

/** 구입장이 읽는 육성의 Pt·스킬(B19). 값만 있고 화면·사진은 없다 */
export interface TrainingBudgetSnapshot {
  version: 1;
  /** 열어 둔 육성 기록. null = 없음(아직 여는 중이면 ptState가 'pending') */
  activeId: string | null;
  /** 연 기록이 바뀔 때마다 커진다. 앱을 다시 켜면 처음부터 센다 */
  generation: number;
  /** 내용이 바뀔 때마다 커진다. 받는 쪽은 generation → revision 순서로 견줘 늦게 온 앞의 답을 버린다 */
  revision: number;
  /** 마지막으로 안 턴. 시기를 모르면 null */
  turn: number | null;
  /** 그 턴의 화면을 마지막으로 읽은 시각(ms) */
  observedAt: number | null;
  /**
   * 스킬 Pt를 얼마나 믿을 수 있는지.
   * - unlinked: 열어 둔 육성이 없음  - pending: 아직 읽지 못함
   * - stale: 앞 턴의 값이거나, 스킬을 배운 뒤 다시 읽지 못했거나, 끝낸 육성의 값임
   * - confirmed: 이 턴에 읽음(0이면 정말 0 Pt)
   */
  ptState: 'unlinked' | 'pending' | 'stale' | 'confirmed';
  /** unlinked·pending이면 null */
  points: number | null;
  /**
   * 살 수 있는 스킬을 얼마나 읽었는지.
   * - unread: 읽은 것이 없음  - partial: 스킬 화면을 아직 못 봤거나 확인할 힌트가 남음
   * - ready: 스킬 화면에서 읽었고 확인할 것이 없음(목록을 끝까지 내려 봤는지는 모른다)
   */
  candidatesState: 'unread' | 'partial' | 'ready';
  /** 확인한 힌트와 스킬 화면에서 본 살 수 있는 스킬(Lv0 포함). 확인하지 않은 힌트와 배운 스킬은 없다 */
  hints: {
    skillId: string;
    hintLv: number;
    /** 이 힌트 Lv로 스킬 화면에 보인 필요 Pt(하위 단계 포함). 모르면 null */
    screenCost: number | null;
  }[];
  /** 배운 스킬 모두(하위 단계와 진화 전 스킬까지) */
  owned: string[];
  /** 스킬 화면의 비용으로 안 상태 할인(%). 근거가 없으면 null */
  discount: number | null;
}

/** 육성의 어느 때 값인지. 스냅숏의 같은 이름 칸과 견준다 */
export type TrainingBudgetStamp = { activeId: string } & Pick<
  TrainingBudgetSnapshot,
  'generation' | 'revision'
>;

/** 형식은 docs/06-모듈-API.md 4장을 따른다. `unknown`은 소유 작업이 확정할 자리. */
export type IntentMap = {
  /**
   * 목표 전환. 받는 쪽: goal — T06
   * - `{ goalId }`: 저장된 목표로 전환
   * - `{ race }`: 같은 대상의 목표가 있으면 그것으로, 없으면 새로 만들어 전환(미래 대회·공략 프리셋).
   *   `pace`·`name`을 주면 새 목표에 쓰고, `required`(스킬 id)는 그 목표의 필수에 더한다(공략 필수 스킬).
   *   `runnerCardId`(주자 카드 id, 주자 한정 공략)를 주면 같은 주자 목표 → 주자 미정 목표(주자를 채움) 순으로 찾고,
   *   다른 주자 목표만 있으면 새로 만든다(T08, 계약 변경: 추가).
   */
  'goal.setActive': {
    payload:
      | { goalId: string }
      | {
          race: GoalTarget;
          pace?: GoalPace;
          name?: string;
          required?: string[];
          runnerCardId?: string;
          /** 목표에 쓸 공략(GuideFile.key). 있던 목표로 전환해도 이 공략으로 바꾼다 */
          guideKey?: string;
        };
    result: void;
  };
  /**
   * 목표의 필수 스킬 하나를 켜고 끈다(GOAL-03 adjustments.required). 받는 쪽: goal — T06, 보내는 쪽: skills(SKL-03).
   * - required=true: 필수에 넣는다(제외 목록에 있으면 뺀다, 필수·제외는 배타).
   * - required=false: 필수에서만 뺀다(제외·가중치는 그대로).
   * - 없는 목표면 IntentError. (T05, 계약 변경: 추가)
   */
  'goal.setSkillRequired': {
    payload: { goalId: string; skillId: string; required: boolean };
    result: void;
  };
  /** 보유·돌파 반영. 받는 쪽: collection — T02 */
  'collection.applyOwnership': {
    payload: { cards: string[]; supports: { id: string; limitBreak: LimitBreak }[] };
    result: { added: number; changed: number };
  };
  /** 사진 보유 등록으로 넘기기. 받는 쪽: import — T03 */
  'imports.openWithImages': { payload: { images: MediaId[] }; result: void };
  /**
   * 실시간 인식 일시정지·다시 시작. 받는 쪽: import — T04, 보내는 쪽: 안드로이드 버블 패널(T19).
   * 인식 중이 아니면 아무 일도 하지 않는다.
   */
  'imports.setPaused': { payload: { paused: boolean }; result: void };
  /**
   * 가져오기에서 본인 것으로 골라진 인자만 저장한다(T19b). 받는 쪽: import — T04, 보내는 쪽: 안드로이드 버블 패널(T19).
   * - 사용자가 단추를 누른 자리에서만 보낸다. 앱 화면의 [반영]과 같은 규칙이고, 보유·돌파·계승 근원은 저장하지 않는다.
   * - `saved`는 저장한 인자 수. 고른 것이 없거나 이미 반영하는 중이면 0. 하나도 저장하지 못하면 IntentError.
   * - 여러 개체를 열어 봤으면 본인마다 개체 하나를 만든다. 그중 일부만 저장했으면 `failed: true`이고, 못 한 것은 남아 다시 보낼 수 있다.
   * - 같은 연결에서 같은 본인을 다시 저장하면 앞 개체의 인자를 합친 것으로 바꾼다(id는 그대로). `saved`는 이번에 더한 수다.
   *   사용자가 앞 개체를 고쳤거나 쓰고 있으면 바꾸지 않고 `edited: true`이고, 새 줄은 검토 목록에 남는다(앱에서 [반영]하면 따로 만든다). 화면은 옮기지 않는다.
   */
  'imports.applyFactors': {
    payload: Record<string, never>;
    result: { saved: number; individualIds: string[]; failed?: boolean; edited?: boolean };
  };
  /**
   * 버블에서 마지막으로 저장한 인자를 되돌린다(T19b). 받는 쪽: import — T04, 보내는 쪽: 안드로이드 버블 패널(T19).
   * - 만든 개체를 지우고 읽은 줄을 검토 목록에 되살린다. 앞 개체에 더한 저장이었으면 앞의 모습으로 바꾼다(id는 그대로).
   * - 사용자가 고쳤거나 쓰고 있는 개체는 그대로 두고 `kept`로 센다. 되돌릴 것이 없으면 둘 다 0.
   */
  'imports.undoApplyFactors': {
    payload: Record<string, never>;
    result: { removed: number; kept: number };
  };
  /**
   * 인자 개체 등록. 받는 쪽: factors — T12
   * - 새 개체를 "확인 전"으로 만든다(이름은 사전 정식명 후보로만 보정). 인자는 `confirmed: true`인 줄만 확인한 것으로 두고
   *   나머지는 reviewed=false다. '전체 목록 확인'은 언제나 받는 쪽에서 사용자가 한다.
   * - `cardId`: 이 개체의 육성 카드 id. 확실히 알 때만 보낸다(D347). 가계도와 부모 연결이 쓴다. 형식이 틀리면 버린다.
   * - `images`는 받는 쪽이 `factors:<개체 id>`로 retain한다(보낸 쪽은 자기 참조를 그대로 둬도 된다).
   * - `source`: 'capture' | 'training' | 'screens' | 'receipts' 등(40자 이하). `name`이 없으면 `cardId`의 카드 이름(겹치면 번호), 그것도 모르면 기본 이름.
   * - 화면 이동은 하지 않는다. 편집기는 `#/factors/<individualId>`.
   */
  'factors.addIndividual': {
    payload: {
      images?: MediaId[];
      factors?: FactorEntryInput[];
      source: string;
      name?: string;
      cardId?: string;
    };
    result: { individualId: string };
  };
  /**
   * 방금 `factors.addIndividual`로 등록한 개체 되돌리기. 받는 쪽: factors — T12, 보내는 쪽: import(T04)
   * - 이번 실행에서 등록했고 그 뒤로 한 번도 저장하지 않은 개체만 지운다. 이미 없으면 `removed: true`.
   * - 지우지 않고 `removed: false`: 직접 등록한 개체, 저장한 개체, 키운 정보가 연결된 개체, 다른 개체의 부모,
   *   편집기나 임시 입력에서 고치는 중인 개체(열어 보기만 했으면 지우고 화면이 다시 읽는다), 다른 기능이 쓰고 있다고 알린 개체(`keepIndividualsUsed`), 앱을 다시 켠 뒤.
   * - 사진은 이 개체의 참조만 놓는다. 화면은 옮기지 않는다.
   */
  'factors.undoAddIndividual': {
    payload: { individualId: string };
    result: { removed: boolean };
  };
  /**
   * 방금 `factors.addIndividual`로 등록한 개체의 인자를 통째로 바꾼다. id는 그대로라 비교 목록과 가리키던 곳이 남는다.
   * 받는 쪽: factors — T12, 보내는 쪽: import(T04)
   * - `kept`: `factors.undoAddIndividual`이 지우지 않는 때와 같으면 아무것도 바꾸지 않는다. `missing`: 없는 개체(되살리지 않는다).
   * - `factors`·`source`·`cardId`는 `factors.addIndividual`과 같다. `cardId`가 없으면 모르는 것으로 적는다.
   * - `name`이 없으면 지금 이름을 두고, `cardId`가 달라졌으면 그 카드 이름으로 바꾼다. 사진은 그대로다.
   */
  'factors.replaceAddedIndividual': {
    payload: {
      individualId: string;
      factors: FactorEntryInput[];
      source: string;
      name?: string;
      cardId?: string;
    };
    result: { status: 'replaced' | 'kept' | 'missing' };
  };
  /**
   * 읽은 재획득 회차 넘기기(FAC-11). 받는 쪽: factors — T12, 보내는 쪽: 화면 인식(T04)
   * - `rerollId`가 없으면 새 묶음을 만든다. 같은 육성의 다음 회차는 돌려받은 id를 함께 보낸다. 없는 묶음이면 IntentError.
   * - `round`: 0 = 처음, n = 재획득 n. 회차를 확실히 모르면 보내지 말고 사용자에게 먼저 묻는다.
   * - `complete`: 목록을 끝까지 읽었는지. false면 '덜 읽음'으로 표시하고 순서를 매기지 않는다.
   *   이름이 비었거나 형식이 틀려 버린 줄이 있으면 true로 보내도 덜 읽음으로 둔다.
   * - 같은 회차를 다시 보내면 합친다. 사용자가 확인했거나 직접 넣은 줄은 그대로 두고, 이번에 안 읽힌 줄도 남긴다
   *   (나눠 보내도 된다). 끝까지 읽은 회차를 다시 끝까지 읽었을 때만 인식한 줄을 새 것으로 바꾼다.
   *   한 번 끝까지 읽은 회차는 덜 읽음으로 돌아가지 않는다.
   * - `source: 'capture'`면 `position.row`는 목록에서 몇 번째 줄인지(0부터)다. 앞서 읽은 줄과 번호가 같으면 이름이 달라도
   *   새로 읽은 것으로 바꾼다(D157). 번호를 확실히 모르면 `position`을 보내지 않는다.
   * - 인자는 확인 전으로 들어가고 이름은 사전 후보로만 보정한다. 개체는 만들지 않고 화면도 옮기지 않는다.
   */
  'factors.addRerollRound': {
    payload: {
      rerollId?: string;
      round: number;
      factors: FactorEntryInput[];
      complete: boolean;
      source: string;
      /** 새 묶음의 이름(있던 묶음에는 쓰지 않는다) */
      name?: string;
    };
    result: { rerollId: string };
  };
  /**
   * 개체에 키운 정보 연결(FAC-12). 받는 쪽: factors — T12, 보내는 쪽: training(T15)
   * - 있던 키운 정보는 바꾸되, 모르는 칸(null, 빈 힌트)은 앞의 값을 남긴다(D170). 육성마가 서로 다르면 남기지 않는다(D173). 있는지는 `@uma/feature-factors/selectors`의
   *   `factorRaisings.byId(id)`로 먼저 보고 묻고, 무엇이 남는지는 `factorRaisings.preview(id, raising)`으로 본다.
   * - `parents`는 카드 id가 아니라 인자 개체 id다. 저장된 개체가 아니면 그 칸은 비운다.
   * - 모르는 칸은 null, 힌트를 모르면 빈 배열.
   * - 없는 개체, 자기 자신이 부모인 경우, 형식이 틀린 값은 IntentError. 화면은 옮기지 않는다.
   * - 개체의 육성 카드(`cardId`)가 비어 있고 `trainee`를 알면 그 카드로 채운다(D347). 개체의 다른 값은 바꾸지 않는다.
   */
  'factors.linkRaising': {
    payload: { individualId: string; raising: FactorRaisingInput };
    result: void;
  };
  /** 영수증 합치기로 넘기기. 받는 쪽: receipts — T11 */
  'receipts.openWithImages': {
    /** `individualName`: 넘긴 쪽의 평가 개체 이름(선택, T11 추가). 있으면 "평가 개체: {이름}"으로 표시한다 */
    payload: { images: MediaId[]; returnTo?: RoutePath; individualName?: string };
    result: { composite?: MediaId };
  };
  /**
   * 힌트 → 구입 후보. 받는 쪽: skill-budget — T13, 보내는 쪽: training(T15)
   * - `hints`: 스킬별 누적 힌트 레벨(0~5). T01b 이벤트 데이터 보상의 "힌트 LV+n"을 그 스킬에 대해 합한 값과 같은 뜻이다
   *   (구입 화면의 힌트 Lv). 육성에서 들어온 후보는 새 값으로 바꾸고(내려가기도 한다), 직접 고친 후보는 그대로 둔다.
   *   사진과 달리 확인된 행으로 들어가므로 보내는 쪽은 확인한 힌트만 보낸다
   * - `owned`: 이미 습득한 스킬(후보에서 빠지고, 상위 단계 비용에서 하위 비용이 빠진다)
   * - `points`: 현재 스킬 Pt(HUD) → 보유 Pt
   * - `mode`: 'merge'(기본) | 'replace'(새 육성: 기존 후보를 비우고 넣는다. `points`가 없으면 보유 Pt도 모르는 것으로 비운다.
   *   사용자가 직접 적은 Pt는 `points`가 있든 없든 그대로 둔다)
   * - `open`: 기본 true(#/skill-budget로 이동). false면 화면 이동 없이 반영하고
   *   추천은 `@uma/feature-skill-budget/selectors`의 `budgetPlan`으로 읽는다
   * - `from`: 보낸 값이 어느 때의 것인지(B19, 선택). 그 사이 연 육성이나 내용이 바뀌었으면 받는 쪽이 보낸 것을 통째로 버린다
   * - 구입장에서 직접 지운 후보는 다시 넣지 않는다(그 뒤에 배운 것은 넣는다)
   * 결과 `unknown`은 스킬 데이터에 없거나 구입할 수 없는(비용 없음) id(무시됨)
   */
  'skillBudget.importCandidates': {
    payload: {
      hints: { skillId: string; hintLv: number }[];
      owned?: string[];
      points?: number;
      mode?: 'merge' | 'replace';
      open?: boolean;
      from?: TrainingBudgetStamp;
    };
    result: { added: number; updated: number; unknown: string[] };
  };
  /**
   * 온존 계산 열기(GOAL-06). 받는 쪽: stamina — T06
   * - `fromGoal`: true면 현재 목표의 코스·각질·마장·기준 스탯(공략 목표 스탯)으로 입력을 채운다
   */
  'stamina.open': { payload: { fromGoal?: boolean }; result: void };
  /**
   * 지금 화면의 못 찾은 이벤트(데이터·내 기록 어디에도 없음)를 저장 대화상자로 연다(TRN-10). 받는 쪽: training — T15
   * - 보내는 쪽: 오버레이·버블의 [이 이벤트 저장](데스크톱 오버레이는 training 안, 안드로이드 버블은 T19).
   * - 자동 저장하지 않는다. 육성 도우미 화면으로 가서 대화상자만 연다. 저장할 이벤트가 없으면 아무 일도 하지 않는다.
   */
  'training.saveUnknownEvent': { payload: Record<string, never>; result: void };
  /**
   * 육성 도우미 실시간 인식 일시 정지·다시 시작(UI 점검 #10 버블 [다시 시작]). 받는 쪽: training — T15.
   * 보내는 쪽: 데스크톱 오버레이 창(training 안 채널), 안드로이드 버블(T19: PanelOutbound → 이 intent).
   * 인식 중이 아니면 아무 일도 하지 않는다(imports.setPaused와 같은 모양)
   */
  'training.setPaused': { payload: { paused: boolean }; result: void };
  /**
   * 이번 턴의 상황을 사용자의 API 키로 AI에게 묻는다(TRN-17). 받는 쪽: training — T15.
   * - 보내는 쪽: 안드로이드 버블의 [AI에게 물어보기](T19)뿐. **사용자가 단추를 누른 자리에서만 보낸다**: 인터넷으로 나가고 요금이 든다.
   * - 키·동의·모델이 없거나, 이미 기다리는 중이거나, 답을 받은 뒤 달라진 값이 없으면 아무 일도 하지 않는다. 답을 기다리지 않고 끝난다(답은 오버레이 내용으로 간다).
   */
  'training.askAi': { payload: Record<string, never>; result: void };
  /**
   * 버블 패널에서 누른 단추(T19b). 받는 쪽: training — T15. 보내는 쪽: 안드로이드 패널(T19).
   * - `type`: 오버레이의 `onAction`이 준 문자열 그대로. 뒤에 대상이 붙을 수 있으니(`result-send:<대상>`) 보내는 쪽이 이름을 가리지 않는다.
   *   모르는 이름이거나 그사이 제안이 사라졌으면 아무 일도 하지 않는다. 결과는 오버레이 내용으로 간다.
   */
  'training.overlayAction': { payload: { type: string }; result: void };
  /**
   * 열어 둔 육성의 스킬 Pt·받은 힌트·배운 스킬을 읽는다(B19, 읽기 전용). 받는 쪽: training — T15. 보내는 쪽: skill-budget(T13).
   * training이 구입장의 selector를 쓰고 있어 구입장은 training을 import하지 않고 이 intent로만 읽는다. 상태를 바꾸지 않는다.
   */
  'training.getBudgetSnapshot': { payload: Record<string, never>; result: TrainingBudgetSnapshot };
  /**
   * 육성 도우미로 가서 게임 화면 연결을 시작한다(T19b). 받는 쪽: training — T15. 보내는 쪽: 안드로이드의 빠른 설정 타일·바로 가기(T19).
   * [게임 화면 연결] 단추와 같은 함수다: 화면 공유 허락은 시스템이 묻고, 이미 연결했거나 연결하는 중이면 아무 일도 하지 않는다.
   */
  'training.connect': { payload: Record<string, never>; result: void };
  /** 새로 육성할 개체의 인자작 덱 설계. 받는 쪽: deck — T07 */
  /**
   * - mainDeck(선택, GDE-03): 본육성 덱 제안 6칸(5 = 대여, 빈 칸 null). 덱의 본육성 덱이 비어 있을 때만 적용한다.
   *   보내는 쪽(공략)이 보유를 보고 만든다: 보유 카드 먼저, 미보유는 첫 장만 대여 칸.
   */
  'deck.designFor': {
    payload: { cardId: string; targetSkills?: string[]; mainDeck?: (string | null)[] };
    result: void;
  };
  /**
   * 챙길 스킬로 카드 찾기(DECK-14)에 스킬을 더하고 덱 화면의 그 칸을 펼친다. 받는 쪽: deck — T07, 보내는 쪽: runners(T20, RUN-03)
   * - 이미 담은 스킬, 직접 고정한 카드, 인자작 대상, 본육성 덱은 바꾸지 않는다.
   * - 담을 수 있는 수를 넘으면 앞에서부터 담고, 못 담은 수는 덱 화면이 알린다.
   * - 데이터를 못 읽거나 저장하지 못하면 아무것도 바꾸지 않고 오류를 낸다.
   * 결과 `added`는 새로 담은 수(이미 담은 것은 빼고 셈), `unknown`은 스킬 데이터에 없거나
   * 흰 인자로도 서포트 카드로도 얻을 수 없는 id(담지 않음)
   */
  'deck.wantSkills': {
    payload: { skillIds: string[] };
    result: { added: number; unknown: string[] };
  };
  /**
   * 한 목표의 인자작 덱에서 스킬 하나를 빼거나 다시 넣는다(FAC-12 2단계). 받는 쪽: deck — T07, 보내는 쪽: factors(T12)
   * - 그 목표의 인자작 덱 추천에서만 빠진다. 목표(등급·필수)와 개체 점수, 본육성 덱은 바뀌지 않는다.
   * - 화면을 옮기지 않는다. 이미 그 상태면 아무 일도 하지 않는다.
   * - 없는 목표거나 스킬 id 형식이 틀리면 IntentError. 저장하지 못하면 오류를 낸다.
   * 지금 목표에서 뺀 목록은 `@uma/feature-deck/selectors`의 `factorExcluded`로 읽는다
   */
  'deck.setFactorExcluded': {
    payload: { goalId: string; skillId: string; excluded: boolean };
    result: void;
  };

  /**
   * 사진 한 장을 보관함에 넣는다. 받는 쪽: screens — T10, 보내는 쪽: import(T04)·training(T15)의 [지금 화면 저장]
   * - 사용자가 직접 요청한 때만 보낸다(자동 저장 금지, 명세 '개인정보').
   * - 화면을 옮기지 않고 알림도 띄우지 않는다. 결과는 보낸 쪽이 알린다.
   * - 이미지가 아니거나 너무 크거나 저장하지 못하면 IntentError. 그때 보관함은 그대로다.
   */
  'screens.add': { payload: { image: Blob; name?: string }; result: { id: string } };

  /** 샘플: T00 계약 시연용(features/_example). 실제 기능은 쓰지 않는다. */
  '_example.echo': { payload: { text: string }; result: { text: string; at: string } };
};

export type IntentName = keyof IntentMap & string;
export type IntentPayload<K extends IntentName> = IntentMap[K]['payload'];
export type IntentResult<K extends IntentName> = IntentMap[K]['result'];
