import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { net, protocol } from 'electron';
import { APP_SCHEME, resolveBundlePath } from './bundle-path.ts';

/** 앱 자원 프로토콜(app://). 주소 규칙은 bundle-path.ts. */

/** scheme 권한 등록. 앱이 준비되기 전에 한 번 불러야 한다. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
        codeCache: true,
      },
    },
  ]);
}

/** `app://bundle/...` 요청을 rendererRoot 아래 파일로 답한다(앱이 준비된 뒤). */
export function handleAppProtocol(rendererRoot: string): void {
  protocol.handle(APP_SCHEME, async (req) => {
    const file = resolveBundlePath(rendererRoot, req.url);
    try {
      if (!file || !statSync(file).isFile()) return new Response('Not Found', { status: 404 });
      return await net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}
