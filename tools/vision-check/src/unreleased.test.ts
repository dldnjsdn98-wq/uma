/**
 * 미해방 구분 띠 찾기(사진 보유 등록): 실기기 목록 프레임 8장(갤럭시 폴드)에서 띠가 있는 두 장만 찾고
 * 나머지 보유·서포트 목록에서는 찾지 않는다. 사진 등록과 같은 배율(photoMatchPlan)로 본다.
 * 인자·육성 화면은 다른 초록 요소를 띠로 볼 수 있어 대상이 아니다(사진 등록은 보유 목록 사진용).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { findUnreleasedBand, photoMatchPlan } from '@uma/vision';

const DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../fixtures/capture/fold',
);
/** 띠 윗변(원본 좌표, 프레임을 보고 잰 값) */
const BAND: Record<string, number> = { unfold_owned_08: 528, fold_owned_uma_12: 1418 };

describe.skipIf(!fs.existsSync(DIR))('미해방 띠: 실기기 목록 프레임 8장', () => {
  const files = fs.existsSync(DIR)
    ? fs.readdirSync(DIR).filter((f) => /_(owned|support)_.*\.jpg$/.test(f))
    : [];
  for (const f of files) {
    const name = f.replace('.jpg', '');
    it(`${name}: ${BAND[name] ? `띠 ${BAND[name]}px` : '띠 없음'}`, async () => {
      const meta = await sharp(path.join(DIR, f)).metadata();
      const plan = photoMatchPlan(meta.width!, meta.height!);
      const { data, info } = await sharp(path.join(DIR, f))
        .resize(plan.width, plan.height)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const y = findUnreleasedBand(
        { width: info.width, height: info.height, data: new Uint8ClampedArray(data) },
        plan.gameWidth,
      );
      if (BAND[name] === undefined) expect(y).toBeNull();
      else expect(Math.abs(y! / plan.scale - BAND[name]!)).toBeLessThanOrEqual(15);
    });
  }
});
