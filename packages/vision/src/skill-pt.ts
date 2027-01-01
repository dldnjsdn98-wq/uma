/**
 * 스킬 화면의 '현재 스킬 Pt'(B13): 반투명한 회색 바탕 위의 흰 테두리를 두른 주황 숫자. 뒤의 배경이 비쳐 밝기가 고르지 않으므로
 * 밝기가 아니라 색으로 떼고, 육성 화면과 같은 글꼴이라 같은 본(`readDigits`)과 견준다. 순수 계산(DOM 없음).
 */
import { findBlobs, heightOf, readDigits, widthOf } from './digits.ts';
import { resizeRgba, type RgbaImage } from './image.ts';

/** 본으로 견줄 때의 숫자 높이(px). 이보다 작으면 최대 3배까지 키운다 */
const TARGET = 57;
/**
 * 빨강 − 파랑이 가장 진한 곳의 이만큼을 넘으면 숫자다. 바탕은 20 이하다. 압축하면 얇은 획의 색이 옅어지므로(230 → 157~189)
 * 정해진 값으로 자르지 않는다. 태블릿 프레임에서 0.5~0.6은 모두 읽고, 0.45부터는 이웃한 숫자가 붙는다
 */
const INK_RATIO = 0.55;
/** 가장 진한 곳이 이보다 옅으면 숫자가 없거나 창이 뜨며 흐려진 화면이다 */
const INK_MIN = 80;
/** 가장 진한 곳으로 보는 자리: 짙은 쪽에서 이만큼 안쪽. 한 자리 수도 칸의 3%쯤을 채운다 */
const PEAK_AT = 0.01;
/** 숫자 높이의 범위(digitHeight 대비). 실측 0.91~1.00 */
const SIZE = [0.85, 1.15] as const;
/** 이보다 작은 조각(digitHeight 대비)은 압축 얼룩으로 본다 */
const SPECK = 0.2;
/** 숫자의 오른쪽 끝이 정해진 자리에서 벗어나도 되는 폭(digitHeight 대비). 숫자 하나는 0.78이다 */
const EDGE_SLACK = 0.3;
/** 이웃한 숫자의 오른쪽 끝 사이(digitHeight 대비). 실측 0.70~0.84: 더 벌어지면 가운데 숫자를 잃은 것이다 */
const PITCH_MAX = 1.1;
const DIGITS_MAX = 4;
/**
 * 맨 앞 숫자의 왼쪽이 빈 바탕인지 보는 기준. 가리지 않은 태블릿 프레임 576장에서 빨강 − 파랑은 13 이하, 밝기는 206~235였다.
 * 80% 흐려진 숫자도 30쯤 남고, 우리 버블과 패널은 이 밝기 밖이다
 */
const BLANK = { orange: 22, dark: 190, light: 245 };
/** 숫자의 흰 테두리와 번진 색이 닿는 폭(digitHeight 대비). 이만큼은 건너뛴다 */
const OUTLINE = 0.18;
/** 바탕이 아닌 점이 이만큼(digitHeight² 대비) 넘어야 흔적이다. 압축 얼룩 몇 점은 넘긴다 */
const TRACE_MIN = 0.01;

/**
 * 숫자가 놓이는 줄(top~bottom)에 흐려진 숫자나 덮은 창의 흔적이 있는지. 있으면 자릿수나 획을 잃은 것일 수 있다: 우리 창의
 * 자리(occlusions)는 늦게 오기도 해서 그림에서도 본다. from열의 왼쪽은 빈 바탕이어야 하고, 숫자 쪽에는 주황이 아닌 어두운 점이
 * 없어야 한다(가리지 않은 프레임에서 0점)
 */
function hasTrace(
  img: RgbaImage,
  orange: Int16Array,
  from: number,
  top: number,
  bottom: number,
  limit: number,
): boolean {
  let n = 0;
  for (let y = top; y <= bottom; y++)
    for (let x = 0; x < img.width; x++) {
      const i = y * img.width + x;
      const light =
        img.data[i * 4]! * 0.299 + img.data[i * 4 + 1]! * 0.587 + img.data[i * 4 + 2]! * 0.114;
      const tinted = orange[i]! > BLANK.orange;
      if (
        x < from
          ? tinted || light < BLANK.dark || light > BLANK.light
          : !tinted && light < BLANK.dark
      )
        n++;
    }
  return n > limit;
}

/**
 * 칸에 적힌 Pt. 숫자가 아닌 주황 조각이 섞였거나, 하나라도 본과 또렷이 닮지 않았거나, 맨 끝 숫자가 제자리에 없으면 null이다:
 * 자릿수를 잃은 값을 내지 않는다. 맨 앞 숫자의 왼쪽에 무언가 남아 있어도 null이다.
 * @param digitHeight 이미지 안에서 숫자 하나의 높이(px)
 * @param right 맨 끝 숫자의 오른쪽 끝(px). 게임은 숫자를 오른쪽에 맞춘다
 */
export function readSkillPt(img: RgbaImage, digitHeight: number, right: number): number | null {
  const k = Math.min(3, Math.max(1, TARGET / digitHeight));
  const big =
    k > 1.05 ? resizeRgba(img, Math.round(img.width * k), Math.round(img.height * k)) : img;
  const scale = big.width / img.width;
  const unit = digitHeight * scale;
  const orange = new Int16Array(big.width * big.height);
  for (let i = 0; i < orange.length; i++) orange[i] = big.data[i * 4]! - big.data[i * 4 + 2]!;
  const peak = orange.slice().sort()[Math.floor(orange.length * (1 - PEAK_AT))] ?? 0;
  if (peak < INK_MIN) return null;
  const data = new Uint8ClampedArray(big.data.length).fill(255);
  orange.forEach((v, i) => {
    if (v >= peak * INK_RATIO) data.fill(0, i * 4, i * 4 + 3);
  });
  const bin = { width: big.width, height: big.height, data };
  const marks = findBlobs(bin).blobs.filter(
    (b) => Math.max(widthOf(b), heightOf(b)) > unit * SPECK,
  );
  if (!marks.length || marks.length > DIGITS_MAX) return null;
  if (marks.some((b) => heightOf(b) < unit * SIZE[0] || heightOf(b) > unit * SIZE[1])) return null;
  const ends = marks.map((b) => b.right + 1).sort((a, b) => a - b);
  if (Math.abs(ends.at(-1)! - right * scale) > unit * EDGE_SLACK) return null;
  if (ends.some((x, i) => i > 0 && x - ends[i - 1]! > unit * PITCH_MAX)) return null;
  const from = Math.min(...marks.map((b) => b.left)) - Math.round(unit * OUTLINE);
  const top = Math.min(...marks.map((b) => b.top));
  const bottom = Math.max(...marks.map((b) => b.bottom));
  if (hasTrace(big, orange, from, top, bottom, unit * unit * TRACE_MIN)) return null;
  const { text, sure } = readDigits(bin);
  // 칸 끝에 닿은 숫자는 readDigits가 빼므로 수가 맞는지 본다. 0으로 시작하는 수는 앞자리를 잃은 것이다
  if (!sure || text.length !== marks.length || !/^(0|[1-9]\d*)$/.test(text)) return null;
  return Number(text);
}
