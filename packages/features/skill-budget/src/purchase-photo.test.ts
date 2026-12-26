/** 스킬 획득 화면 사진 읽기(D185): 실제 캡처의 OCR 조각과 스킬 데이터 전체로 확인한다 */
import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import {
  buildNameDictionary,
  hintCost,
  hintLvsForCost,
  isPossibleCost,
  parsePurchaseScreen,
  readPurchasePhoto,
  type OcrFragment,
} from '@uma/domain/budget';
import { buildSkillIndex } from '@uma/domain/skills';
import { isPurchasable } from './model.ts';

const client = createDataClient({ fetchJson: readFromDirectory() });
const details = await client.load('skillDetails');
const index = buildSkillIndex(await client.load('skillIndex'), details);
const buyable = index.all.filter(isPurchasable);
const dict = buildNameDictionary(buyable);

type Box = readonly [text: string, x0: number, y0: number, x1: number, y1: number];
const fragments = (boxes: readonly Box[]): OcrFragment[] =>
  boxes.map(([text, x0, y0, x1, y1]) => ({ text, bbox: { x0, y0, x1, y1 } }));
const read = (boxes: readonly Box[]) =>
  readPurchasePhoto(fragments(boxes), dict, index).map((r) => [r.name, r.hintLv, r.screenCost]);

// fixtures/capture/tablet의 두 캡처를 앱의 글자 인식(tesseract, psm 11)으로 읽은 조각
const BOTTOM_720: Box[] = [
  ["월 경'", 177, 423, 208, 438],
  ['270', 551, 434, 585, 449],
  ['100 이하일 때 앞으로 나간다.', 262, 439, 448, 457],
  ['남은 거리.', 163, 441, 222, 455],
  ['선입/추', 177, 459, 228, 474],
  ['힌트ㄴ# 3', 535, 542, 593, 554],
  ['날것의 정열', 163, 546, 248, 564],
  ['찌아', 558, 561, 595, 572],
  ['추월 경쟁을 하면 남은 거리가', 163, 584, 351, 600],
  ['본 126', 486, 588, 585, 628],
  ['2000 이하일 때 약간 앞으로 나간다', 163, 603, 400, 618],
  ['<선입/추입>', 168, 621, 252, 636],
  ['어그레시브', 163, 709, 243, 725],
  ['분 160 (에', 486, 740, 640, 791],
  ['레이스 중반에 지구력을 다소 사용해서', 163, 747, 408, 763],
  ['속도가 다소 상승한다 <작전-선행>', 163, 765, 389, 781],
  ['<토957@리|', 399, 832, 669, 910],
];
const TOP_720: Box[] = [
  ['401', 545, 366, 587, 386],
  ['[30]', 535, 608, 593, 620],
  ['반짝이는 별의 보드빌', 163, 612, 319, 629],
  ['(개이코로', 558, 627, 595, 638],
  ['총반에 전방에서 다소 앞서 있으면', 163, 651, 380, 666],
  ['뿐 140', 486, 654, 585, 694],
  ['남은 거리가 300 이하일 때', 163, 669, 350, 684],
  ['속도가 다소 상승한다', 163, 687, 301, 702],
  ['12', 574, 772, 594, 783],
  ['애드 아스트라]', 163, 775, 269, 790],
  ['20% 0', 533, 789, 595, 801],
  ['%', 87, 805, 140, 862],
  ['본 160 에', 486, 810, 640, 857],
  ['레이스 중간 부근에서 중위권 그룹에 있으면', 163, 814, 440, 829],
  ['속도가 약간 상승하며, 중거리 레이스에서', 163, 831, 427, 847],
  ['스킬을 7회 이상 발동했다면 다소 상승한다', 163, 849, 438, 865],
];
const TOP_1440: Box[] = [
  ['획득 완료', 1067, 1001, 1186, 1032],
  ['반짝이는 별의 보드빌', 326, 1225, 638, 1259],
  ['09', 174, 1286, 281, 1399],
  ['( 140 (래', 972, 1292, 1281, 1388],
  ['종반에 전방에서 다소 앞서 있으면', 326, 1302, 761, 1333],
  ['남은 거리가 3000 이하일 때', 327, 1338, 701, 1369],
  ['속도가 다소 상승한다', 326, 1374, 602, 1405],
  ['애드-아스트라', 326, 1551, 539, 1581],
  ['빙 160 (에', 972, 1616, 1281, 1714],
  ['레이스', 326, 1628, 409, 1655],
  ['에서 중위권 그룹에 있으면', 542, 1628, 880, 1658],
  ['속도가 약간 상승하며, 중거리 레이스에서', 326, 1663, 854, 1695],
];

describe('실제 스킬 획득 화면', () => {
  // 정답(truth.json): 날것의 정열 Lv3 126, 어그레시브 Lv0 160, 보드빌 Lv3 140, 애드・아스트라 Lv2 160
  it('비용을 모두 읽고, 힌트 Lv는 읽었거나 비용으로 하나로 정해질 때만 넣는다', () => {
    expect(read(BOTTOM_720)).toEqual([
      ['날것의 정열', 3, 126],
      ['어그레시브', 0, 160],
    ]);
    // 말풍선을 못 읽었고 비용만으로는 상태 할인에 따라 둘 다 가능하다 → 비운다
    const top = [
      ['반짝이는 별의 보드빌', null, 140],
      ['애드・아스트라', null, 160],
    ];
    expect(read(TOP_720)).toEqual(top);
    expect(read(TOP_1440)).toEqual(top);
  });

  it('말풍선을 제대로 읽으면 자기 스킬에 붙는다(바로 앞 스킬이 아니라)', () => {
    const boxes = TOP_720.map((b): Box => {
      if (b[0] === '[30]')
        return ['힌트 Lv 3', ...(b.slice(1) as [number, number, number, number])];
      if (b[0] === '12') return ['힌트 Lv 2', 535, 772, 594, 783];
      return b;
    });
    expect(read(boxes)).toEqual([
      ['반짝이는 별의 보드빌', 3, 140],
      ['애드・아스트라', 2, 160],
    ]);
  });

  it('이름을 못 읽은 카드의 비용·힌트를 이웃 스킬에 붙이지 않는다', () => {
    const drop = (boxes: Box[], ...gone: string[]) => boxes.filter((b) => !gone.includes(b[0]));
    expect(read(drop(BOTTOM_720, '어그레시브', '본 126'))).toEqual([['날것의 정열', 3, null]]);
    expect(read(drop(BOTTOM_720, '날것의 정열', '분 160 (에'))).toEqual([
      ['어그레시브', null, null],
    ]);
    expect(read(drop(TOP_720, '애드 아스트라]', '뿐 140'))).toEqual([
      ['반짝이는 별의 보드빌', null, null],
    ]);
  });

  it('원문에 그 카드의 줄이 남는다(다음 스킬 전까지)', () => {
    const [first] = readPurchasePhoto(fragments(BOTTOM_720), dict, index);
    expect(first!.raw).toContain('본 126');
    expect(first!.raw).not.toContain('어그레시브');
  });
});

describe('설명 글 속의 숫자', () => {
  const H = 18;
  /** 이름 아래에 설명을 폭에 맞춰 놓는다. 숫자를 따로 떨어진 조각으로 읽은 경우까지 만든다 */
  function card(name: string, description: string, width: number, split: boolean): Box[] {
    const lines = [''];
    for (const w of description.split(/\s+/)) {
      const i = lines.length - 1;
      if (lines[i] && lines[i]!.length + 1 + w.length > width) lines.push(w);
      else lines[i] = lines[i] ? `${lines[i]} ${w}` : w;
    }
    const at = (chars: number) => 163 + chars * 12;
    const out: Box[] = [[name, 163, 0, at(name.length), H]];
    lines.forEach((line, i) => {
      const y = 38 + i * H;
      const parts = split ? line.split(/(\d+)/).filter((p) => p.trim()) : [line];
      let x = 0;
      for (const p of parts) {
        const start = line.indexOf(p, x);
        x = start + p.length;
        out.push([p.trim(), at(start), y, at(x), y + 15]);
      }
    });
    return out;
  }

  it('모든 스킬: 비용 칸을 못 읽었을 때 설명의 숫자를 비용이나 힌트로 넣지 않는다', () => {
    const wrong: string[] = [];
    let withNumber = 0;
    let seen = 0;
    const byId = new Map(details.items.map((d) => [d.id, d.description]));
    for (const s of buyable) {
      const text = byId.get(s.id) ?? '';
      if (/\d/.test(text)) withNumber++;
      for (const width of [14, 18, 22, 26])
        for (const split of [false, true]) {
          const [r] = readPurchasePhoto(fragments(card(s.name, text, width, split)), dict, index);
          if (r) seen++;
          if (r && (r.screenCost != null || r.hintLv != null)) wrong.push(`${s.name}: ${text}`);
        }
    }
    expect(withNumber).toBeGreaterThan(50);
    // 이름은 읽힌 채로 확인했다
    expect(seen).toBeGreaterThan(buyable.length * 8 * 0.95);
    expect(wrong).toEqual([]);
  });

  it('붙여 넣은 글자도 그 스킬의 비용으로 나올 수 없는 숫자는 비운다', () => {
    const fits = (id: string, cost: number) => hintLvsForCost(index, id, cost).length > 0;
    const cost = (text: string) => parsePurchaseScreen(text, dict, fits)[0]!.screenCost;
    expect(cost('애드 아스트라]   12')).toBeNull();
    expect(cost('애드・아스트라 Lv2 160')).toBe(160);
    expect(cost('애드・아스트라\n160')).toBe(160);
  });
});

describe('hintLvsForCost', () => {
  const id = (name: string) => buyable.find((s) => s.name === name)!.id;

  it('상태 할인 0·4·10을 모두 따진다', () => {
    expect(hintLvsForCost(index, id('어그레시브'), 160)).toEqual([0]);
    expect(hintLvsForCost(index, id('날것의 정열'), 126)).toEqual([2, 3]); // 30% = Lv3 또는 Lv2 + 10%
    expect(hintLvsForCost(index, id('날것의 정열'), 200)).toEqual([]);
    expect(hintLvsForCost(index, id('날것의 정열'), 0)).toEqual([]);
  });

  it('모든 스킬에서 실제로 나오는 비용은 그 힌트 Lv를 포함한다', () => {
    for (const s of buyable.filter((x) => x.cost != null))
      for (const discount of [0, 4, 10])
        for (let lv = 0; lv <= 5; lv++) {
          const lower = index
            .lower(s.id)
            .filter((l) => index.byId(l)?.harm !== 'penalty')
            .reduce((n, l) => n + (hintCost(index.byId(l)!.cost, 0, discount) ?? 0), 0);
          const total = hintCost(s.cost, lv, discount)! + lower;
          if (total > 0) expect(hintLvsForCost(index, s.id, total)).toContain(lv);
        }
  });
});

it('점이 든 이름을 ·, ・, -, 띄어쓰기 어느 것으로 읽어도 찾는다', () => {
  const dotted = buyable.filter((s) => s.name.includes('・') || s.name.includes('·'));
  expect(dotted.length).toBeGreaterThan(20);
  for (const s of dotted)
    for (const dot of ['·', '・', '-', ' ']) {
      const [r] = parsePurchaseScreen(s.name.replace(/[・·]/g, dot), dict);
      expect(r?.options).toContain(s.id);
    }
});

/** APK 129 실기기(ML Kit)가 '설명 생략'을 켠 화면에서 읽은 원문(줄 순서대로) */
const DEVICE_LINES =
  '스킬 획득 / 트레이너스 / 가이드 / 스킬 필터 능력 / 변경 / 미설정 상세 / 시나리오 현재 스킬 Pt 281 / 진화 스킬, / 스칼렛 릴리의 고양 / 획득 완료 / 힌트 Lv 2 / Joy to the World / 160 / H / 진화조권성 / 힌트 Lv 1 / 계속 계속 반짝여서 / 180 / 진화(i. / 힌트 Lv 3 / 빠져나갈 준비 / 126 / 설명 생략 디폴트 오름 / 주파 / 결정 리셋 / 돌아간다'.split(
    ' / ',
  );
/** 같은 화면(fixtures/capture/tablet/tablet_skills_brief_top.jpg)에서 잰 글자의 자리(폭 720) */
const COMPACT: Box[] = [
  ['스칼렛 릴리의 고양', 162, 448, 304, 468],
  ['획득 완료', 532, 474, 594, 490],
  ['힌트 Lv 2', 532, 545, 593, 560],
  ['Joy to the World', 162, 559, 305, 578],
  ['160', 548, 585, 585, 602],
  ['진화 조건 달성', 67, 647, 158, 664],
  ['힌트 Lv 1', 532, 655, 593, 670],
  ['계속 계속 반짝여서', 161, 669, 306, 688],
  ['180', 548, 695, 585, 712],
  ['진화 (i', 175, 711, 242, 740],
  ['힌트 Lv 3', 532, 765, 593, 780],
  ['빠져나갈 준비', 161, 780, 267, 798],
  ['126', 548, 805, 585, 822],
];
/** 같은 화면을 tesseract로 읽은 조각(폭 1080). 첫 이름의 상자 높이가 두 배로 읽혔고, 'Joy to the World'는 못 읽었다 */
const COMPACT_1080: Box[] = [
  ['스칼렛 릴리의 고양', 243, 653, 457, 701],
  ['304 10 나6 \\아10', 244, 841, 455, 868],
  ['빙 160 (에', 729, 854, 960, 926],
  ['계속 계속 반짝여서', 244, 1005, 456, 1031],
  ['틴 180 (해', 729, 1019, 960, 1091],
  ['진화 (1)', 264, 1065, 364, 1111],
  ['빠져나갈 준비', 244, 1171, 398, 1196],
  ['6) 126 (에', 729, 1184, 960, 1260],
];
/** 아래쪽(tablet_skills_brief_mid.jpg). 그림이 첫 이름에 붙어 넓게 읽혔고, 112는 2·12로 잘못 읽혔다 */
const COMPACT_MID_1080: Box[] = [
  ['풍 직선 주파', 126, 660, 349, 752],
  ['빙 144 (에', 729, 673, 960, 745],
  ['스태미나 이터', 246, 825, 397, 848],
  ['갔 2 (에', 729, 838, 960, 911],
  ['미련 없음', 245, 990, 347, 1013],
  ['빙 12 (의', 729, 1004, 960, 1076],
  ['빈 224 [의', 729, 1169, 960, 1241],
];

describe('실기기 화면(D189·D191)', () => {
  it('자료에 비용이 없는 계승도 읽은 비용으로 넣고, 획득 완료는 습득으로 읽는다', () => {
    const reads = readPurchasePhoto(fragments(COMPACT), dict, index);
    expect(reads.map((r) => [r.skillId, r.hintLv, r.screenCost, !!r.owned])).toEqual([
      ['900971', null, null, true],
      ['910771', 2, 160, false],
      ['92111091', 1, 180, false], // 고유 111091이 아니라 계승
      ['200582', 3, 126, false],
    ]);
  });

  it('상자가 부풀거나 이웃 이름을 못 읽어도 다른 카드의 비용을 붙이지 않는다', () => {
    expect(read(COMPACT_1080)).toEqual([
      ['스칼렛 릴리의 고양', null, null],
      ['계속 계속 반짝여서', null, 180],
      ['빠져나갈 준비', null, null], // 단추가 '6)'으로 읽혀 어느 숫자인지 모른다
    ]);
    expect(read(COMPACT_MID_1080)).toEqual([
      ['직선 주파', null, 144],
      ['스태미나 이터', null, null],
      ['미련 없음', null, null],
    ]);
  });

  it('원문 글자로도 같은 스킬을 찾고, 다음 카드의 힌트를 앞 스킬에 붙이지 않는다', () => {
    const fits = (id: string, cost: number) => isPossibleCost(index, id, cost);
    const reads = parsePurchaseScreen(DEVICE_LINES, dict, fits);
    expect(reads.map((r) => [r.skillId, r.hintLv, r.screenCost, !!r.owned])).toEqual([
      ['900971', null, null, true],
      ['910771', null, 160, false],
      ['92111091', null, 180, false],
      ['200582', null, 126, false],
    ]);
  });

  it('획득 완료 표시는 이웃 카드에 붙지 않는다', () => {
    const without = (...gone: string[]) => COMPACT.filter((b) => !gone.includes(b[0]));
    const owned = (boxes: Box[]) =>
      readPurchasePhoto(fragments(boxes), dict, index).filter((r) => r.owned);
    // 표시가 있는 카드의 이름을 못 읽은 경우
    expect(owned(without('스칼렛 릴리의 고양'))).toEqual([]);
    // 맨 아래 카드에 표시가 있고 그 이름을 못 읽은 경우(바로 위 카드는 비용이 안 읽힘)
    const last = without('빠져나갈 준비', '126', '180', '획득 완료');
    expect(owned([...last, ['획득 완료', 532, 804, 594, 820]])).toEqual([]);
  });

  it('비용을 못 읽으면 비워 둔다(말풍선의 숫자를 비용으로 넣지 않는다)', () => {
    const boxes = COMPACT.filter((b) => b[0] !== '180');
    boxes.push(['12', 574, 655, 594, 667]);
    const r = readPurchasePhoto(fragments(boxes), dict, index).find(
      (x) => x.skillId === '92111091',
    );
    expect(r?.screenCost).toBeNull();
  });
});

describe('외부 리뷰(D251·D252)', () => {
  it('사진을 읽은 뒤에도 붙여 넣은 글자의 힌트가 제 스킬에 붙는다', () => {
    const two = '어그레시브   날것의 정열\n힌트 Lv 2   힌트 Lv 4';
    const hints = () => parsePurchaseScreen(two, dict).map((r) => r.hintLv);
    expect(hints()).toEqual([2, 4]);
    // 이름과 힌트가 한 칸에 붙어 읽힌 사진
    expect(read([['어그레시브 힌트 Lv 3', 163, 0, 330, 18]])).toEqual([['어그레시브', 3, null]]);
    expect(hints()).toEqual([2, 4]);
  });

  it('2열 배치: 오른쪽 카드의 표시·힌트·비용을 왼쪽 스킬에 붙이지 않는다', () => {
    const left: Box = ['어그레시브', 40, 0, 120, 18];
    const right: Box = ['날것의 정열', 420, 0, 505, 18];
    const list = (boxes: Box[]) =>
      readPurchasePhoto(fragments(boxes), dict, index).map((r) => [
        r.name,
        r.hintLv,
        r.screenCost,
        !!r.owned,
      ]);
    expect(list([left, right, ['획득 완료', 700, 50, 760, 66]])).toEqual([
      ['어그레시브', null, null, false],
      ['날것의 정열', null, null, true],
    ]);
    expect(list([left, right, ['힌트 Lv 4', 700, 0, 760, 14]])).toEqual([
      ['어그레시브', null, null, false],
      ['날것의 정열', 4, null, false],
    ]);
    // 양쪽에 말풍선과 비용이 있으면 각자의 것을 읽는다
    expect(
      list([
        left,
        ['힌트 Lv 1', 280, 0, 340, 14],
        ['144', 290, 48, 325, 64],
        right,
        ['힌트 Lv 3', 700, 0, 760, 14],
        ['126', 710, 48, 745, 64],
      ]),
    ).toEqual([
      ['어그레시브', 1, 144, false],
      ['날것의 정열', 3, 126, false],
    ]);
  });
});
