/** 프레임 소유권(패키지 안에서만 쓴다) */
import { isRgbaPixels, type Frame } from '@uma/schema/capture';

/** 분석기로 넘기지 않은 프레임을 닫는다(RGBA는 닫을 것이 없다) */
export function closeFrame(f: Frame): void {
  if (!isRgbaPixels(f.pixels)) f.pixels.close();
}
