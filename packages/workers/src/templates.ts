/**
 * ORB 템플릿(T01 .bin) 로딩·캐시.
 *  1) 메모리: 같은 Worker 안에서는 한 번 읽은 템플릿을 계속 쓴다(Worker는 풀에서 재사용).
 *  2) 영구 캐시: Cache Storage에 sha256 이름으로 .bin을 넣어 두고, 메타의 binSha256이 같으면 다시 받지 않는다.
 *     앱을 다시 켜도 재다운로드가 없다. 템플릿이 바뀌면(sha 변경) 새로 받고 옛 항목은 지운다.
 */
import { orbTemplatePaths, parseOrbTemplates, joinUrl, type OrbTemplate } from '@uma/assets';
import { OrbTemplateIndex, type OrbTemplateKind } from '@uma/schema/data';

/** 캐시 key가 `<종류>-`로 시작한다: 한 종류의 이름이 다른 종류 이름 뒤에 `-`를 붙인 것이면 서로 지운다 */
export type TemplateKind = OrbTemplateKind;

/** Cache Storage 중 쓰는 부분(테스트에서 가짜로 바꾼다) */
export interface BinCache {
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, data: ArrayBuffer): Promise<void>;
  /** prefix로 시작하고 keep이 아닌 항목 삭제 */
  prune(prefix: string, keep: string): Promise<void>;
}

export interface TemplateLoaderOptions {
  /** @uma/assets 폴더를 내보낸 절대 URL(예: 'http://…/assets') */
  assetBase: string;
  fetch?: typeof fetch;
  cache?: BinCache | null;
}

export interface LoadedTemplates {
  kind: TemplateKind;
  sha256: string;
  templates: OrbTemplate[];
  /** 이번 로딩에서 .bin을 네트워크로 받았는지 */
  downloaded: boolean;
}

const CACHE_NAME = 'uma-vision-v1';

/** 브라우저 Cache Storage 구현(없으면 null) */
export function cacheStorageBinCache(): BinCache | null {
  if (typeof caches === 'undefined') return null;
  const open = () => caches.open(CACHE_NAME);
  const url = (key: string) => `https://uma.local/vision/${key}`;
  return {
    async get(key) {
      try {
        const res = await (await open()).match(url(key));
        return res ? await res.arrayBuffer() : null;
      } catch {
        return null;
      }
    },
    async put(key, data) {
      try {
        await (await open()).put(url(key), new Response(data));
      } catch {
        // 저장 공간 부족 등: 캐시 없이 계속
      }
    },
    async prune(prefix, keep) {
      try {
        const c = await open();
        for (const req of await c.keys()) {
          const key = req.url.slice(url('').length);
          if (key.startsWith(prefix) && key !== keep) await c.delete(req);
        }
      } catch {
        // 무시
      }
    },
  };
}

async function sha256Hex(data: ArrayBuffer): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const d = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 템플릿 로더. 같은 로더로 같은 종류를 다시 부르면 메모리에서 돌려준다. */
export function createTemplateLoader(o: TemplateLoaderOptions) {
  const f = o.fetch ?? fetch;
  const cache = o.cache === undefined ? cacheStorageBinCache() : o.cache;
  const memory = new Map<TemplateKind, Promise<LoadedTemplates>>();

  const loadOnce = async (kind: TemplateKind): Promise<LoadedTemplates> => {
    const paths = orbTemplatePaths(kind);
    const metaRes = await f(joinUrl(o.assetBase, paths.meta));
    if (!metaRes.ok)
      throw Object.assign(new Error('템플릿 메타를 읽지 못했습니다'), {
        code: 'templates-unavailable',
      });
    const meta = OrbTemplateIndex.parse(await metaRes.json());
    const key = `${kind}-${meta.binSha256}`;
    let bin = cache ? await cache.get(key) : null;
    let downloaded = false;
    if (!bin || bin.byteLength !== meta.binBytes) {
      const res = await f(joinUrl(o.assetBase, paths.bin));
      if (!res.ok)
        throw Object.assign(new Error('템플릿을 읽지 못했습니다'), {
          code: 'templates-unavailable',
        });
      bin = await res.arrayBuffer();
      downloaded = true;
      const sha = await sha256Hex(bin);
      if (sha && sha !== meta.binSha256)
        throw Object.assign(new Error('템플릿 무결성 검사 실패'), { code: 'templates-corrupt' });
      if (cache) {
        await cache.put(key, bin);
        await cache.prune(`${kind}-`, key);
      }
    }
    return { kind, sha256: meta.binSha256, templates: parseOrbTemplates(meta, bin), downloaded };
  };

  return {
    load(kind: TemplateKind): Promise<LoadedTemplates> {
      const kept = memory.get(kind);
      // 메모리에 있던 것은 이번에 받은 것이 아니다(D315)
      if (kept) return kept.then((t) => ({ ...t, downloaded: false }));
      const p = loadOnce(kind);
      // 실패는 기억하지 않는다
      p.catch(() => memory.delete(kind));
      memory.set(kind, p);
      return p;
    },
  };
}
export type TemplateLoader = ReturnType<typeof createTemplateLoader>;
