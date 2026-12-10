import { isAbsolute, join, normalize, relative } from 'node:path';

/**
 * 배포본 자원 주소. 렌더러(index.html·JS·data/·assets/)를 `app://bundle/`에서 서빙한다.
 * file://은 fetch·CORS·origin이 불안정해서(JSON fetch 실패, origin "null") 쓰지 않는다.
 * DATA_BASE·ASSET_BASE는 상대 경로라 이 주소 아래에서 그대로 동작한다.
 */
export const APP_SCHEME = 'app';
export const APP_HOST = 'bundle';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
export const APP_ENTRY = `${APP_ORIGIN}/index.html`;

/**
 * `app://bundle/...` 주소 → root 아래 파일 경로. 다른 호스트·root 밖으로 나가는 경로는 null.
 * 파일이 실제로 있는지는 부르는 쪽이 확인한다.
 */
export function resolveBundlePath(root: string, url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== `${APP_SCHEME}:` || u.host !== APP_HOST) return null;
  let path: string;
  try {
    path = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  if (path.includes('\0')) return null;
  const rel = path.replace(/^\/+/, '') || 'index.html';
  const file = normalize(join(root, rel));
  const back = relative(root, file);
  if (!back || back.startsWith('..') || isAbsolute(back)) return null;
  return file;
}

/**
 * 같은 출처인지(scheme + host + port). Node의 URL은 app: 같은 비표준 scheme의 origin을 "null"로 주므로
 * origin 문자열을 비교하면 안 된다.
 */
export function isSameOrigin(url: string, origin: string): boolean {
  try {
    const a = new URL(url);
    const b = new URL(origin);
    return a.protocol === b.protocol && a.host === b.host && a.host !== '';
  } catch {
    return false;
  }
}

/** 앱 안 새 창으로 보여 줄 문서(라이선스 같은 텍스트 파일)인지. origin은 앱 주소(개발 시 개발 서버). */
export function isInternalTextDocument(url: string, origin: string): boolean {
  if (!isSameOrigin(url, origin)) return false;
  return new URL(url).pathname.toLowerCase().endsWith('.txt');
}
