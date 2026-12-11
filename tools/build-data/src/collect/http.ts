/** 수집용 HTTP(간격·재시도). 이 저장소의 기본 개발 환경은 출처 호스트가 막혀 있을 수 있다. */
const UA = 'Mozilla/5.0 (compatible; uma-build-data)';
let last = 0;

export async function politeJson(url: string, minIntervalMs = 1000): Promise<unknown> {
  const wait = last + minIntervalMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 3) throw new Error(`${url}: ${(e as Error).message}`, { cause: e });
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

/** GameTora 데이터 파일 URL: 매니페스트의 해시를 붙인다(예: skills.0cf99aff.json). */
export async function gametoraDataUrl(name: string): Promise<string> {
  const manifest = (await politeJson(
    'https://gametora.com/data/manifests/umamusume.json',
  )) as Record<string, string>;
  const hash = manifest[name];
  if (!hash) throw new Error(`GameTora 매니페스트에 ${name} 없음`);
  return `https://gametora.com/data/umamusume/${name}.${hash}.json`;
}

/** HTML 등 텍스트(간격·재시도). 404는 재시도하지 않고 그대로 돌려준다. */
export async function politeText(
  url: string,
  minIntervalMs = 1000,
): Promise<{ status: number; text: string }> {
  for (let attempt = 1; ; attempt++) {
    const wait = last + minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' } });
      if (res.status === 404) return { status: 404, text: '' };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, text: await res.text() };
    } catch (e) {
      if (attempt >= 4) throw new Error(`${url}: ${(e as Error).message}`, { cause: e });
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
}
