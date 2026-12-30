/**
 * 얼굴로 덱 가리기(T29 D2)를 실기기 프레임의 서명으로 본다: 앞의 두 육성(APK 130·132)에서 익힌 얼굴로, 같은 덱인 다른 육성(APK 143)의 세
 * 턴에서 덱을 맞힌다. 덱은 그림을 보고 적었다(버전은 SSR로 보았다)
 */
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadScreenProfiles,
  localAnalyzer,
  registerTrainingRecognizers,
  type RecognitionEvent,
} from '@uma/capture';
import { sameFace } from '@uma/core';
import {
  guessDeck,
  learnFaces,
  withFaces,
  withRunFaces,
  type FaceBook,
  type MenuFaces,
  type RunFace,
  type SupportType,
} from '@uma/domain/training';
import { createFrameAnalyzer } from '@uma/vision';
import supports from '../../../packages/data/generated/supports.json';
import { deviceFrames } from './device-frames.ts';
import { ROOT } from './harness.ts';

const cards = new Map(supports.items.map((c) => [c.id, c]));
const typeOf = (id: string) => (cards.get(id)?.type ?? null) as SupportType | null;
const personOf = (id: string) => cards.get(id)?.characterId ?? null;
/** 골드 쉽, 아몬드 아이, 슈발 그랑, 맨하탄 카페, 나리타 타이신, 전설을 구현한 자 */
const DECK = ['30168', '30242', '30193', '30110', '30201', '30241'];
/** 파일 → 턴. 130의 이름은 차례라 평가회까지의 턴으로 정했다 */
const BEFORE: [string, number][] = [
  ['menu130_08', 20],
  ['menu130_09', 20],
  ['menu130_10', 21],
  ['menu130_14', 25],
  ['menu130_16', 27],
  ['menu130_18', 29],
  ['menu130_23', 31],
  ['menu130_25', 35],
];
const BEFORE_132: [string, number][] = [
  ['menu132_28_power', 28],
  ['menu132_29_power', 29],
  ['menu132_30_power', 30],
  ['menu132_35_speed', 35],
  ['menu132_50_speed', 50],
];
const NOW: [string, number][] = [37, 38, 39].flatMap((turn) =>
  ['speed', 'stamina', 'power', 'guts', 'wit'].map((s): [string, number] => [
    `menu143_${turn}_${s}`,
    turn,
  ]),
);

async function look(list: readonly [string, number][]) {
  let menus: readonly MenuFaces[] = [];
  let faces: readonly RunFace[] = [];
  for (const [name, turn] of list) {
    const file = path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`);
    const [image] = await deviceFrames(file, [[0, 0]]);
    const registry = createRecognizerRegistry();
    registerTrainingRecognizers(registry);
    const events: Extract<RecognitionEvent, { type: 'training-menu' }>[] = [];
    await createCapturePipeline({
      source: arraySource(
        [image!, image!, image!].map((x) => async () => x),
        { intervalMs: 400 },
      ),
      analyzer: localAnalyzer(
        createFrameAnalyzer({
          matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
          templates: async () => [],
        }),
      ),
      profiles: loadScreenProfiles(),
      registry,
      ocr: null,
      occlusions: () => [],
      sampler: { fps: 3, skipSimilar: false },
      onEvent: (e) => {
        if (e.type === 'training-menu') events.push(e);
      },
    }).run();
    // 파일마다 따로 돌려 key가 모두 m1이다. 같은 턴의 143은 한 메뉴에서 다섯을 누른 것이다
    const visit = name.startsWith('menu143') ? `t${turn}` : name;
    for (const e of events) {
      const read = { ...e, key: `${visit}:${e.selected}` };
      menus = withFaces(menus, turn, read);
      faces = withRunFaces(faces, turn, read, sameFace);
    }
  }
  return { menus, faces };
}

describe('실기기의 얼굴로 덱 가리기', () => {
  let book: FaceBook = { known: [], same: sameFace, personOf };
  let now: Awaited<ReturnType<typeof look>>;
  beforeAll(async () => {
    for (const list of [BEFORE, BEFORE_132])
      book = { ...book, known: learnFaces(book, (await look(list)).faces, DECK, typeOf) };
    now = await look(NOW);
  }, 120_000);
  const guess = (deck: string[]) =>
    guessDeck([{ id: 'x', supports: deck }], { ...now, events: [], scenario: null }, typeOf, book);

  it('두 육성에서 여섯 인물의 얼굴을 하나씩 익힌다', () => {
    const people = book.known
      .map((x) =>
        [...x.people]
          .map((p) => p)
          .sort()
          .join('/'),
      )
      .sort();
    expect(people).toEqual(['1007/1129', '1007/1129', '1025/1089', '1025/1089', '1050', '9047']);
  });
  it('다른 육성의 세 턴에서도 얼굴이 여섯이고, 이벤트 없이 같은 덱으로 정해진다', () => {
    expect(now.faces).toHaveLength(6);
    expect(guess(DECK)).toMatchObject({ kind: 'sure', fits: [{ byFace: DECK, against: null }] });
  });
  it('같은 유형의 한 장을 바꾼 덱은 어느 자리든 정해지지 않는다', () => {
    for (const [k, id] of DECK.entries()) {
      const other = supports.items.find(
        (c) => c.type === typeOf(id) && !DECK.some((d) => personOf(d) === c.characterId),
      )!;
      const g = guess(DECK.map((c, j) => (j === k ? other.id : c)));
      expect([id, g.kind, g.fits[0]?.against]).toEqual([id, 'likely', 'doubt']);
    }
  });
});
