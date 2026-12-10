/**
 * 최소 xlsx 읽기(시트 → 셀 값·수식). Google 시트 "다운로드 → Microsoft Excel"로 받은 파일용.
 * 수식 결과는 파일에 저장된 캐시 값을 쓴다(다시 계산하지 않음).
 */
import fs from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

export interface Cell {
  /** 숫자 또는 문자열(날짜는 엑셀 일련번호 숫자) */
  v: number | string | boolean | null;
  /** 수식(앞의 '=' 없음) */
  f?: string;
}
export type Sheet = Map<string, Cell>;

const decode = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

function textOf(xml: string): string {
  // <si> 안의 모든 <t>를 이어 붙인다(서식 run 포함)
  let out = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += m[1];
  return decode(out);
}

export function readXlsx(file: string): Map<string, Sheet> {
  const zip = unzipSync(new Uint8Array(fs.readFileSync(file)));
  const read = (p: string): string => {
    const b = zip[p];
    if (!b) throw new Error(`xlsx에 ${p} 없음`);
    return strFromU8(b);
  };
  const shared = zip['xl/sharedStrings.xml']
    ? [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!))
    : [];
  const rels = new Map(
    [...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship ([^>]*)\/>/g)].map((m) => [
      /Id="([^"]+)"/.exec(m[1]!)![1]!,
      /Target="([^"]+)"/.exec(m[1]!)![1]!.replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  );
  const sheets = new Map<string, Sheet>();
  for (const m of read('xl/workbook.xml').matchAll(/<sheet ([^>]*)\/>/g)) {
    const name = decode(/name="([^"]+)"/.exec(m[1]!)![1]!);
    const rid = /r:id="([^"]+)"/.exec(m[1]!)![1]!;
    const xml = read(rels.get(rid)!);
    const sheet: Sheet = new Map();
    for (const c of xml.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]!;
      const ref = /r="([A-Z]+\d+)"/.exec(attrs)![1]!;
      const type = /t="([^"]+)"/.exec(attrs)?.[1];
      const body = c[2] ?? '';
      const f = /<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/.exec(body)?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const inline = /<is>([\s\S]*?)<\/is>/.exec(body)?.[1];
      let v: Cell['v'] = null;
      if (type === 's' && raw !== undefined) v = shared[Number(raw)] ?? null;
      else if (type === 'inlineStr' && inline !== undefined) v = textOf(inline);
      else if (type === 'str' && raw !== undefined) v = decode(raw);
      else if (type === 'b' && raw !== undefined) v = raw === '1';
      else if (raw !== undefined) v = Number(raw);
      if (v === null && f === undefined) continue;
      sheet.set(ref, f !== undefined ? { v, f: decode(f) } : { v });
    }
    sheets.set(name, sheet);
  }
  return sheets;
}

/** 엑셀 일련번호(1900 체계) → 'YYYY-MM-DD' */
export function serialToDate(serial: number): string {
  return new Date(Math.round((serial - 25569) * 86_400_000)).toISOString().slice(0, 10);
}

/** 시트의 마지막 행 번호 */
export function lastRow(sheet: Sheet): number {
  let max = 0;
  for (const ref of sheet.keys()) max = Math.max(max, Number(/\d+$/.exec(ref)![0]));
  return max;
}
