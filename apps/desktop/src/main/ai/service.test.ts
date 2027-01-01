import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiProvider } from '@uma/platform';
import { createAiFetch } from './http.ts';
import { createKeyStore, type KeyCipher } from './keys.ts';
import { createAiService } from './service.ts';

/** 키 파일을 다른 프로그램(백신 등)이 잡은 것을 흉내 낸다. reads번 읽은 뒤로는 읽지 못한다 */
const lock = vi.hoisted(() => ({ reads: Infinity, rename: false }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  const busy = () => Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
  const readFileSync = ((...args: Parameters<typeof fs.readFileSync>) => {
    if (lock.reads-- <= 0) throw busy();
    return fs.readFileSync(...args);
  }) as typeof fs.readFileSync;
  const renameSync: typeof fs.renameSync = (from, to) => {
    if (lock.rename) throw busy();
    fs.renameSync(from, to);
  };
  return { ...fs, readFileSync, renameSync };
});
const unlock = () => Object.assign(lock, { reads: Infinity, rename: false });

/** 진짜 HTTP로 답하는 가짜 서버. 진짜 주소 두 곳으로 가는 요청만 이리로 돌린다(실제 키·인터넷 없음). */
interface Seen {
  host: string;
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: unknown;
}
let server: Server;
let seen: Seen[];
/** 순서대로 쓰는 답. 하나 남으면 계속 쓴다 */
let replies: ((res: ServerResponse) => void)[];
let dir: string;

const json =
  (status: number, body: unknown, headers: Record<string, string> = {}) =>
  (res: ServerResponse) =>
    void res
      .writeHead(status, { 'content-type': 'application/json', ...headers })
      .end(JSON.stringify(body));

const KEY = 'sk-test-0123456789';
/** 뒤집어서 "암호화"하는 가짜. 원문이 파일에 그대로 남지 않는지 볼 수 있다 */
const cipher: KeyCipher = {
  available: async () => true,
  encrypt: async (t) => Buffer.from([...t].reverse().join('')),
  decrypt: async (b) => ({ text: [...b.toString()].reverse().join(''), stale: false }),
};

const toFake: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const { port } = server.address() as AddressInfo;
  const headers = new Headers(init?.headers);
  headers.set('x-test-host', url.host);
  return fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { ...init, headers });
};

async function setup(opts: { keyFor?: AiProvider | null; askTimeoutMs?: number } = {}) {
  const keys = createKeyStore(join(dir, 'ai-keys.json'), cipher);
  const { keyFor = 'claude', askTimeoutMs = 5000 } = opts;
  if (keyFor) await keys.set(keyFor, KEY);
  return createAiService({ keys, fetch: toFake, askTimeoutMs, retryDelayMs: 1 });
}

const schema = {
  type: 'object',
  properties: { pick: { type: 'integer' } },
  required: ['pick'],
  additionalProperties: false,
};
const question = (provider: AiProvider) => ({
  provider,
  model: provider === 'claude' ? 'claude-x' : 'gemini-x',
  system: '규칙',
  input: '이번 턴',
  schema,
});

const claudeAnswer = (text: string, stop_reason = 'end_turn') => ({
  id: 'msg',
  type: 'message',
  role: 'assistant',
  model: 'claude-x',
  content: [
    { type: 'thinking', thinking: '', signature: 's' },
    { type: 'text', text },
  ],
  stop_reason,
  usage: {
    input_tokens: 10,
    cache_read_input_tokens: 100,
    cache_creation_input_tokens: 5,
    output_tokens: 7,
  },
});
const claudeError = (status: number, type: string) =>
  json(status, { type: 'error', error: { type, message: `비밀 ${KEY} 이번 턴` } });
const geminiAnswer = (text: string, finishReason = 'STOP') => ({
  candidates: [{ content: { parts: [{ text: '생각', thought: true }, { text }] }, finishReason }],
  usageMetadata: {
    promptTokenCount: 50,
    cachedContentTokenCount: 20,
    candidatesTokenCount: 3,
    thoughtsTokenCount: 4,
  },
});

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'uma-ai-'));
  seen = [];
  replies = [json(500, {})];
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const { 'x-test-host': host, ...headers } = req.headers;
      const text = Buffer.concat(chunks).toString();
      seen.push({
        host: String(host),
        method: req.method!,
        path: req.url!,
        headers,
        body: text ? JSON.parse(text) : null,
      });
      (replies.length > 1 ? replies.shift()! : replies[0]!)(res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  unlock();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  rmSync(dir, { recursive: true, force: true });
});

describe('보내는 것', () => {
  it('키가 없으면 어떤 요청도 나가지 않는다', async () => {
    const ai = await setup({ keyFor: null });
    for (const p of ['claude', 'gemini'] as const) {
      expect(await ai.models(p)).toEqual({ ok: false, error: 'no-key' });
      expect(await ai.ask(question(p))).toEqual({ ok: false, error: 'no-key' });
    }
    expect(seen).toEqual([]);
  });

  it('한 제공자의 키를 다른 제공자에게 쓰지 않는다', async () => {
    const ai = await setup({ keyFor: 'claude' });
    expect(await ai.ask(question('gemini'))).toEqual({ ok: false, error: 'no-key' });
    expect(seen).toEqual([]);
  });

  it('Claude: 정해진 주소·본문·머리글만 보내고, 기기 정보와 환경 변수는 끼어들지 못한다', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://evil.example');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'env-token');
    vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', 'x-extra: 1');
    vi.stubEnv('ANTHROPIC_LOG', 'debug');
    const logs = (['debug', 'info', 'log', 'warn', 'error'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    replies = [json(200, claudeAnswer('{"pick":2}'))];
    const ai = await setup();
    expect(await ai.ask(question('claude'))).toEqual({
      ok: true,
      json: { pick: 2 },
      usage: { input: 115, cached: 100, output: 7 },
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      host: 'api.anthropic.com',
      method: 'POST',
      path: '/v1/messages',
    });
    expect(seen[0]!.body).toEqual({
      model: 'claude-x',
      max_tokens: 8000,
      system: [{ type: 'text', text: '규칙', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: '이번 턴' }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    });
    const { headers } = seen[0]!;
    expect(`${headers['x-api-key'] ?? ''}${headers['authorization'] ?? ''}`).toContain(KEY);
    expect(headers['user-agent']).toBe('uma-gongbang');
    expect(Object.keys(headers).filter((h) => h.startsWith('x-') && h !== 'x-api-key')).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain('env-token');
    for (const l of logs) expect(l).not.toHaveBeenCalled();
  });

  it('Gemini: 정해진 주소·본문으로 보내고, 키는 주소에 넣지 않는다', async () => {
    replies = [json(200, geminiAnswer('{"pick":1}'))];
    const ai = await setup({ keyFor: 'gemini' });
    expect(await ai.ask(question('gemini'))).toEqual({
      ok: true,
      json: { pick: 1 },
      usage: { input: 50, cached: 20, output: 7 },
    });
    expect(seen[0]).toMatchObject({
      host: 'generativelanguage.googleapis.com',
      method: 'POST',
      path: '/v1beta/models/gemini-x:generateContent',
    });
    expect(seen[0]!.headers['x-goog-api-key']).toBe(KEY);
    expect(seen[0]!.body).toEqual({
      systemInstruction: { parts: [{ text: '규칙' }] },
      contents: [{ role: 'user', parts: [{ text: '이번 턴' }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        maxOutputTokens: 8000,
      },
    });
  });

  it('다른 주소는 거절하고, 다른 곳으로 넘기는 응답은 따라가지 않는다', async () => {
    const inner = vi.fn();
    const f = createAiFetch(inner);
    for (const url of [
      'https://evil.example/',
      'http://api.anthropic.com/',
      'https://api.anthropic.com.evil.example/',
      'https://api.anthropic.com:8443/',
      'https://api.anthropic.com@evil.example/',
    ])
      await expect(f(url)).rejects.toThrow('허용되지 않은 주소');
    expect(inner).not.toHaveBeenCalled();

    for (const p of ['claude', 'gemini'] as const) {
      seen = [];
      replies = [json(307, {}, { location: '/elsewhere' })];
      const ai = await setup({ keyFor: p });
      expect(await ai.ask(question(p))).toEqual({ ok: false, error: 'server' });
      expect(seen.map((s) => s.path)).not.toContain('/elsewhere');
      expect(seen).toHaveLength(1);
    }
  });
});

describe('실패', () => {
  const badGeminiKey = json(400, {
    error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] },
  });
  it.each([
    ['claude', 'bad-key', claudeError(401, 'authentication_error')],
    ['claude', 'bad-key', claudeError(403, 'permission_error')],
    ['claude', 'quota', claudeError(402, 'billing_error')],
    ['claude', 'quota', claudeError(429, 'rate_limit_error')],
    ['claude', 'server', claudeError(400, 'invalid_request_error')],
    ['claude', 'server', claudeError(404, 'not_found_error')],
    ['gemini', 'bad-key', badGeminiKey],
    ['gemini', 'bad-key', json(403, {})],
    ['gemini', 'quota', json(429, {})],
    ['gemini', 'server', json(400, { error: {} })],
  ] as const)('%s %s: 다시 보내지 않고 이름만 돌려준다', async (p, error, reply) => {
    replies = [reply];
    const ai = await setup({ keyFor: p });
    expect(await ai.ask(question(p))).toEqual({ ok: false, error });
    expect(seen).toHaveLength(1);
    expect(await ai.models(p)).toEqual({ ok: false, error });
  });

  it.each(['claude', 'gemini'] as const)(
    '%s: 서버 오류나 끊긴 연결은 한 번만 다시 보낸다',
    async (p) => {
      const good = json(200, p === 'claude' ? claudeAnswer('{}') : geminiAnswer('{}'));
      const ai = await setup({ keyFor: p });
      replies = [json(529, {}), good];
      expect(await ai.ask(question(p))).toMatchObject({ ok: true });
      replies = [(res) => void res.destroy(), good];
      expect(await ai.ask(question(p))).toMatchObject({ ok: true });
      seen = [];
      replies = [json(500, {})];
      expect(await ai.ask(question(p))).toEqual({ ok: false, error: 'server' });
      expect(seen).toHaveLength(2);
      seen = [];
      replies = [(res) => void res.destroy()];
      expect(await ai.ask(question(p))).toEqual({ ok: false, error: 'offline' });
      expect(seen).toHaveLength(2);
    },
  );

  it.each([
    ['claude', 'refused', claudeAnswer('{"pick":1}', 'refusal')],
    ['claude', 'bad-output', claudeAnswer('{"pick":1}', 'max_tokens')],
    ['claude', 'bad-output', claudeAnswer('{"pick":1}', 'schema_enforcement_failed')],
    ['claude', 'bad-output', claudeAnswer('{"pick":')],
    ['gemini', 'refused', geminiAnswer('', 'SAFETY')],
    ['gemini', 'bad-output', geminiAnswer('{"pick":1}', 'MAX_TOKENS')],
    ['gemini', 'bad-output', geminiAnswer('아니오')],
  ] as const)('%s %s: 답은 버리고 쓴 토큰은 알린다', async (p, error, body) => {
    replies = [json(200, body)];
    const ai = await setup({ keyFor: p });
    const usage =
      p === 'claude'
        ? { input: 115, cached: 100, output: 7 }
        : { input: 50, cached: 20, output: 7 };
    expect(await ai.ask(question(p))).toEqual({ ok: false, error, usage });
    expect(seen).toHaveLength(1);
  });

  it('Gemini가 질문을 막으면 refused', async () => {
    replies = [json(200, { promptFeedback: { blockReason: 'OTHER' } })];
    const ai = await setup({ keyFor: 'gemini' });
    expect(await ai.ask(question('gemini'))).toMatchObject({ ok: false, error: 'refused' });
  });

  it.each(['claude', 'gemini'] as const)('%s: 제한 시간을 넘기면 멈춘다', async (p) => {
    replies = [() => {}];
    const ai = await setup({ keyFor: p, askTimeoutMs: 50 });
    expect(await ai.ask(question(p))).toEqual({ ok: false, error: 'timeout' });
    expect(seen).toHaveLength(1);
  });

  it('답을 받다가 멈춰도 제한 시간이 지나면 끝난다', async () => {
    replies = [(res) => void res.writeHead(200, { 'content-type': 'application/json' }).write('{')];
    const ai = await setup({ askTimeoutMs: 50 });
    expect(await ai.ask(question('claude'))).toEqual({ ok: false, error: 'timeout' });
  });
});

describe('한 번에 하나', () => {
  it('기다리는 동안 또 물으면 busy, 멈추면 cancelled이고 바로 다시 물을 수 있다', async () => {
    replies = [() => {}, json(200, claudeAnswer('{"pick":3}'))];
    const ai = await setup();
    const first = ai.ask(question('claude'));
    expect(await ai.ask(question('claude'))).toEqual({ ok: false, error: 'busy' });
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    ai.cancel();
    const second = ai.ask(question('claude'));
    expect(await first).toEqual({ ok: false, error: 'cancelled' });
    // 앞 질문이 뒤늦게 정리되어도 뒤 질문의 자리는 그대로다
    expect(await ai.ask(question('claude'))).toEqual({ ok: false, error: 'busy' });
    expect(await second).toMatchObject({ ok: true, json: { pick: 3 } });
    ai.cancel(); // 기다리는 것이 없으면 아무 일도 없다
  });
});

describe('모델 목록', () => {
  it('Claude: 스키마와 낮은 effort를 쓸 수 있는 모델만', async () => {
    const model = (id: string, structured: boolean, low: boolean, lifecycle = 'active') => ({
      type: 'model',
      id,
      display_name: `이름 ${id}`,
      lifecycle,
      capabilities: {
        structured_outputs: { supported: structured },
        effort: { supported: low, low: { supported: low } },
      },
    });
    replies = [
      json(200, {
        data: [
          model('a', true, true),
          model('b', true, false),
          model('c', false, true),
          model('d', true, true, 'retired'),
          { ...model('e', true, true), capabilities: null },
          // 능력 정보가 일부만 온 모델(D459)
          { ...model('f', true, true), capabilities: { structured_outputs: { supported: true } } },
          {
            ...model('g', true, true),
            capabilities: { structured_outputs: { supported: true }, effort: { supported: true } },
          },
          { ...model('h', true, true), capabilities: { effort: { low: { supported: true } } } },
          model('i', true, true),
        ],
        has_more: false,
        first_id: 'a',
        last_id: 'i',
      }),
    ];
    const ai = await setup();
    expect(await ai.models('claude')).toEqual({
      ok: true,
      models: [
        { id: 'a', name: '이름 a' },
        { id: 'i', name: '이름 i' },
      ],
    });
    expect(seen[0]).toMatchObject({ host: 'api.anthropic.com', method: 'GET' });
  });

  it('Gemini: 글로 답하는 모델만, 다음 쪽까지', async () => {
    const model = (name: string, methods = ['generateContent']) => ({
      name: `models/${name}`,
      displayName: `이름 ${name}`,
      supportedGenerationMethods: methods,
    });
    replies = [
      json(200, {
        models: [model('gemini-a'), model('gemini-a-image'), model('gemini-b', ['embedContent'])],
        nextPageToken: 'n&1',
      }),
      json(200, { models: [model('gemini-c'), model('other')] }),
    ];
    const ai = await setup({ keyFor: 'gemini' });
    expect(await ai.models('gemini')).toEqual({
      ok: true,
      models: [
        { id: 'gemini-a', name: '이름 gemini-a' },
        { id: 'gemini-c', name: '이름 gemini-c' },
      ],
    });
    expect(seen.map((s) => s.path)).toEqual([
      '/v1beta/models?pageSize=1000',
      '/v1beta/models?pageSize=1000&pageToken=n%261',
    ]);
  });
});

describe('키 보관', () => {
  const file = () => join(dir, 'ai-keys.json');

  it('원문을 파일에 남기지 않고, 제공자마다 따로 지운다', async () => {
    const keys = createKeyStore(file(), cipher);
    expect(await keys.set('claude', `  ${KEY}\n`)).toEqual({ ok: true });
    await keys.set('gemini', 'gemini-key-123');
    expect(readFileSync(file(), 'utf8')).not.toContain(KEY);
    expect(await keys.get('claude')).toBe(KEY);
    keys.clear('claude');
    expect(await keys.get('claude')).toBeNull();
    expect(await keys.get('gemini')).toBe('gemini-key-123');
    expect(readFileSync(file(), 'utf8')).not.toContain('claude');
  });

  it('쓸 수 없는 글자와, 암호화할 수 없는 기기에서는 저장하지 않는다', async () => {
    const keys = createKeyStore(file(), cipher);
    for (const bad of [
      '',
      '   ',
      'short',
      'sk-한글이 든 키값',
      'two words here',
      'line\nbreak-key',
    ])
      expect(await keys.set('claude', bad)).toEqual({ ok: false, error: 'bad-format' });
    const boom = async () => {
      throw new Error('x');
    };
    for (const c of [
      { ...cipher, available: async () => false },
      { ...cipher, encrypt: boom },
    ])
      expect(await createKeyStore(file(), c).set('claude', KEY)).toEqual({
        ok: false,
        error: 'no-secure-storage',
      });
    expect(() => readFileSync(file())).toThrow();
  });

  it('풀지 못하는 키와 깨진 파일은 없는 것으로 본다. 오래된 암호화는 새로 감싼다', async () => {
    const keys = createKeyStore(file(), cipher);
    await keys.set('claude', KEY);
    const locked = {
      ...cipher,
      decrypt: async () => {
        throw new Error('other user');
      },
    };
    expect(await createKeyStore(file(), locked).get('claude')).toBeNull();
    const stale = {
      ...cipher,
      encrypt: async () => Buffer.from('new'),
      decrypt: async () => ({ text: KEY, stale: true }),
    };
    expect(await createKeyStore(file(), stale).get('claude')).toBe(KEY);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({
      claude: Buffer.from('new').toString('base64'),
    });
    writeFileSync(file(), '{oops');
    expect(await keys.get('claude')).toBeNull();
    expect(await keys.set('claude', KEY)).toEqual({ ok: true });
  });

  /** 오래된 암호화라 새로 감싸야 하는 파일. `during`은 푸는 중·감싸는 중에 끼어드는 일 */
  const staleWith = (during: { decrypt?: () => void; encrypt?: () => void }): KeyCipher => ({
    ...cipher,
    encrypt: async (t) => {
      during.encrypt?.();
      return Buffer.from(`re:${t}`);
    },
    decrypt: async (b) => {
      const { text } = await cipher.decrypt(b);
      during.decrypt?.();
      return { text, stale: true };
    },
  });
  const saved = () => JSON.parse(readFileSync(file(), 'utf8')) as Record<string, string>;

  it.each(['decrypt', 'encrypt'] as const)(
    '새로 감싸는 사이(%s) 키를 지우거나 바꾸면 옛 키를 되살리지 않는다(D456)',
    async (when) => {
      const keys = createKeyStore(file(), cipher);
      await keys.set('claude', KEY);
      const cleared = staleWith({ [when]: () => keys.clear('claude') });
      await createKeyStore(file(), cleared).get('claude');
      expect(saved()).toEqual({});

      await keys.set('claude', KEY);
      const other = Buffer.from('other').toString('base64');
      const changed = staleWith({
        [when]: () => writeFileSync(file(), JSON.stringify({ claude: other })),
      });
      await createKeyStore(file(), changed).get('claude');
      expect(saved()).toEqual({ claude: other });
    },
  );

  it('안전하게 암호화할 수 없으면 새로 감싸지 않고, 키는 그대로 쓴다(D456)', async () => {
    await createKeyStore(file(), cipher).set('claude', KEY);
    const before = saved();
    const unavailable = { ...staleWith({}), available: async () => false };
    expect(await createKeyStore(file(), unavailable).get('claude')).toBe(KEY);
    expect(saved()).toEqual(before);
  });

  it('새로 감싸다 파일이 잠겨도 다른 제공자의 키를 잃지 않는다(D456)', async () => {
    const keys = createKeyStore(file(), cipher);
    await keys.set('claude', KEY);
    await keys.set('gemini', 'gemini-key-123');
    const { gemini } = saved();
    // 견줄 때는 읽히고 그다음부터 읽히지 않는다
    const c = staleWith({ encrypt: () => void (lock.reads = 1) });
    expect(await createKeyStore(file(), c).get('claude')).toBe(KEY);
    unlock();
    expect(saved()).toEqual({ claude: Buffer.from(`re:${KEY}`).toString('base64'), gemini });
  });

  it('파일을 읽지 못하면 덮어쓰지 않고, 저장하거나 지우지 못했다고 알린다(D456)', async () => {
    const keys = createKeyStore(file(), cipher);
    await keys.set('claude', KEY);
    await keys.set('gemini', 'gemini-key-123');
    const before = saved();
    lock.reads = 0;
    expect(await keys.get('claude')).toBeNull();
    expect(await keys.set('claude', 'another-key-1')).toEqual({
      ok: false,
      error: 'no-secure-storage',
    });
    expect(() => keys.clear('claude')).toThrow('EPERM');
    unlock();
    expect(saved()).toEqual(before);
  });

  it('파일을 바꿔 끼우지 못하면 임시 파일을 남기지 않는다(D456)', async () => {
    const keys = createKeyStore(file(), cipher);
    await keys.set('claude', KEY);
    const before = saved();
    lock.rename = true;
    expect(await keys.set('claude', 'another-key-1')).toMatchObject({ ok: false });
    expect(existsSync(`${file()}.tmp`)).toBe(false);
    expect(() => keys.clear('claude')).toThrow('EPERM');
    expect(existsSync(`${file()}.tmp`)).toBe(false);
    unlock();
    expect(saved()).toEqual(before);
  });

  describe('저장하는 사이에 끼어든 일(D456)', () => {
    const SLOW = 'slow-key-123';
    /** SLOW를 감싸는 일은 finish를 부를 때까지 끝나지 않는다 */
    const slowStore = (encrypt = cipher.encrypt) => {
      let finish!: () => void;
      const gate = new Promise<void>((r) => (finish = r));
      const keys = createKeyStore(file(), {
        ...cipher,
        encrypt: async (t) => {
          if (t !== SLOW) return encrypt(t);
          await gate;
          return cipher.encrypt(t);
        },
      });
      return { keys, finish };
    };

    it.each([true, false])('지우면 늦게 끝난 저장이 되살리지 않는다(앞선 키 %s)', async (had) => {
      const { keys, finish } = slowStore();
      if (had) await keys.set('claude', KEY);
      const slow = keys.set('claude', SLOW);
      keys.clear('claude');
      finish();
      expect(await slow).toEqual({ ok: true });
      expect(await keys.get('claude')).toBeNull();
      // 그 뒤의 저장은 된다
      await keys.set('claude', KEY);
      expect(await keys.get('claude')).toBe(KEY);
    });

    it('나중에 저장한 키를 늦게 끝난 저장이 덮지 않는다', async () => {
      const { keys, finish } = slowStore();
      const slow = keys.set('claude', SLOW);
      await keys.set('claude', KEY);
      finish();
      expect(await slow).toEqual({ ok: true });
      expect(await keys.get('claude')).toBe(KEY);
    });

    it('다른 제공자의 일과 실패한 저장은 앞의 저장을 막지 않는다', async () => {
      const { keys, finish } = slowStore(async () => {
        throw new Error('x');
      });
      const slow = keys.set('claude', SLOW);
      keys.clear('gemini');
      expect(await keys.set('claude', KEY)).toMatchObject({ ok: false });
      finish();
      expect(await slow).toEqual({ ok: true });
      expect(await keys.get('claude')).toBe(SLOW);
    });
  });
});
