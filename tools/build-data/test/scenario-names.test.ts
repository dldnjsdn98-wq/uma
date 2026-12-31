/** 시나리오 이름·별칭으로 한 시나리오만 찾을 수 있는지(D166 육성 시작 화면 인식) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ScenariosFile } from '@uma/schema/data';
import { GENERATED, REPO_ROOT } from '../src/paths';
import { readJson } from '../src/util';

const { items } = readJson<ScenariosFile>(path.join(GENERATED, 'scenarios.json'));
/** 공백·기호·대소문자를 뺀 비교용 글자(앱의 이름 대조와 같은 뜻) */
const key = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const namesOf = (s: (typeof items)[number]) => [s.id, s.nameKo, ...s.aliases];
const ownersOf = (name: string) =>
  items.filter((s) => namesOf(s).some((n) => key(n) === key(name))).map((s) => s.id);

describe('시나리오 이름', () => {
  it('이름과 별칭이 다른 시나리오와 겹치지 않는다', () => {
    for (const s of items) for (const n of namesOf(s)) expect(ownersOf(n), n).toEqual([s.id]);
  });
  it('한국 서버 시작 화면에서 읽은 이름으로 찾는다', () => {
    const { start } = readJson<{ start: Record<string, { scenario: string }> }>(
      path.join(REPO_ROOT, 'fixtures/capture/tablet/truth.json'),
    );
    const read = Object.values(start).map((x) => x.scenario);
    expect(read).toEqual(['무인도에 어서 오세요']);
    expect(ownersOf(read[0]!)).toEqual(['mujinto']);
  });
  it('나온 시나리오는 정식 이름이 있다', () => {
    const full = {
      ura: '신설! URA 파이널스!!',
      aoharu: '아오하루배 ~빛나라 팀의 인연~',
      climax: 'Make a new track!! ~클라이맥스 개막~',
      'grand-live': '이어라, 비춰라, 빛나라. 우리의 그랜드 라이브',
      'grand-masters': '그랜드 마스터즈 -이어가는 자들에게-',
      larc: "Reach for the stars Project L'Arc",
      uaf: 'U.A.F. Ready GO! ~애슬리트의 반짝임~',
      daihoshoku: '수확! 만복! 대풍식제',
      mecha: '달려라! 메카 우마무스메 -꿈을 잇는 발명-',
      legends: 'The Twinkle Legends',
      mujinto: '무인도에 어서 오세요 -DESIGN YOUR ISLAND-',
    };
    expect(items.filter((s) => s.dates.krDate).map((s) => s.id)).toEqual(Object.keys(full));
    for (const [id, name] of Object.entries(full)) expect(ownersOf(name), name).toEqual([id]);
  });
});
