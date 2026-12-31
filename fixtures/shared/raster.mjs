/**
 * RGBA 그림 ↔ sharp. sharp는 호출하는 쪽이 넘긴다(이 폴더는 패키지가 아니어서 의존성을 갖지 않는다).
 */
import { Buffer } from 'node:buffer';
import path from 'node:path';
import { ASSETS } from './public-data.mjs';

const toRgba = ({ data, info }) => ({
  width: info.width,
  height: info.height,
  data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
});

/** RGBA 그림을 sharp 입력으로 */
export const fromRgba = (sharp, img) =>
  sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), {
    raw: { width: img.width, height: img.height, channels: 4 },
  });

/** 파일·버퍼를 RGBA 그림으로 */
export const decode = async (sharp, input) =>
  toRgba(await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));

/** JPEG로 한 번 압축한 그림(영상·캡처의 화질 손실 흉내). quality가 없으면 그대로 */
export const jpeg = async (sharp, img, quality) =>
  quality ? decode(sharp, await fromRgba(sharp, img).jpeg({ quality }).toBuffer()) : img;

/** 도감 그림(packages/assets/images)을 w×h로 */
export const art = async (sharp, kind, id, w, h) =>
  decode(sharp, await sharp(path.join(ASSETS, kind, `${id}.webp`)).resize(w, h, { fit: 'cover' }).png().toBuffer());

/** 그림 위에 같은 크기의 SVG 요소(글자 등)를 겹친다 */
export async function overlaySvg(sharp, img, elements) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}">${elements.join('')}</svg>`;
  return toRgba(
    await fromRgba(sharp, img)
      .composite([{ input: Buffer.from(svg) }])
      .raw()
      .toBuffer({ resolveWithObject: true }),
  );
}
