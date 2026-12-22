/**
 * 비전 엔진 회귀 기준값(T03 완료 기준 1·4). 현행 엔진을 그대로 돌려 결과를 fixtures/golden에 둔다.
 *
 *   node tools/golden/src/vision.mjs           # 생성
 *   node tools/golden/src/vision.mjs --check   # 다시 계산해 비교
 *
 * 1) vision-ownership.json — legacy/dist/ownership-worker.js(OpenCV.js ORB)를 vm에서 실행.
 *    입력: fixtures/vision/collection.mjs의 합성 보유 목록(도감 이미지 격자, 개인정보 없음) + legacy 템플릿(vision-templates.json)
 * 2) vision-stitch.json — legacy/dist/receipt-matcher.js + receipts.js 합성 공식(vision/stitch.mjs의 legacyPlan)
 *    입력: fixtures/vision/synth.mjs의 합성 영수증 스크롤 화면
 *
 * 새 엔진과의 비교는 tools/vision-check의 테스트가 한다(같은 입력을 다시 만든다).
 */
import { writeOrCompare } from './lib/output.mjs';
import { ownershipCases } from './vision/ownership.mjs';
import { stitchCases } from './vision/stitch.mjs';

const check = process.argv.includes('--check');

const outputs = [
  ['vision-ownership.json', await ownershipCases()],
  ['vision-stitch.json', await stitchCases()],
];
const differs = writeOrCompare(
  outputs.map(([file, value]) => [file, `${JSON.stringify(value, null, 1)}\n`]),
  check,
);
for (const file of differs) console.error(`golden check: ${file} 달라짐`);
if (differs.length) process.exit(1);
