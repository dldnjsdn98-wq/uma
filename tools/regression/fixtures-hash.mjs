/**
 * 합성 fixture(fixtures/{capture,vision,factors})의 픽셀과 정답을 한 줄에 하나씩 해시로 적는다.
 *   node tools/regression/fixtures-hash.mjs <작업 폴더>
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tree = path.resolve(process.argv[2]);
const load = (p) => import(pathToFileURL(path.join(tree, 'fixtures', p)).href);
const sharp = createRequire(path.join(tree, 'tools/golden/'))('sharp');
const plain = (_, v) => (v instanceof Map ? [...v] : v);
const log = (name, value) => {
  const h = createHash('sha256');
  if (value?.data) h.update(`${value.width}x${value.height}`).update(value.data);
  else h.update(JSON.stringify(value, plain));
  process.stdout.write(`${name} ${h.digest('hex').slice(0, 16)}\n`);
};
async function logFrames(name, frames) {
  for (const [i, make] of frames.entries()) log(`${name} ${i}`, await make());
}

const screens = await load('capture/screens.mjs');
const training = await load('capture/training-screens.mjs');
const receipts = await load('vision/synth.mjs');
const collection = await load('vision/collection.mjs');
const factors = await load('factors/synth.mjs');

const SIZES = {
  '1080x1920': {},
  '720x1280': { width: 720, height: 1280 },
  phone: { width: 540, height: 1170, seed: 2, jpeg: 70 },
  wide: { width: 1080, height: 1200, captureOnly: true },
  letterbox: {
    width: 540,
    height: 960,
    letterbox: { width: 1280, height: 720 },
    captureOnly: true,
  },
};
for (const [size, { captureOnly, ...o }] of Object.entries(SIZES)) {
  for (const s of await screens.captureScenarios(sharp, o)) {
    log(`${size} ${s.name} 정답`, [s.truth, s.kind, s.frameKinds]);
    await logFrames(`${size} ${s.name}`, s.frames);
  }
  if (captureOnly) continue; // 육성 녹화는 세로 화면만 그린다
  const t = await training.trainingScenario(sharp, o);
  log(`${size} training 정답`, [t.truth, t.frameKinds]);
  await logFrames(`${size} training`, t.frames);
}
const names = screens.supportNames();
log('인자 사전', screens.factorDictionary());
log('서포트 이름', names);
const [id, name] = [...names][3];
for (const art of ['clean', 'degraded', 'none'])
  log(
    `상세 ${art}`,
    await screens.detailFrame(
      sharp,
      { id, limitBreak: 2, ...name },
      { W: 540, H: 960, art, post: { jpeg: 82 } },
    ),
  );
for (const s of receipts.stitchScenarios())
  s.fx.screens.forEach((img, i) => log(`영수증 ${s.name} ${i}`, img));
for (const o of [
  { kind: 'cards', ids: ['100101', '100301'], jpeg: 80, seed: 4 },
  { kind: 'supports', ids: ['30001', '30002'] },
])
  log(`보유 목록 ${o.kind}`, await collection.collectionScreenshot(sharp, o));
const entries = factors.sampleIndividual(
  factors.rng(3),
  [
    { name: '스피드', tone: 'stat' },
    { name: 'A<&>B', tone: 'skill' },
    { name: '가나다라마바사아자차카타파', tone: 'unique' },
  ],
  3,
);
log('인자 카드', factors.factorCardsSvg(entries));
log('인자 목록', factors.factorListSvg(entries));
