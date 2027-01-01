/**
 * 게임과 앱을 오가는 횟수 줄이기(T19b): 빠른 설정 타일·바로 가기에서 바로 연결하고, 연결하면 게임으로 간다.
 * 게임을 누르거나 조작하지 않는다. 게임 앱을 열기만 하고, 없으면 앱을 뒤로 보낸다.
 */
import type { AndroidBridge, Platform } from '@uma/platform';
import { intents } from '@uma/runtime';
import { needsSetup } from './setup/needs-setup.ts';

/** 타일·바로 가기가 부탁한 연결을 육성 도우미에 맡긴다. 앱이 다 뜬 뒤에 한 번 부른다 */
export async function wireQuickStart({ device }: AndroidBridge): Promise<void> {
  const connect = async () => {
    if (await device.takeQuickStart?.()) await intents.send('training.connect', {});
  };
  const run = () => connect().catch(() => undefined);
  device.onQuickStart?.(() => void run());
  await run();
}

/**
 * 화면 공유로 연결하면 버블을 띄우고 게임을 연다(설정 [연결하면 게임으로 가기]).
 * 인식기가 첫 프레임을 받기 시작할 때가 연결된 때다: 준비하다 실패하면 앱에 머문다. 녹화 영상은 이 길로 오지 않는다.
 * 권한 안내가 남았거나 버블을 띄우지 못해도 앱에 머문다(게임 위에 아무것도 없으면 연결됐는지 알 수 없다).
 */
export function leaveOnConnect(
  bridge: AndroidBridge,
  platform: Platform,
  enabled: () => boolean,
): Platform {
  const { capture } = platform;
  if (!capture) return platform;
  const leave = async () => {
    if (!enabled() || needsSetup(await bridge.device.permissions())) return;
    if (await bridge.overlay.show({ whileCapturing: true })) await bridge.device.leaveApp?.();
  };
  return {
    ...platform,
    capture: {
      ...capture,
      async start(id, opts) {
        const src = await capture.start(id, opts);
        if (!src) return null;
        const frames = src.frames.bind(src);
        let first = true;
        src.frames = () => {
          if (first) void leave().catch(() => undefined);
          first = false;
          return frames();
        };
        return src;
      },
    },
  };
}
