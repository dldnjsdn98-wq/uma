#!/usr/bin/env bash
# 빌드한 APK를 직접 확인한다(T19, T23). 라이브러리의 매니페스트와 코드가 병합으로 끼어들 수 있어 소스만으로는 모른다.
#  1. 권한이 허용 목록과 정확히 같다(더 있어도, 빠져도 실패)
#  2. ML Kit의 사용 통계를 서버로 보내는 구성 요소와 코드가 없다
#  3. Capacitor가 플러그인 호출 내용(API 키, 물어본 내용)을 logcat에 쓰지 않는다
#  4. ML Kit에 든 오픈소스의 고지가 들어 있다(설정 > 정보에서 연다)
#  5. 다른 앱이 부를 수 있는(exported) 구성 요소와 거기 걸린 권한이 허용 목록과 정확히 같다
# 사용: ANDROID_HOME=… scripts/check-apk.sh <apk>
set -euo pipefail

apk=$1
tools=$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -n1)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail=0
error() {
  echo "::error::$1"
  fail=1
}

sort >"$work/allowed" <<'EOF'
android.permission.FOREGROUND_SERVICE
android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION
android.permission.FOREGROUND_SERVICE_SPECIAL_USE
android.permission.INTERNET
android.permission.POST_NOTIFICATIONS
android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
android.permission.SYSTEM_ALERT_WINDOW
android.permission.VIBRATE
kr.gongbang.uma.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION
EOF
"$tools/aapt2" dump permissions "$apk" | tee "$work/permissions"
sed -nE "s/^uses-permission[^:]*: name='([^']+)'.*/\1/p" "$work/permissions" | sort -u >"$work/actual"
if ! diff "$work/allowed" "$work/actual" >"$work/diff"; then
  cat "$work/diff"
  error "APK의 권한이 허용 목록과 달라요(< 빠짐, > 더 있음). 일부러 바꿨으면 scripts/check-apk.sh의 목록도 고치세요"
fi

"$tools/aapt2" dump xmltree --file AndroidManifest.xml "$apk" >"$work/manifest"
grep -q 'kr.gongbang.uma.MainActivity' "$work/manifest" || error "매니페스트를 읽지 못했어요"
if grep -E 'com\.google\.android\.datatransport|"backend:' "$work/manifest"; then
  error "통계 전송 구성 요소가 매니페스트에 있어요(tools:node=\"remove\" 확인)"
fi

unzip -q "$apk" '*.dex' -d "$work"
for dex in "$work"/*.dex; do "$tools/dexdump" "$dex"; done | sed -nE "s/^ *Class descriptor *: '(.*)'/\1/p" >"$work/classes"
grep -q '^Lkr/gongbang/uma/MainActivity;' "$work/classes" || error "dex를 읽지 못했어요"
# CCTDestination은 보내지 않는 대역(app/src/main/java/com/google/…)이라 있어야 한다
if grep '^Lcom/google/android/datatransport/cct/' "$work/classes" | grep -vE '/CCTDestination(\$Companion)?;$'; then
  error "통계를 보내는 코드(transport-backend-cct)가 APK에 있어요(build.gradle의 exclude 확인)"
fi

if ! unzip -p "$apk" assets/capacitor.config.json | grep -qE '"loggingBehavior": *"none"'; then
  error "Capacitor 로그가 켜져 있어 API 키가 logcat에 남아요(capacitor.config.json의 loggingBehavior)"
fi

if ! unzip -p "$apk" assets/public/assets/licenses/mlkit-third-party.txt | grep -c 'TensorFlow' >/dev/null; then
  error "ML Kit의 오픈소스 고지가 APK에 없어요(app/licenses.gradle)"
fi

# 구성 요소마다 "이름 권한"(권한이 없으면 -). 속성은 요소 바로 아래 줄에 온다
sort >"$work/exported-allowed" <<'EOF'
androidx.profileinstaller.ProfileInstallReceiver android.permission.DUMP
kr.gongbang.uma.MainActivity -
kr.gongbang.uma.quick.QuickTileService android.permission.BIND_QUICK_SETTINGS_TILE
EOF
awk '
  function flush() { if (open) print name, (perm ? perm : "-"); open = 0; name = perm = "" }
  / E: / { flush(); inside = ($0 ~ / E: (activity|activity-alias|service|receiver|provider) /) }
  inside && /:name\(/ { split($0, q, "\""); name = q[2] }
  inside && /:permission\(/ { split($0, q, "\""); perm = q[2] }
  inside && /:exported\(.*=true/ { open = 1 }
  END { flush() }
' "$work/manifest" | sort >"$work/exported"
if ! diff "$work/exported-allowed" "$work/exported" >"$work/diff"; then
  cat "$work/diff"
  error "다른 앱이 부를 수 있는 구성 요소가 허용 목록과 달라요(< 빠짐, > 더 있음). 일부러 바꿨으면 권한을 확인하고 목록도 고치세요"
fi

[ "$fail" = 0 ] && echo "APK 확인: 권한 $(wc -l <"$work/actual" | tr -d ' ')개, 통계 전송 없음, 호출 로그 꺼짐, 오픈소스 고지 있음, exported $(wc -l <"$work/exported" | tr -d ' ')개"
exit "$fail"
