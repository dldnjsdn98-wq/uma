import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { MAX_CALIBRATION_PAIRS } from '@uma/domain/kr-release';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * 한국 서버 일정 보정(store: shell.krCalibration, DOM-08).
 * 사용자가 확인한 (일본 날짜, 한국 날짜) 쌍 1~3개. 격차 모델에 기준점으로 더해 예상일을 고친다.
 * 백업에 넣는다(설정 묶음).
 */
export const krCalibrationSchema = z.object({
  pairs: z
    .array(
      z.object({
        jpDate: isoDate,
        krDate: isoDate,
        /** 무엇의 날짜인지(예: "키타산 블랙 픽업"). 선택 */
        note: z.string().max(40),
      }),
    )
    .max(MAX_CALIBRATION_PAIRS),
});
export type KrCalibrationSettings = z.infer<typeof krCalibrationSchema>;
export type KrCalibrationPairInput = KrCalibrationSettings['pairs'][number];

export const krCalibrationStore = defineStore<KrCalibrationSettings>({
  name: 'shell.krCalibration',
  version: 1,
  schema: krCalibrationSchema,
  defaults: () => ({ pairs: [] }),
});
