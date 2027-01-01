/**
 * JS의 registerPlugin('이름')과 Kotlin의 @CapacitorPlugin(name = "이름")이 같은지 확인한다.
 * 이름이 다르면 네이티브 호출이 "not implemented"로 실패해 앱이 흰 화면에서 멈춘다(2026-12-11 실기기에서 발견).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const here = import.meta.dirname;
const javaRoot = join(here, '../android/app/src/main/java');

function kotlinFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? kotlinFiles(p) : p.endsWith('.kt') ? [p] : [];
  });
}

describe('Capacitor 플러그인 이름', () => {
  it('JS에서 부르는 이름은 모두 Kotlin 플러그인에 있다', () => {
    const js = readFileSync(join(here, 'native.ts'), 'utf8');
    const called = [...js.matchAll(/registerPlugin<[^>]+>\('([^']+)'\)/g)].map((m) => m[1]);
    const declared = kotlinFiles(javaRoot).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/@CapacitorPlugin\(\s*name\s*=\s*"([^"]+)"/g)].map(
        (m) => m[1],
      ),
    );
    expect(called.length).toBeGreaterThan(0);
    for (const name of called) expect(declared).toContain(name);
  });
});

describe('Capacitor 플러그인 메서드', () => {
  it('JS에서 부르는 메서드는 모두 그 Kotlin 플러그인의 @PluginMethod다', () => {
    const js = readFileSync(join(here, 'native.ts'), 'utf8');
    const vars = new Map(
      [...js.matchAll(/const (\w+) = registerPlugin<[^>]+>\('([^']+)'\)/g)].map((m) => [
        m[1]!,
        m[2]!,
      ]),
    );
    const methods = new Map<string, Set<string>>();
    for (const f of kotlinFiles(javaRoot)) {
      const src = readFileSync(f, 'utf8');
      const name = /@CapacitorPlugin\(\s*name\s*=\s*"([^"]+)"/.exec(src)?.[1];
      if (!name) continue;
      methods.set(name, new Set([...src.matchAll(/@PluginMethod\s+fun (\w+)/g)].map((m) => m[1]!)));
    }
    let checked = 0;
    for (const [v, plugin] of vars) {
      for (const m of js.matchAll(new RegExp(`\\b${v}\\.(\\w+)\\(`, 'g'))) {
        if (m[1] === 'addListener') continue;
        expect(methods.get(plugin), `${plugin}.${m[1]}`).toContain(m[1]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});

describe('서비스 상시 알림 동작', () => {
  it.each([
    ['kr/gongbang/uma/capture/ScreenCaptureService.kt', 'ACTION_SHOW_BUBBLE'],
    ['kr/gongbang/uma/overlay/OverlayKeepAliveService.kt', 'ACTION_HIDE'],
  ])('%s: 알림 단추가 보내는 동작(setAction)은 모두 onStartCommand가 처리한다', (file, must) => {
    const src = readFileSync(join(javaRoot, file), 'utf8');
    const sent = new Set([...src.matchAll(/setAction\((ACTION_\w+)\)/g)].map((m) => m[1]!));
    const start = src.indexOf('override fun onStartCommand');
    const body = src.slice(start, src.indexOf('\n    }\n', start));
    expect(sent).toContain(must);
    for (const a of sent)
      if (a !== 'ACTION_START') expect(body, a).toMatch(new RegExp(`action == ${a}\\b`));
  });

  it('알림의 [중지]는 버블까지 내리고, 시스템이 끊은 공유는 버블을 남긴다(D493)', () => {
    const src = readFileSync(
      join(javaRoot, 'kr/gongbang/uma/capture/ScreenCaptureService.kt'),
      'utf8',
    );
    const block = (from: string, close: string) => {
      const at = src.indexOf(from);
      expect(at, from).toBeGreaterThan(0);
      return src.slice(at, src.indexOf(close, at));
    };
    const stop = block('intent.action == ACTION_STOP', '\n        }\n');
    expect(stop).toMatch(/if \(\w+\.hidesBubble\) OverlayController\.hide\(\)/);
    // 끝내기 시작한 뒤에 내려야 상시 알림을 다시 그리지 않고(D490), 버블 지킴이도 켜지지 않는다
    expect(stop.indexOf('finish()')).toBeGreaterThan(0);
    expect(stop.indexOf('finish()')).toBeLessThan(stop.indexOf('OverlayController.hide()'));
    const system = block('override fun onStop()', '\n                }\n');
    expect(system).toContain('CaptureEnd.SYSTEM');
    expect(system).not.toContain('OverlayController');
  });

  it('스스로 띄우는 버블은 지금 공유가 이어질 때만 띄운다(D493)', () => {
    const read = (f: string) => readFileSync(join(javaRoot, 'kr/gongbang/uma', f), 'utf8');
    expect(read('overlay/OverlayController.kt')).toMatch(
      /fun showWhileCapturing\(ctx: Context\): Boolean = CaptureSession\.joinable && show\(ctx\)/,
    );
    expect(read('overlay/OverlayPlugin.kt')).toMatch(
      /getBoolean\("whileCapturing", false\) == true\) OverlayController\.showWhileCapturing\(context\)/,
    );
    expect(read('capture/ScreenCaptureService.kt')).toMatch(
      /post \{ OverlayController\.showWhileCapturing\(this\) \}/,
    );
  });

  it('공유를 끝낸 까닭은 먼저 온 것 하나만 적는다: 메인과 캡처 스레드가 함께 쓴다(D493)', () => {
    const src = readFileSync(
      join(javaRoot, 'kr/gongbang/uma/capture/ScreenCaptureService.kt'),
      'utf8',
    );
    expect(src).toContain('private val end = FirstEnd()');
    expect(src).not.toMatch(/\bend = CaptureEnd/);
    expect(src.match(/\bend\.record\(/g)).toHaveLength(4);
  });

  it('네트워크 상태 권한과 ML Kit의 통계 전송 구성 요소를 병합에서 뺀다(T23)', () => {
    const manifest = readFileSync(join(javaRoot, '../AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('xmlns:tools="http://schemas.android.com/tools"');
    for (const name of [
      'android.permission.ACCESS_NETWORK_STATE',
      'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery',
      'com.google.android.datatransport.runtime.scheduling.jobscheduling.JobInfoSchedulerService',
      'com.google.android.datatransport.runtime.scheduling.jobscheduling.AlarmManagerSchedulerBroadcastReceiver',
    ])
      expect(manifest, name).toMatch(
        new RegExp(`android:name="${name.replaceAll('.', '\\.')}"\\s+tools:node="remove"`),
      );
    const gradle = readFileSync(join(javaRoot, '../../../build.gradle'), 'utf8');
    expect(gradle).toMatch(
      /exclude group: "com\.google\.android\.datatransport", module: "transport-backend-cct"/,
    );
  });

  it('평문 통신을 막고 시스템 인증서만 믿는다(T23)', () => {
    const manifest = readFileSync(join(javaRoot, '../AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');
    expect(manifest).not.toContain('usesCleartextTraffic');
    const xml = readFileSync(join(javaRoot, '../res/xml/network_security_config.xml'), 'utf8');
    expect(xml).toContain('<base-config cleartextTrafficPermitted="false">');
    expect(xml).not.toMatch(/cleartextTrafficPermitted="true"|src="user"|debug-overrides/);
  });

  it('첫 화면을 열기 전에 WebView의 인터넷 연결을 막는다(D344)', () => {
    const src = readFileSync(join(javaRoot, 'kr/gongbang/uma/MainActivity.kt'), 'utf8');
    const block = src.indexOf('WebNetworkBlock.install()');
    expect(block).toBeGreaterThan(0);
    expect(block).toBeLessThan(src.indexOf('super.onCreate(savedInstanceState)'));
    const panel = readFileSync(join(javaRoot, 'kr/gongbang/uma/overlay/PanelWeb.kt'), 'utf8');
    expect(panel).toMatch(/WebNetworkBlock\.install\(\)\s+val w = WebView\(app\)/);
    const rule = readFileSync(join(javaRoot, 'kr/gongbang/uma/WebNetworkBlock.kt'), 'utf8');
    expect(rule).toContain('"127.0.0.1:9"');
    expect(rule).not.toMatch(/addDirect|addBypassRule/); // 하나라도 있으면 그 주소는 그대로 나간다
  });

  it('다른 앱이 부를 수 있는 것은 앱 화면과 시스템만 붙는 타일뿐이다(T19b)', () => {
    const manifest = readFileSync(join(javaRoot, '../AndroidManifest.xml'), 'utf8');
    const open = [...manifest.matchAll(/<(activity|service|receiver|provider)\b[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes('android:exported="true"'));
    const nameOf = (tag: string) => /android:name="([^"]+)"/.exec(tag)?.[1];
    expect(open.map(nameOf)).toEqual(['.MainActivity', '.quick.QuickTileService']);
    expect(open[1]).toContain('android:permission="android.permission.BIND_QUICK_SETTINGS_TILE"');
    // MainActivity는 다른 앱도 열 수 있으므로 '연결해 줘'를 Intent로 받지 않는다
    const main = readFileSync(join(javaRoot, 'kr/gongbang/uma/MainActivity.kt'), 'utf8');
    expect(main).not.toMatch(/getIntent\(|\bintent\b|onNewIntent/);
    const shortcuts = readFileSync(join(javaRoot, '../res/xml/shortcuts.xml'), 'utf8');
    expect(shortcuts).toContain('android:targetClass="kr.gongbang.uma.quick.QuickStartActivity"');
  });

  it('Service 클래스는 모두 매니페스트에 exported=false로 선언돼 있다', () => {
    const manifest = readFileSync(join(javaRoot, '../AndroidManifest.xml'), 'utf8');
    const services = ['capture.ScreenCaptureService', 'overlay.OverlayKeepAliveService'];
    for (const s of services) {
      const at = manifest.indexOf(`android:name=".${s}"`);
      expect(at, s).toBeGreaterThan(0);
      expect(manifest.slice(at, manifest.indexOf('>', at)), s).toContain(
        'android:exported="false"',
      );
    }
  });
});

describe('WebView 렌더러 종료', () => {
  // 하나라도 처리하지 않으면(false) 시스템이 앱 전체를 끝낸다. 앱 화면과 패널은 렌더러를 함께 쓸 수 있어 둘 다 처리해야 한다(D28)
  it.each(['kr/gongbang/uma/overlay/PanelWeb.kt', 'kr/gongbang/uma/MainActivity.kt'])(
    '%s: onRenderProcessGone을 처리한다',
    (file) => {
      const src = readFileSync(join(javaRoot, file), 'utf8');
      const at = src.indexOf('override fun onRenderProcessGone');
      expect(at).toBeGreaterThan(0);
      expect(src.slice(at, src.indexOf('\n            }\n', at))).toContain('return true');
    },
  );
});
