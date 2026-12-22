/** 엔진 기준값이 함께 쓰는 것 */
export const round = (v, d = 6) => (typeof v === 'number' ? Math.round(v * 10 ** d) / 10 ** d : v);

/** 기준값 파일 머리말 */
export const meta = (name, how) => ({
  name,
  generatedBy: 'tools/golden/src/generate.mjs',
  engine: how,
  inputs: 'legacy/dist/data (현행 데이터) + 고정 시드 시나리오',
});
