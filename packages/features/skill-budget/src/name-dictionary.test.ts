/** 구입 화면 이름 사전을 실제 스킬 데이터(packages/data/generated) 전체로 확인한다 */
import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import { buildNameDictionary, normalizeSkillName, parsePurchaseScreen } from '@uma/domain/budget';

const client = createDataClient({ fetchJson: readFromDirectory() });
const { items } = await client.load('skillIndex');
const { items: details } = await client.load('skillDetails');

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
    for (const s of buyable.filter((x) => normalizeSkillName(x.name).length >= 2)) {
      const [r, ...rest] = parsePurchaseScreen(s.name, dict);
      expect(rest).toEqual([]);
      expect(r!.options).toContain(s.id);
    }
  });
});

/** 태블릿 스킬 획득 화면(fixtures/capture/tablet)을 앱의 글자 인식(tesseract, psm 11, 720px)으로 읽은 줄 */
const SCREEN_BOTTOM = [
  '스킬 획   [17',
  '세',
  '텔   =   |데',
  '》기마리오   401',
  '남은 거리.   100 이하일 때 앞으로 나간다.   270',
  '선입/추',
  '힌트ㄴ# 3',
  '날것의 정열',
  '찌아',
  '추월 경쟁을 하면 남은 거리가',
  '2000 이하일 때 약간 앞으로 나간다   본 126',
  '<선입/추입>',
  '어그레시브',
  '레이스 중반에 지구력을 다소 사용해서',
  '속도가 다소 상승한다 <작전-선행>   분 160 (에',
];
const SCREEN_TOP = [
  '스킬 획득',
  '가이드',
  '이',
  '획득 완료',
  '반짝이는 별의 보드빌',
  '종반에 전방에서 다소 앞서 있으면',
  '09   남은 거리가 3000 이하일 때   ( 140 (래',
  '속도가 다소 상승한다',
  '레이스   주가 보그   에서 중위권 그룹에 있으면',
  '스킬을 7회 이상 발동했다면 다소 상승한다',
  '디폴트',
];

describe('두 글자 이름(D183)', () => {
  const dict = buildNameDictionary(items.filter((s) => s.cost != null));
  const short = [...dict.names.keys()].filter((k) => k.length === 2);
  const nameOf = (key: string) => dict.names.get(key)![0]!.name;
  const read = (input: string | string[]) => parsePurchaseScreen(input, dict);
  const names = (input: string | string[]) => read(input).map((r) => r.name);

  it('구입할 수 있는 두 글자 이름을 모두 읽는다(한 줄에 혼자, 숫자와 함께)', () => {
    expect(short.map(nameOf)).toEqual(expect.arrayContaining(['충동', '무이', '무삼', '록 온']));
    for (const key of short) {
      const name = nameOf(key);
      expect(names(name)).toEqual([name]);
      expect(read(`${name} 힌트 Lv 2 256`)).toMatchObject([{ name, hintLv: 2, screenCost: 256 }]);
    }
  });

  it('숫자와 할인 표기, 테두리를 잘못 읽은 기호가 있어도 읽는다', () => {
    for (const line of ['충동 Lv2 20% OFF 256', '충동]   ㅣ 30607', '| 충동', '충동   힌트ㄴ# 3'])
      expect(names(line)).toEqual(['충동']);
    expect(read(['충동', '힌트 Lv 1', '288'])).toMatchObject([{ hintLv: 1, screenCost: 288 }]);
  });

  it('2열: 긴 이름·짧은 이름과 나란히 있어도 숫자와 원문이 맞는다', () => {
    const reads = read('직선 가속 Lv1 144   충동 Lv2 256   무이 Lv3 84');
    expect(reads.map((r) => [r.name, r.hintLv, r.screenCost, r.raw])).toEqual([
      ['직선 가속', 1, 144, '직선 가속 Lv1 144'],
      ['충동', 2, 256, '충동 Lv2 256'],
      ['무이', 3, 84, '무이 Lv3 84'],
    ]);
  });

  it('스킬 획득 화면: 설명 글에서 새로 잡는 것이 없고, 이름 줄이 충동이면 읽는다', () => {
    expect(names(SCREEN_BOTTOM)).toEqual(['날것의 정열', '어그레시브']);
    expect(names(SCREEN_TOP)).toEqual(['반짝이는 별의 보드빌']);
    const swapped = SCREEN_BOTTOM.map((l) => (l === '어그레시브' ? '충동' : l));
    expect(names(swapped)).toEqual(['날것의 정열', '충동']);
  });

  it('모든 스킬의 설명 글을 어떤 폭으로 줄바꿈해도 두 글자 이름으로 잡지 않는다', () => {
    const isShort = (n: string) => normalizeSkillName(n).length === 2;
    const wrap = (text: string, width: number) => {
      const lines = [''];
      for (const w of text.split(/\s+/)) {
        const last = lines.length - 1;
        if (lines[last] && lines[last]!.length + 1 + w.length > width) lines.push(w);
        else lines[last] = lines[last] ? `${lines[last]} ${w}` : w;
      }
      return lines;
    };
    // 폭이 달라도 같은 줄이 많다. 줄마다 따로 판정하므로 한 번씩만 본다
    const lines = new Set(
      details.flatMap(({ description }) =>
        Array.from({ length: 33 }, (_, k) => wrap(description, k + 8)).flat(),
      ),
    );
    // 옆에 비용이 붙어 읽히는 경우도 본다
    const wrong = [...lines]
      .flatMap((l) => [l, `${l}   160`])
      .filter((l) => names(l).some(isShort));
    expect(wrong).toEqual([]);
  });

  it('다른 스킬 이름 안에 든 두 글자는 그 이름의 일부로 본다', () => {
    const all = new Set(items.map((s) => s.name));
    for (const name of all) {
      if (normalizeSkillName(name).length === 2) continue;
      // 이름 전체와, 낱말 하나를 못 읽거나 잘못 읽은 경우
      const words = name.split(' ');
      const broken = words.map((_, i) => words.map((w, j) => (i === j ? '뷁' : w)).join(' '));
      for (const line of [name, ...(words.length > 1 ? broken : [])])
        expect(names(line).filter((n) => normalizeSkillName(n).length === 2)).toEqual([]);
    }
    for (const line of ['무이무삼인 한 줄기 길', '유일무이', '직선 가속충동', '「무이」, 「무삼」'])
      expect(names(line).filter((n) => ['무이', '무삼', '충동'].includes(n))).toEqual([]);
  });
});
