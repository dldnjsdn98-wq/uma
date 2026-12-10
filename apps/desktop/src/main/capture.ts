/**
 * 게임 창 캡처(T04, main 전용). 읽기 전용이다: 창 그림만 받고 입력 자동화·메모리 접근은 하지 않는다.
 *
 * 흐름: 렌더러가 창 목록(listSources)에서 하나를 고르면 select(id)로 그 창을 "다음 한 번" 허락해 두고,
 * 렌더러가 getDisplayMedia를 부르면 setDisplayMediaRequestHandler가 그 창을 넘긴다. 허락은 한 번 쓰면 사라진다.
 * 고른 창은 이름으로 기억한다(창 id는 실행마다 바뀐다).
 */
import type { CaptureSourceInfo } from '@uma/schema/capture';

/** desktopCapturer.getSources 결과의 필요한 부분 */
export interface DesktopSourceLike {
  id: string;
  name: string;
  thumbnail?: { isEmpty(): boolean; toDataURL(): string };
}

export interface CaptureServiceDeps {
  getSources(): Promise<DesktopSourceLike[]>;
  remembered(): string | undefined;
  remember(name: string | undefined): void;
  /** 허락 유효 시간(ms, 기본 15초) */
  grantTtlMs?: number;
  now?: () => number;
}

export function createCaptureService(d: CaptureServiceDeps) {
  const ttl = d.grantTtlMs ?? 15_000;
  const now = d.now ?? Date.now;
  let grant: { id: string; until: number } | null = null;
  const kindOf = (id: string): CaptureSourceInfo['kind'] =>
    id.startsWith('screen:') ? 'screen' : 'window';
  return {
    async list(): Promise<CaptureSourceInfo[]> {
      const remembered = d.remembered();
      const sources = await d.getSources();
      return sources.map((s) => ({
        id: s.id,
        name: s.name,
        kind: kindOf(s.id),
        ...(s.thumbnail && !s.thumbnail.isEmpty() ? { thumbnail: s.thumbnail.toDataURL() } : {}),
        ...(remembered && s.name === remembered ? { remembered: true } : {}),
      }));
    },
    /** 목록에 있는 창만 허락한다 */
    async select(id: unknown): Promise<boolean> {
      if (typeof id !== 'string') return false;
      const s = (await d.getSources()).find((x) => x.id === id);
      if (!s) return false;
      grant = { id: s.id, until: now() + ttl };
      if (kindOf(s.id) === 'window') d.remember(s.name);
      return true;
    },
    /** getDisplayMedia 요청에 넘길 창(허락이 없거나 지났으면 null). 한 번 쓰면 사라진다 */
    async take(): Promise<DesktopSourceLike | null> {
      const g = grant;
      grant = null;
      if (!g || g.until < now()) return null;
      return (await d.getSources()).find((x) => x.id === g.id) ?? null;
    },
    remembered: () => d.remembered() ?? null,
    forget: () => d.remember(undefined),
  };
}
