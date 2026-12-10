import { snapshot } from './snapshot';
import { buildAll, diffAll, writeAll } from './build';

const [cmd = 'build', ...rest] = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : process.env[`UMA_${name.toUpperCase()}_DIR`];
};

async function main(): Promise<void> {
  switch (cmd) {
    case 'build': {
      const { files, warnings } = buildAll();
      const { written, removed } = writeAll(files);
      for (const w of warnings) console.warn(`경고: ${w}`);
      console.log(`build-data: ${files.length}개 파일(변경 ${written}, 삭제 ${removed}), 경고 ${warnings.length}건`);
      return;
    }
    case 'check': {
      const { files } = buildAll();
      const diffs = diffAll(files);
      if (diffs.length) {
        console.error(`산출물이 빌드 결과와 다릅니다. pnpm build:data 후 커밋하세요.\n${diffs.join('\n')}`);
        process.exit(1);
      }
      console.log(`build-data check: ${files.length}개 파일 일치`);
      return;
    }
    case 'snapshot': {
      const raw = arg('raw');
      if (!raw) throw new Error('--raw <data/raw 경로>가 필요합니다');
      snapshot(raw);
      return;
    }
    case 'assets': {
      const src = arg('src');
      if (!src) throw new Error('--src <원본 dist/assets 경로>가 필요합니다');
      const { buildAssets } = await import('./assets');
      await buildAssets(src);
      return;
    }
    case 'vision': {
      const src = arg('src');
      if (!src) throw new Error('--src <원본 dist/assets 경로>가 필요합니다');
      const { buildVision } = await import('./vision');
      await buildVision(src);
      return;
    }
    case 'collect': {
      const { collect } = await import('./collect/index');
      await collect(rest.find((x) => !x.startsWith('--') && rest[rest.indexOf(x) - 1]?.startsWith('--') !== true), {
        out: arg('out'),
        raw: arg('raw'),
      });
      return;
    }
    default:
      throw new Error(`알 수 없는 명령: ${cmd}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? (e.stack ?? e.message) : e);
  process.exit(1);
});
