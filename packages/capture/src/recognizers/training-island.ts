/**
 * 시나리오 '무인도'의 훈련 메뉴 칸(TRN-13 3단계): 건설 Pt 상승량, 다음 건설까지 남은 Pt, 평가회까지 남은 턴.
 * 건설 계획 표는 화면 왼쪽 끝에, 평가회 칸은 게임 열에 붙는다. 단위는 게임 열 폭(태블릿·펼친 폴드 실측)
 */
import type { TrainingIsland } from '@uma/schema/capture';
import { binarizeForOcr, colorDistance, readDigits, readGains, type Rect } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { covered } from './training-region.ts';

type Box = readonly [x: number, y: number, width: number, height: number];
/** '건설 계획' 머리글의 주황 */
const HEADER: Box = [0.03, 0.421, 0.13, 0.019];
const HEADER_COLOR = [217, 116, 61] as const;
/** '앞으로 n pt' 줄의 글자 위쪽 여백. 첫 섬 특훈권까지는 파랑, 계획 완성까지는 분홍이다 */
const LEFT_BAR: Box = [0.04, 0.982, 0.14, 0.005];
const GOAL_COLORS = [
  { goal: 'ticket', color: [62, 55, 195] },
  { goal: 'plan', color: [217, 2, 166] },
] as const;
/** 이미 채웠을 때 그 자리에 뜨는 '계획 달성!' */
const DONE: Box = [0.05, 0.981, 0.12, 0.028];
/** 노랑~주황 바탕과 글자(rgb(255, 189~217, 24~154)) */
const isGold = (r: number, g: number, b: number) =>
  r >= 240 && g >= 150 && g <= 235 && b <= 195 && r - b >= 55;
const GAIN: Box = [0.2, 0.922, 0.14, 0.062];
const GAIN_DIGIT = 0.028;
const LEFT: Box = [0.106, 0.9825, 0.0665, 0.0275];
/** '평가회까지' 아래의 숫자. 게임 열 왼쪽에서 */
const EVAL: Box = [0.042, 0.2135, 0.08, 0.034];

/** 무인도의 칸. 건설 계획 표가 없거나 가려졌으면 null */
export async function readIsland(
  frame: AnalyzedFrame,
  ctx: RecognizerContext,
): Promise<TrainingIsland | null> {
  const { area, id } = frame.info;
  const unit = Math.min(area.width, (area.height * 9) / 16);
  const at = ([x, y, width, height]: Box, left = area.x): Rect => ({
    x: left + x * unit,
    y: area.y + y * unit,
    width: width * unit,
    height: height * unit,
  });
  const crop = async (r: Rect) => (covered(frame, r, 0) ? null : ctx.analyzer.crop(id, r, 4096));
  /** 흰 글자가 섞여 있어 평균이 아니라 비율로 본다 */
  const share = async (box: Box, test: (r: number, g: number, b: number) => boolean) => {
    const { data } = (await crop(at(box))) ?? { data: [] };
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (test(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
    return n * 4 > data.length * 0.4;
  };
  const isColor = (box: Box, color: readonly number[]) =>
    share(box, (...c) => colorDistance(c, color) <= 30);
  let goal: TrainingIsland['goal'] = null;
  for (const g of GOAL_COLORS) if (!goal && (await isColor(LEFT_BAR, g.color))) goal = g.goal;
  if (!goal && !(await isColor(HEADER, HEADER_COLOR))) return null;
  const done = goal ? false : (await share(DONE, isGold)) || null;
  const digits = async (r: Rect) => {
    const img = await crop(r);
    if (!img) return null;
    const read = readDigits(binarizeForOcr(img));
    if (!read.sure) return null;
    // 흐린 글자 하나가 칸 끝에 닿으면 그 글자만 빠지고 나머지가 또렷할 수 있다(91 → 1). 조금 다르게 잘라도 같아야 한다
    const pad = unit * 0.002;
    const wider = await crop({ ...r, y: r.y - pad, height: r.height + 2 * pad });
    const again = wider && readDigits(binarizeForOcr(wider));
    return again?.sure && again.text === read.text ? Number(read.text) : null;
  };
  const gainImg = await crop(at(GAIN));
  const gains = gainImg ? readGains(gainImg, GAIN_DIGIT * unit) : [];
  return {
    gain: gains.length === 1 ? gains[0]!.value : null,
    left: done ? null : await digits(at(LEFT)),
    goal,
    done,
    evalTurns: await digits(at(EVAL, area.x + (area.width - unit) / 2)),
  };
}
