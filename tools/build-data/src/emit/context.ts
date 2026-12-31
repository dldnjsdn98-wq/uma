/** 산출 단계(emit/*)가 함께 쓰는 것: 원본 읽기, 산출 목록, 검증하고 내보내기 */
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import type { KrOverride } from '@uma/schema/data';
import { isoToKstDate } from '@uma/data/server-date';
import { LEGACY_DATA, SOURCES } from '../paths';
import { readJson, stringify } from '../util';

export interface OutFile {
  path: string;
  content: string;
  items: number | null;
}

type Emit = <T extends z.ZodTypeAny>(
  rel: string,
  schema: T,
  value: z.input<T>,
  opts?: { pretty?: boolean; items?: number | null },
) => void;

export interface BuildContext {
  emit: Emit;
  /** 실패로 막지 않는 경고(단계 순서대로 쌓인다) */
  warnings: string[];
  overrides: KrOverride[];
}

export const legacy = (f: string) => readJson(path.join(LEGACY_DATA, f));
export const source = (f: string) => readJson(path.join(SOURCES, f));
/** 없어도 되는 원본. 파일이 없으면 null */
export const optionalSource = (f: string) =>
  fs.existsSync(path.join(SOURCES, f)) ? source(f) : null;

export const GT = 'GameTora';
export const UT = 'ウマ娘.攻略.tools';
/** 원본 수집 시각(ISO) → KST 날짜 */
export const kstDay = (v: unknown): string | undefined =>
  typeof v === 'string' && v ? isoToKstDate(v) : undefined;

/** 스키마 오류를 앞 10건만 "경로: 문구" 줄로 */
export const formatIssues = (error: z.ZodError): string =>
  error.issues
    .slice(0, 10)
    .map((i) => `  ${i.path.join('.')}: ${i.message}`)
    .join('\n');

/** 스키마를 통과한 값만 files에 쌓는다. 같은 경로를 두 번 내면 실패 */
export function createEmitter(files: OutFile[]): Emit {
  return (rel, schema, value, opts = {}) => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new Error(`스키마 검증 실패: ${rel}\n${formatIssues(parsed.error)}`);
    if (files.some((f) => f.path === rel)) throw new Error(`산출 경로 중복: ${rel}`);
    const v = value as any;
    files.push({
      path: rel,
      content: stringify(value, opts.pretty),
      items:
        opts.items !== undefined ? opts.items : Array.isArray(v?.items) ? v.items.length : null,
    });
  };
}
