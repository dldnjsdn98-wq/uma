# tools/vision-check — 비전 엔진 검증(T03)

`@uma/vision`을 실제 OpenCV.js·tesseract.js와 fixture로 확인한다(vision 패키지는 순수 규칙상 Node API·fixture를 쓰지 않아 여기 둔다).

| 테스트            | 내용                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `orb.test.ts`     | 합성 보유 목록(도감 이미지 격자)에서 초상화 6개를 대표 후보로 찾음, 1100px 축소 좌표, 취소                                                    |
| `stitch.test.ts`  | 합성 스크롤 화면 3장을 순서와 상관없이 원본과 **픽셀 단위로 같게** 복원(헤더·푸터 한 번씩), 높이 상한                                         |
| `compare.test.ts` | 현행 엔진 기준값(`fixtures/golden/vision-*.json`, `node tools/golden/src/vision.mjs`)과 비교. 기본은 첫 시나리오만, 전부는 `VISION_COMPARE=1` |
| `ocr.test.ts`     | 동봉 kor 학습 데이터로 한국어 줄 인식(한글 글꼴 없는 환경은 건너뜀)                                                                           |

fixture(`fixtures/vision/`)는 저장소 도감 이미지와 절차 생성 그림만 쓴다. 개인 스크린샷은 넣지 않는다.
