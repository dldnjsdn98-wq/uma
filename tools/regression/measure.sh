#!/bin/bash
# 작업 폴더 하나를 재어 결과를 out에 남긴다. 시간에 민감한 단계가 섞이지 않게 정적 검사 말고는 하나씩 돈다.
#   tools/regression/measure.sh <작업 폴더> <결과 폴더>
set -u
[ $# = 2 ] || { echo "쓰는 법: $0 <작업 폴더> <결과 폴더>"; exit 2; }
HERE=$(cd "$(dirname "$0")" && pwd)
TREE=$(cd "$1" && pwd) || exit 2
mkdir -p "$2" && OUT=$(cd "$2" && pwd) || exit 2
cd "$TREE" || exit 2
# 리포트 단계가 docs/tasks의 파일을 다시 쓰고 되돌리므로, 커밋하지 않은 변경이 있으면 시작하지 않는다
[ -z "$(git status --porcelain)" ] || { echo "커밋하지 않은 변경이 있습니다: $TREE"; exit 2; }
[ -z "$(ls -A "$OUT")" ] || { echo "결과 폴더가 비어 있지 않습니다: $OUT"; exit 2; }

git rev-parse HEAD > "$OUT/commit"
step() {
  local name=$1 start=$SECONDS
  shift
  "$@" > "$OUT/$name.log" 2>&1
  echo "$name exit=$? $((SECONDS - start))s" | tee -a "$OUT/summary"
}

step install pnpm install --frozen-lockfile
step lint pnpm lint &
step format pnpm format:check &
step typecheck pnpm typecheck &
wait
step test pnpm test --reporter=json --reporter=default --outputFile.json="$OUT/unit.json"
step checkdata pnpm check:data
step golden pnpm golden:check
step build pnpm build
step extension pnpm build:extension
step e2e env CI=1 PLAYWRIGHT_JSON_OUTPUT_NAME="$OUT/e2e.json" xvfb-run -a pnpm test:e2e --reporter=json,list
step deps npx depcruise apps packages tools e2e fixtures --config .dependency-cruiser.cjs \
  --exclude '(^|/)(dist|out|coverage|node_modules)/|^tools/lint-tests/fixtures/|^apps/android/android/' \
  --output-type json --output-to "$OUT/deps.json"
step fixtures node "$HERE/fixtures-hash.mjs" "$TREE"
step reports env DECK_REPORT=1 PLANNER_REPORT=1 FACTORS_SCORE_REPORT=1 npx vitest run tools/golden
mkdir -p "$OUT/reports"
for f in docs/tasks/img/T07-coverage.md docs/tasks/img/T09-report.md docs/tasks/T12-score-report.md; do
  cp "$f" "$OUT/reports/"
  git checkout -q -- "$f"
done
step visiongolden pnpm --filter ./tools/golden run vision:check
step capture pnpm --filter @uma/tool-capture-check measure
step training pnpm --filter @uma/tool-capture-check measure:training
step bundle node "$HERE/bundle.mjs" "$TREE"
step web node "$HERE/screens.mjs" "$TREE" "$OUT/web" web
step desktop xvfb-run -a node "$HERE/screens.mjs" "$TREE" "$OUT/desktop" desktop
