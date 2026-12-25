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

  it('라이브러리가 끌고 오는 네트워크 권한(INTERNET·ACCESS_NETWORK_STATE)을 병합에서 뺀다', () => {
    const manifest = readFileSync(join(javaRoot, '../AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('xmlns:tools="http://schemas.android.com/tools"');
    for (const p of ['INTERNET', 'ACCESS_NETWORK_STATE'])
      expect(manifest, p).toMatch(
        new RegExp(`android:name="android\\.permission\\.${p}"\\s+tools:node="remove"`),
      );
    // 네트워크 권한을 직접 선언하지 않는다
    expect(manifest).not.toMatch(/android\.permission\.INTERNET"\s*\/>/);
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
