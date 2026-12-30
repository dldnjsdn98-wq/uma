/** 두 형식의 자료를 읽어 만드는 같은 모양. 모르는 값은 null이다 */
import type { HudGoal } from '@uma/schema/capture';
import type { Mood, StatName } from '@uma/domain/training';

export interface Problem {
  /** 육성번호. 파일 전체의 문제면 null */
  run: string | null;
  where: string;
  text: string;
}

export interface TrainingRow {
  stat: StatName;
  pressed: boolean | null;
  gains: (number | null)[];
  skillPt: number | null;
  failRate: number | null;
  friendship: boolean | null;
  friends: number | null;
  bond: number | null;
  hint: boolean | null;
  /** `!`가 붙은 서포트 카드 id. 모르면 빈 목록 */
  hintCards: string[];
  build: { gain: number | null; left: number | null; goal: 'ticket' | 'plan' | 'done' | null };
}

export interface TurnRow {
  /** 화면에 적힌 이름 */
  label: string;
  turn: number | null;
  turnsLeft: number | null;
  /** 영상의 시각(초) */
  time: number | null;
  timeText: string;
  energy: number | null;
  mood: Mood | null;
  stats: (number | null)[];
  skillPt: number | null;
  goal: HudGoal | null;
  evalTurns: number | null;
  /** 육성 메인에 보이는 발전 Pt의 남은 양과 그 선. 모르면 null(CSV 여섯 개에는 없다) */
  plan: { left: number | null; goal: 'ticket' | 'plan' | null; done: boolean } | null;
  special: {
    state: 'locked' | 'none' | 'ready' | null;
    friends: number | null;
    hint: boolean | null;
  };
  /** 훈련·휴식·외출·레이스·섬특훈·보건실. 모르면 빈 글자 */
  action: string;
  target: string;
  /** 말한 이유가 자료에 있음. 이유의 글은 읽지 않는다 */
  hasReason: boolean;
  unsure: boolean;
  trainings: TrainingRow[];
  /** 어느 훈련을 눌러 보았는지 앎 */
  trainingsKnown: boolean;
  /** 이 턴에 이벤트가 없었음. 모르면 null */
  quiet: boolean | null;
}

/** 이벤트와 스킬 한 줄이 어느 때의 것인지 */
export interface Moment {
  label: string;
  turn: number | null;
  time: number | null;
  timeText: string;
}
export interface EventRow extends Moment {
  title: string;
  /** 카드 칸의 서포트나 육성마 id */
  card: { kind: 'support' | 'chara'; id: string } | null;
  energy: number | null;
  mood: Mood | null;
  choices: string[];
  /** 0부터. 모르면 null */
  picked: number | null;
}
export interface SkillRow extends Moment {
  kind: 'hint' | 'learn';
  skillId: string | null;
  hintLv: number | null;
}

export interface Run {
  /** 육성번호나 파일 이름 */
  id: string;
  /** tables = CSV 여섯 개, video = 영상 한 편에 하나 */
  format: 'tables' | 'video';
  /** 같은 사람인지 가르는 값(결과에는 그대로 적지 않는다) */
  person: string | null;
  server: string | null;
  scenario: { id: string; name: string } | null;
  /** 모르면 null */
  purpose: 'main' | 'factor' | null;
  trainee: string | null;
  supports: (string | null)[];
  targets: Record<StatName, number | null> | null;
  /** 육성을 끝냈을 때의 스탯 */
  final: Record<StatName, number | null> | null;
  coreSkills: string[];
  turns: TurnRow[];
  events: EventRow[];
  skills: SkillRow[];
}
