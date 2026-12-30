import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AiKeyResult, AiProvider } from '@uma/platform';

/**
 * AI 키 보관. 운영체제의 암호화(safeStorage)로 감싸 기본 폴더의 파일 하나에 둔다.
 * 데이터 폴더에 두지 않는 이유: 폴더를 옮기면 옛 폴더에 사본이 남아 [지우기]로 지워지지 않는다.
 * 암호화를 쓸 수 없으면 저장하지 않는다. 읽은 키는 요청할 때만 쓰고 들고 있지 않는다.
 */
export const AI_KEYS_FILE = 'ai-keys.json';

export interface KeyCipher {
  available(): Promise<boolean>;
  encrypt(text: string): Promise<Buffer>;
  /** 풀지 못하면 던진다. stale이면 새로 감싸 저장해야 한다 */
  decrypt(data: Buffer): Promise<{ text: string; stale: boolean }>;
}

/** 머리글에 넣을 수 있는 글자만(공백·줄바꿈·한글 없음) */
const KEY = /^[\x21-\x7e]{8,512}$/;

export type AiKeyStore = ReturnType<typeof createKeyStore>;

export function createKeyStore(file: string, cipher: KeyCipher) {
  type Saved = Partial<Record<AiProvider, string>>;

  function read(): Saved {
    if (!existsSync(file)) return {};
    try {
      const v = JSON.parse(readFileSync(file, 'utf8')) as unknown;
      return v && typeof v === 'object' ? (v as Saved) : {};
    } catch {
      return {};
    }
  }

  function save(p: AiProvider, value: string | undefined): void {
    const next = read();
    if (value === undefined) delete next[p];
    else next[p] = value;
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, file);
  }

  const seal = async (key: string) => (await cipher.encrypt(key)).toString('base64');

  /** 오래된 암호화를 새로 감싼다. 그사이 키를 지우거나 바꿨으면(파일이 `from`과 다르면) 두고, 실패하면 옛것을 둔다 */
  async function reseal(p: AiProvider, from: string, key: string): Promise<void> {
    try {
      if (!(await cipher.available())) return;
      const next = await seal(key);
      if (read()[p] === from) save(p, next);
    } catch {
      // 다음에 읽을 때 다시 해 본다
    }
  }

  return {
    async set(p: AiProvider, key: string): Promise<AiKeyResult> {
      const text = key.trim();
      if (!KEY.test(text)) return { ok: false, error: 'bad-format' };
      try {
        if (await cipher.available()) {
          save(p, await seal(text));
          return { ok: true };
        }
      } catch {
        // 아래에서 저장하지 못했다고 알린다
      }
      return { ok: false, error: 'no-secure-storage' };
    },
    clear(p: AiProvider): void {
      if (read()[p] !== undefined) save(p, undefined);
    },
    /** 키가 없거나 풀지 못하면(다른 계정·컴퓨터에서 옮겨 온 파일) null */
    async get(p: AiProvider): Promise<string | null> {
      const saved = read()[p];
      if (typeof saved !== 'string') return null;
      try {
        const { text, stale } = await cipher.decrypt(Buffer.from(saved, 'base64'));
        if (stale) await reseal(p, saved, text);
        return text;
      } catch {
        return null;
      }
    },
  };
}
