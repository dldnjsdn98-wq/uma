import { safeStorage } from 'electron';
import { AI_PROVIDERS, IPC } from '@uma/platform/bridge';
import type { AiAskRequest, AiProvider } from '@uma/platform';
import type { HandleIpc } from '../ipc-guard.ts';
import { createKeyStore, type KeyCipher } from './keys.ts';
import { createAiService } from './service.ts';

/** AI에게 물어보기의 IPC. 화면에는 키를 돌려주는 채널이 없다. */

/**
 * 운영체제 암호화. 리눅스에서 열쇠고리가 없거나 꺼져 있으면 Electron은 누구나 아는 고정된 암호로 감싸므로 쓰지 않는다.
 * 종류(backend)는 데스크톱 환경 이름으로 짐작한 것이고 비동기 쪽은 늘 쓸 수 있다고 답한다.
 * 열쇠고리가 실제로 있는지는 isEncryptionAvailable만 알려 준다(Electron 45에서 확인).
 */
const osCipher: KeyCipher = {
  async available() {
    if (process.platform === 'linux') {
      const backend = safeStorage.getSelectedStorageBackend();
      if (backend === 'basic_text' || backend === 'unknown') return false;
      if (!safeStorage.isEncryptionAvailable()) return false;
    }
    return safeStorage.isAsyncEncryptionAvailable();
  },
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  async decrypt(data) {
    const r = await safeStorage.decryptStringAsync(data);
    return { text: r.result, stale: r.shouldReEncrypt };
  },
};

const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** 한 턴의 상황에는 넉넉하고, 실수로 큰 자료를 보내는 것은 막는다 */
const MAX_CHARS = 100_000;

const provider = (v: unknown): AiProvider => {
  if (!(AI_PROVIDERS as readonly unknown[]).includes(v)) throw new Error('bad ai provider');
  return v as AiProvider;
};

function question(v: unknown): AiAskRequest {
  const q = (v ?? {}) as Partial<Record<keyof AiAskRequest, unknown>>;
  const { model, system, input, schema } = q;
  const ok =
    typeof model === 'string' &&
    MODEL.test(model) &&
    typeof system === 'string' &&
    typeof input === 'string' &&
    !!schema &&
    typeof schema === 'object' &&
    !Array.isArray(schema) &&
    system.length + input.length + JSON.stringify(schema).length <= MAX_CHARS;
  if (!ok) throw new Error('bad ai request');
  return {
    provider: provider(q.provider),
    model,
    system,
    input,
    schema: schema as Record<string, unknown>,
  };
}

export function registerAiIpc(handle: HandleIpc, keysFile: string): void {
  const keys = createKeyStore(keysFile, osCipher);
  const ai = createAiService({ keys, fetch: (url, init) => globalThis.fetch(url, init) });
  handle(IPC.aiHasKey, async (_e, p: unknown) => (await keys.get(provider(p))) !== null);
  handle(IPC.aiSetKey, (_e, p: unknown, key: unknown) => keys.set(provider(p), String(key ?? '')));
  handle(IPC.aiClearKey, (_e, p: unknown) => keys.clear(provider(p)));
  handle(IPC.aiModels, (_e, p: unknown) => ai.models(provider(p)));
  handle(IPC.aiAsk, (_e, req: unknown) => ai.ask(question(req)));
  handle(IPC.aiCancel, () => ai.cancel());
}
