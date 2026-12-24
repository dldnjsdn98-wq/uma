/** 구입 화면 이름 사전을 실제 스킬 데이터(packages/data/generated) 전체로 확인한다 */
import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { buildNameDictionary, normalizeSkillName, parsePurchaseScreen } from '@uma/domain/budget';

const { items } = await createDataClient({ fetchJson: readFromDirectory() }).load('skillIndex');

describe('이름 가운데의 ×를 x로 읽은 것(D182)', () => {
  const buyable = items.filter((s) => s.cost != null);
  const dict = buildNameDictionary(buyable);
  const read = (line: string) =>
    parsePurchaseScreen(line, dict).map((r) => [r.skillId, r.hintLv, r.screenCost]);

  it('x·X·전각·띄어쓰기를 ×로 보고, 원문과 숫자 위치가 밀리지 않는다', () => {
    for (const x of ['×', 'x', 'X', 'ｘ', ' x '])
      expect(read(`앵글링${x}스키밍 Lv2 160`)).toEqual([['900201', 2, 160]]);
    const line = '직선 가속 Lv1 144   앵글링x스키밍 Lv2 160   플랜 X Lv3 112';
    const reads = parsePurchaseScreen(line, dict);
    expect(reads.map((r) => [r.name, r.hintLv, r.screenCost, r.raw])).toEqual([
      ['직선 가속', 1, 144, '직선 가속 Lv1 144'],
      ['앵글링×스키밍', 2, 160, '앵글링x스키밍 Lv2 160'],
      ['플랜 X', 3, 112, '플랜 X Lv3 112'],
    ]);
  });

  it("'플랜 X' 뒤에 다른 스킬이 바로 와도 그대로 읽는다", () => {
    expect(read('플랜 X 직선 가속').map((r) => r[0])).toEqual(
      ['플랜 X', '직선 가속'].map((n) => buyable.find((s) => s.name === n)!.id),
    );
    expect(read('Presents from X 200')).toEqual([['910231', null, 200]]);
  });

  it('사전 전체: 새로 같아지는 이름이 없고, 모든 이름을 자기 스킬로 읽는다', () => {
    const all = buildNameDictionary(items);
    const own = new Set(items.map((s) => normalizeSkillName(s.name)));
    const added = [...all.names].filter(([key]) => !own.has(key));
    // 더한 꼴은 가운데 ×가 있는 이름뿐이다(끝의 ×와 영문 이름은 없다)
    expect(added.map(([key]) => key).sort()).toEqual(
      [
        '想像x創造=∞',
        '앵글링x스키밍',
        '우등생x돌진=대승리!',
        '커팅xdrive!',
        '잇고・이어지는x꿈・미래',
      ]
        .map(normalizeSkillName)
        .sort(),
    );
    for (const [, list] of added) expect(new Set(list.map((s) => s.name)).size).toBe(1);
    for (const s of buyable.filter((x) => normalizeSkillName(x.name).length >= 3)) {
      const [r, ...rest] = parsePurchaseScreen(s.name, dict);
      expect(rest).toEqual([]);
      expect(r!.options).toContain(s.id);
    }
  });
});
