/** 실기기 태블릿이 처리하는 것과 같은 프레임 만들기. 작은 글자의 결함은 이 조건에서만 보인다 */
import sharp from 'sharp';

export const WIDTH = 720;
export const HEIGHT = 1148;
/** 원본을 민 자리(1픽셀 미만) */
export type Phase = readonly [number, number];

/** 앱이 처리하는 프레임: 원본에서 이웃한 네 점만 섞어 줄이고(phase만큼 민 자리), JPEG 90으로 압축했다 푼다 */
export async function deviceFrames(file: string, phases: readonly Phase[]) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [kx, ky] = [info.width / WIDTH, info.height / HEIGHT];
  const at = (v: number, k: number, max: number) =>
    Math.min(max - 1.001, Math.max(0, (v + 0.5) * k - 0.5));
  return Promise.all(
    phases.map(async ([px, py]) => {
      const out = Buffer.alloc(WIDTH * HEIGHT * 3);
      for (let y = 0; y < HEIGHT; y++) {
        const fy = at(y + py, ky, info.height);
        const b = fy % 1;
        for (let x = 0; x < WIDTH; x++) {
          const fx = at(x + px, kx, info.width);
          const a = fx % 1;
          const i = (Math.floor(fy) * info.width + Math.floor(fx)) * 3;
          const j = i + info.width * 3;
          for (let c = 0; c < 3; c++)
            out[(y * WIDTH + x) * 3 + c] =
              (data[i + c]! * (1 - a) + data[i + 3 + c]! * a) * (1 - b) +
              (data[j + c]! * (1 - a) + data[j + 3 + c]! * a) * b;
        }
      }
      const jpeg = await sharp(out, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
        .jpeg({ quality: 90 })
        .toBuffer();
      const rgba = await sharp(jpeg).ensureAlpha().raw().toBuffer();
      return { width: WIDTH, height: HEIGHT, data: new Uint8ClampedArray(rgba) };
    }),
  );
}
