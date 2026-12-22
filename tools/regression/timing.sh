#!/bin/bash
# 두 작업 폴더의 시작·화면 전환·인식 시간을 번갈아 세 번씩 잰다(한 번 잰 값은 기계 편차가 크다). 둘 다 빌드되어 있어야 한다.
#   tools/regression/timing.sh <기준 폴더> <비교 폴더> <결과 폴더>
set -u
[ $# = 3 ] || { echo "쓰는 법: $0 <기준 폴더> <비교 폴더> <결과 폴더>"; exit 2; }
HERE=$(cd "$(dirname "$0")" && pwd)
BASE=$(cd "$1" && pwd) && HEAD=$(cd "$2" && pwd) || exit 2
mkdir -p "$3" && OUT=$(cd "$3" && pwd) || exit 2
for i in 1 2 3; do
  for side in base head; do
    if [ $side = base ]; then cd "$BASE" || exit 2; else cd "$HEAD" || exit 2; fi
    CI=1 PLAYWRIGHT_JSON_OUTPUT_NAME="$OUT/perf-$side-$i.json" xvfb-run -a \
      npx playwright test --trace off e2e/desktop/perf.spec.ts e2e/web/perf.spec.ts --reporter=json > "$OUT/perf-$side-$i.log" 2>&1 ||
      echo "성능 e2e 실패: $OUT/perf-$side-$i.log"
    pnpm --filter @uma/tool-capture-check measure --only=9x16 > "$OUT/capture-$side-$i.log" 2>&1 ||
      echo "인식 측정 실패: $OUT/capture-$side-$i.log"
  done
done
node "$HERE/timing.mjs" "$OUT"
