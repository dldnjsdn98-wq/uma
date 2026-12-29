/**
 * 추천을 게임 화면 위에 두를 자리(T26). 훈련 단추와 선택지에서, 테두리와 글자를 그려도 그 화면에서 읽는 값을 가리지 않는
 * 자리를 낸다. 화면을 읽는 인식기(`training-menu`, `training-event`)가 프레임마다 적어 둔 것을 모아 내므로, 그 인식기들
 * 뒤에 등록한다. 여기서는 화면을 읽지 않는다
 */
import {
  type NormRect,
  type RecognitionEvent,
  type ScreenKind,
  type TrainingSpot,
} from '@uma/schema/capture';
import { normRect, type FrameInfo, type Rect } from '@uma/vision';
import type { AnalyzedFrame, ScreenRecognizer } from '../registry.ts';
import { coveredBy, gameColumn } from './training-region.ts';

type SpotsEvent = Extract<RecognitionEvent, { type: 'training-spots' }>;

/**
 * 화면을 나온 그 프레임에서 지우려면 다음 화면도 보아야 한다. 다른 육성 인식기가 이미 보는 화면만 넣는다: 아무도 보지 않는
 * 화면(보유 목록 등)까지 넣으면 가져오기에 분석기를 양보하지 않게 된다(파이프라인의 yieldToReaders)
 */
const KINDS: readonly ScreenKind[] = [
  'training-hud',
  'training-event',
  'training-hint',
  'training-skills',
  'training-start',
  'support-detail',
  'factor-detail',
  'other',
];

/** 이 프레임에서 본 훈련 메뉴 */
export interface MenuNote {
  key: string;
  camp: boolean;
  /** 고른 훈련(0~4). 고른 단추는 위로 올라간다. [섬 특훈]을 골랐으면 null */
  selected: number | null;
  /** 단추 다섯의 가운데 x(프레임 px) */
  buttons: readonly number[];
  avoid: readonly Rect[];
}
/** 이 프레임에서 본 이벤트. choices = `training-event`의 choices와 같은 순서의 단추 */
export interface EventNote {
  key: string;
  choices: readonly Rect[] | null;
  avoid: readonly Rect[];
  /** 이 프레임에서 시작한 이벤트면, 이미 먼저 낸 지우기(`eventOpened`) */
  opened?: SpotsEvent;
}
interface Notes {
  menu?: MenuNote;
  event?: EventNote;
  /** 육성 메인. avoid = 프로필에 없는 읽는 자리(무인도의 건설 Pt), soft = 단추와 이름 */
  main?: { avoid: readonly Rect[]; soft: readonly Rect[] };
}
const notes = new WeakMap<FrameInfo, Notes>();
export const noteMenu = ({ info }: AnalyzedFrame, menu: MenuNote) => notes.set(info, { menu });
export const noteMain = ({ info }: AnalyzedFrame, main: NonNullable<Notes['main']>) =>
  notes.set(info, { main });
export const noteEvent = ({ info }: AnalyzedFrame, event: EventNote) => notes.set(info, { event });

/**
 * 단추에서 테두리를 두를 자리. 단위는 게임 열 폭, half는 가운데에서 좌우로, top·bottom은 화면 아래 끝에서 위로(태블릿 실측).
 * 선은 이 바깥에 그려지고 메울 때 조금 번지므로 0.009까지 비워 둔다.
 * - 보통 메뉴의 둥근 단추는 둘레에 우정 테두리가 있고 이웃 단추와 붙어 있어 다 두르지 못한다. `!` 아래, 우정 테두리 안쪽에서
 *   훈련 이름과 Lv만 두른다
 * - 섬 합숙의 네모난 단추는 둘레를 읽지 않아 `!`까지 모두 두른다
 * - 고른 단추는 위의 실패율과 아래의 '결정' 화살표 사이다
 */
const BUTTONS = {
  normal: {
    half: 0.055,
    flat: { top: 0.314, bottom: 0.2 },
    raised: { top: 0.372, bottom: 0.271 },
  },
  camp: {
    half: 0.083,
    flat: { top: 0.375, bottom: 0.197 },
    raised: { top: 0.445, bottom: 0.27 },
  },
} as const;
/** 글자 자리: 단추 그림의 아래쪽, 훈련 이름 위. 올라간 단추에서는 그만큼 위다 */
const BUTTON_TAG = { half: 0.053, height: 0.032 };
const TAG_TOP = {
  normal: { flat: 0.312, raised: 0.37 },
  camp: { flat: 0.314, raised: 0.384 },
} as const;

/** 선택지 단추의 양 끝(열 왼쪽에서)과, 찾은 밝은 띠 바깥의 테두리 두께 */
const CHOICE = { left: 0.034, right: 0.966, border: 0.006 };
/** 선택지의 글자 자리: 단추 오른쪽 위, 단추 사이의 빈틈 */
const CHOICE_TAG = { width: 0.13, height: 0.03, inset: 0.02, gap: 0.004 };

function buttonSpots({ info: { area } }: AnalyzedFrame, m: MenuNote) {
  const unit = gameColumn(area).width;
  const bottom = area.y + area.height;
  const name = m.camp ? 'camp' : 'normal';
  const { half } = BUTTONS[name];
  const box = (x: number, h: number, top: number, low: number): Rect => ({
    x: x - h * unit,
    y: bottom - top * unit,
    width: 2 * h * unit,
    height: (top - low) * unit,
  });
  return m.buttons.map((x, i) => {
    const pose = i === m.selected ? 'raised' : 'flat';
    const at = BUTTONS[name][pose];
    const tag = TAG_TOP[name][pose];
    return {
      rect: box(x, half, at.top, at.bottom),
      tag: box(x, BUTTON_TAG.half, tag, tag - BUTTON_TAG.height),
    };
  });
}

function choiceSpots({ info: { area } }: AnalyzedFrame, choices: readonly Rect[]) {
  const { x, width: unit } = gameColumn(area);
  const { left, right, border } = CHOICE;
  const { width, height, inset, gap } = CHOICE_TAG;
  return choices.map((c) => {
    const rect: Rect = {
      x: x + left * unit,
      y: c.y - border * unit,
      width: (right - left) * unit,
      height: c.height + 2 * border * unit,
    };
    return {
      rect,
      tag: {
        x: x + (right - inset - width) * unit,
        y: rect.y - (gap + height) * unit,
        width: width * unit,
        height: height * unit,
      },
    };
  });
}

/** 인식기가 이 화면에서 읽거나 화면을 알아보는 자리(프로필). 선택지 단추를 찾았으면 고정 칸은 읽지 않는다 */
function profileAreas({ layout, area }: FrameInfo, found: boolean): Rect[] {
  const regions = Object.entries(layout?.regions ?? {}).filter(
    ([name]) => !(found && name.startsWith('choice')),
  );
  return [...regions.map(([, r]) => r), ...(layout?.probes ?? []).map((p) => p.at)].map((r) =>
    normRect(r, area),
  );
}

/** 이 프레임의 자리. 적어 둔 것이 없으면 테두리를 지우고 피할 자리만 낸다 */
function spotsEvent(frame: AnalyzedFrame, key: string, { menu, event, main }: Notes): SpotsEvent {
  const { info } = frame;
  const norm = (r: Rect): NormRect => {
    const n = (v: number) => Math.round(v * 1e4) / 1e4;
    return [
      n(r.x / info.width),
      n(r.y / info.height),
      n(r.width / info.width),
      n(r.height / info.height),
    ];
  };
  const choices = event?.choices;
  const found = menu ? buttonSpots(frame, menu) : choices ? choiceSpots(frame, choices) : [];
  const training = info.kind === 'training-hud' || info.kind === 'training-event';
  return {
    type: 'training-spots',
    at: frame.at,
    key,
    screen: menu ? 'menu' : choices ? 'event' : null,
    // 우리 버블·패널과 겹치면 그 자리는 모르는 것으로 둔다
    spots: found.map(({ rect, tag }): TrainingSpot | null =>
      [rect, tag].some((r) => coveredBy(info.occlusions, r, 0))
        ? null
        : { rect: norm(rect), tag: norm(tag) },
    ),
    avoid: training
      ? [...profileAreas(info, !!choices), ...((menu ?? event ?? main)?.avoid ?? [])].map(norm)
      : [],
    ...(main?.soft.length && { soft: main.soft.map(norm) }),
  };
}

/** 다른 이벤트가 시작됐다: 새 key로 지운다. 그 이벤트의 `training-event`보다 먼저 나가야 해서 이벤트 인식기가 낸다 */
export const eventOpened = (frame: AnalyzedFrame, note: EventNote): SpotsEvent =>
  spotsEvent(frame, note.key, { event: { ...note, choices: null } });

const contentOf = ({ key, screen, spots, avoid, soft }: SpotsEvent) =>
  JSON.stringify([key, screen, spots, avoid, soft]);

export function trainingSpotsRecognizer(): ScreenRecognizer {
  let key = '';
  let last = JSON.stringify([key, null, [], [], undefined]);
  return {
    id: 'training:spots',
    kinds: KINDS,
    async recognize(frame, ctx) {
      const note = notes.get(frame.info) ?? {};
      const { opened } = note.event ?? {};
      key = (note.menu ?? note.event)?.key ?? key;
      if (opened) last = contentOf(opened);
      const e = spotsEvent(frame, key, note);
      const now = contentOf(e);
      // 받는 쪽은 멈출 때 자리를 버린다: 다시 시작해 화면을 새로 본 프레임에서는 그대로여도 한 번 낸다
      const fresh = frame.kindChanged && !opened && e.avoid.length > 0;
      if (now === last && !fresh) return [];
      last = now;
      ctx.debug?.(
        `UmaCapture spots key=${key || '-'} screen=${e.screen ?? '-'} open=${e.spots.map((s) => (s ? 1 : 0)).join('') || '-'} avoid=${e.avoid.length} soft=${e.soft?.length ?? 0}`,
      );
      return [e];
    },
  };
}
