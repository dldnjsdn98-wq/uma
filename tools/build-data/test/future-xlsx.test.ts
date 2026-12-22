import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterAll, describe, expect, it } from 'vitest';
import { lastRow, readXlsx, serialToDate } from '../src/future/xlsx';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-xlsx-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('xlsx 읽기', () => {
  it('셀 종류(공유 문자열·인라인·수식 문자열·참거짓·숫자)와 수식을 읽는다', () => {
    const file = path.join(dir, 'a.xlsx');
    const cells = [
      '<c r="A1" t="s"><v>0</v></c>',
      '<c r="B1" t="inlineStr"><is><t>인라인</t></is></c>',
      '<c r="C1" t="str"><f>A1&amp;"!"</f><v>합&lt;침</v></c>',
      '<c r="D1" t="b"><v>1</v></c>',
      '<c r="E1"><v>46000</v></c>',
      '<c r="F1" s="3"/>',
      '<c r="A12"><f>1/0</f></c>',
      '<c r="B2" t="s"><v>9</v></c>',
    ].join('');
    fs.writeFileSync(
      file,
      zipSync({
        'xl/sharedStrings.xml': strToU8('<sst><si><r><t>가</t></r><r><t> 나</t></r></si></sst>'),
        'xl/_rels/workbook.xml.rels': strToU8(
          '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/s1.xml"/></Relationships>',
        ),
        'xl/workbook.xml': strToU8('<sheets><sheet name="표 &amp; 값" r:id="rId1"/></sheets>'),
        'xl/worksheets/s1.xml': strToU8(`<row>${cells}</row>`),
      }),
    );
    const sheet = readXlsx(file).get('표 & 값')!;
    expect(Object.fromEntries(sheet)).toEqual({
      A1: { v: '가 나' },
      B1: { v: '인라인' },
      C1: { v: '합<침', f: 'A1&"!"' },
      D1: { v: true },
      E1: { v: 46000 },
      A12: { v: null, f: '1/0' },
    });
    expect(lastRow(sheet)).toBe(12);
    expect(serialToDate(46000)).toBe('2025-12-09');
  });
});
