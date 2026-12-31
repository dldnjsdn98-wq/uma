import { snapshot } from './snapshot';
import { STALE_ESTIMATE_DAYS, buildAll } from './build';
import { diffAll, writeAll } from './output';

const [cmd = 'build', ...rest] = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : process.env[`UMA_${name.toUpperCase()}_DIR`];
};
const required = (name: string, what: string): string => {
  const v = arg(name);
  if (!v) throw new Error(`--${name} <${what}>가 필요합니다`);
  return v;
};

/** 추정일이 지났는데 한국 출시일이 없는 항목(경고만, 실패 아님) */
function reportStale(stale: string[]): void {
  if (!stale.length) return;
  console.warn(
    `경고: 한국 예상일이 ${STALE_ESTIMATE_DAYS}일 이상 지났는데 krDate가 없는 항목 ${stale.length}건 — 출시됐다면 \`collect kr-presence\` 후 다시 빌드하거나 overrides에 적으세요:\n  ${stale.join('\n  ')}`,
  );
}

async function main(): Promise<void> {
  switch (cmd) {
    case 'build': {
      const { files, warnings, stale } = buildAll();
      const { written, removed } = writeAll(files);
      for (const w of warnings) console.warn(`경고: ${w}`);
      reportStale(stale);
      console.log(
        `build-data: ${files.length}개 파일(변경 ${written}, 삭제 ${removed}), 경고 ${warnings.length}건`,
      );
      return;
    }
    case 'check': {
      const { files, stale } = buildAll();
      reportStale(stale);
      const diffs = diffAll(files);
      if (diffs.length) {
        console.error(
          `산출물이 빌드 결과와 다릅니다. pnpm build:data 후 커밋하세요.\n${diffs.join('\n')}`,
        );
        process.exit(1);
      }
      console.log(`build-data check: ${files.length}개 파일 일치`);
      return;
    }
    case 'snapshot': {
      snapshot(required('raw', 'data/raw 경로'));
      return;
    }
    case 'assets': {
      const { buildAssets } = await import('./assets');
      await buildAssets(required('src', '원본 dist/assets 경로'));
      return;
    }
    case 'vision': {
      const { buildVision } = await import('./vision');
      await buildVision(required('src', '원본 dist/assets 경로'));
      return;
    }
    case 'vision-low': {
      const { buildLowSupports } = await import('./vision');
      await buildLowSupports();
      return;
    }
    case 'collect': {
      const { collect } = await import('./collect/index');
      // 사용법: collect <대상> [--out …] [--raw …] [--source inven] [--refresh|--refresh-all|--offline] — 대상은 첫 인자
      await collect(rest[0]?.startsWith('--') ? undefined : rest[0], {
        out: arg('out'),
        raw: arg('raw'),
        src: arg('src'),
        owners: arg('owners'),
        source: rest.includes('--source') ? rest[rest.indexOf('--source') + 1] : undefined,
        refresh: rest.includes('--refresh'),
        refreshAll: rest.includes('--refresh-all'),
        offline: rest.includes('--offline'),
        check: rest.includes('--check'),
      });
      return;
    }
    case 'fit-heuristic': {
      const { fitHeuristic } = await import('./analysis/heuristic-fit');
      await fitHeuristic({ out: arg('out') });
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
