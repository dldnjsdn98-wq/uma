import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function readJson<T = any>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

/** 결정적 JSON 직렬화: 객체 키 순서는 삽입 순서를 따르고(빌드 코드가 고정), 줄바꿈으로 끝낸다. */
export function stringify(value: unknown, pretty = false): string {
  return JSON.stringify(value, null, pretty ? 2 : undefined) + '\n';
}

export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function writeFile(file: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

/** 숫자·문자 id를 문자열로 통일 */
export const sid = (v: unknown): string => {
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  if (typeof v === 'string' && /^\d+$/.test(v)) return v;
  throw new Error(`id 형식 오류: ${JSON.stringify(v)}`);
};

export const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const byId = <T extends { id: string }>(a: T, b: T): number =>
  a.id.length - b.id.length || cmpStr(a.id, b.id);

export const numericSort = (a: string, b: string): number => Number(a) - Number(b) || cmpStr(a, b);

/** Map<키, 배열>에 값 추가 */
export function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export const uniqSorted = (ids: Iterable<string>): string[] => [...new Set(ids)].sort(numericSort);

/** 원본의 "$D2026-10-13T03:00:00.000Z" 같은 직렬화 날짜 표기를 ISO로 */
export function stripDatePrefix(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  return v.startsWith('$D') ? v.slice(2) : v;
}

/** "$undefined" 같은 원본 직렬화 잔재 → null */
export function cleanText(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (v === '$undefined' || v === '') return null;
  return v.replace(/\\n/g, '\n');
}
