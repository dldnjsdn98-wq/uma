type Rgba = { width: number; height: number; data: Uint8ClampedArray };
type FactorColor = 'blue' | 'red' | 'green' | 'white';

export interface ScenarioTruth {
  cards?: string[];
  supports?: { id: string; limitBreak: number }[];
  factors?: { name: string; stars: number; color: FactorColor }[];
}

export interface CaptureScenario {
  name: string;
  kind: string;
  frames: (() => Promise<Rgba>)[];
  /** 프레임별 정답 화면 종류(없으면 모두 kind) */
  frameKinds?: string[];
  truth: ScenarioTruth;
}

export const FACTOR_COLORS: Record<FactorColor, [number, number, number]>;
export const BLUE_FACTORS: string[];
export const RED_FACTORS: string[];
export function factorDictionary(): string[];
export function truthData(seed?: number): Required<ScenarioTruth>;
export function scrollOffsets(
  contentH: number,
  windowH: number,
  o?: { step?: number; pauses?: number; seed?: number },
): number[];
/** SSR 서포트 한국어 이름·칭호(칭호가 일본어뿐이면 null) */
export function supportNames(): Map<string, { name: string; title: string | null }>;
/** 서포트 상세 한 프레임(칭호·이름 글자 + 그림 + 돌파) */
export function detailFrame(
  sharp: unknown,
  item: { id: string; limitBreak: number; name?: string; title?: string | null },
  o: {
    W: number;
    H: number;
    post?: { jpeg?: number; letterbox?: { width: number; height: number } };
    seed?: number;
    art?: 'clean' | 'degraded' | 'none';
  },
): Promise<Rgba>;
export function captureScenarios(
  sharp: unknown,
  o?: {
    width?: number;
    height?: number;
    seed?: number;
    jpeg?: number;
    letterbox?: { width: number; height: number };
  },
): Promise<CaptureScenario[]>;

/** 기준 9:16 정규화 (y, h) → 높이 H 화면의 픽셀 [y, h] (기준점 배치, T04) */
export const BASE_ASPECT: number;
export function anchorY(
  y: number,
  h: number,
  anchor: 'top' | 'bottom' | 'center' | 'fill' | 'scale',
  W: number,
  H: number,
): [number, number];
/** 기준 9:16 정규화 (x, w) → 폭 W 픽셀 [x, w]. 기준보다 넓은 화면에서만 높이 기준 가로 기준점 */
export function anchorX(
  x: number,
  w: number,
  ax: 'left' | 'center' | 'right',
  W: number,
  H: number,
): [number, number];
export function fillA(
  img: Rgba,
  x: number,
  y: number,
  w: number,
  h: number,
  anchor: 'top' | 'bottom' | 'center' | 'fill' | 'scale',
  rgb: [number, number, number],
  ax?: 'left' | 'center' | 'right',
): void;
/** 화면 틀(헤더·탭 마커·하단 메뉴)만 그린 프레임 */
export function chrome(kind: string, W: number, H: number, seed: number): Rgba;
/** 목록 창(픽셀) */
export function listWindow(
  W: number,
  H: number,
): { top: number; height: number; left: number; width: number };
