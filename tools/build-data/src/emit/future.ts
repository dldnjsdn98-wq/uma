/** 미래시(T14): future/{income,banners,events,opinions,gacha-rules} */
import * as S from '@uma/schema/data';
import type { Competition, KrJpOffsetModel } from '@uma/schema/data';
import { makeKrEstimator } from '@uma/data/server-date';
import { mapSheetBanners, type MapCandidate } from '../future/banner-map';
import { KrNoticesFile } from '../future/kr-notices';
import { isRace } from '../future/news';
import { type CourseItem, YoutubeFile, buildOpinions, fillRaceCourses } from '../future/youtube';
import { parseBannerName } from '../future/sheet';
import type { CatalogOutput } from '../steps/catalog';
import { buildFuture, cardNames } from '../steps/future';
import { buildRaceSchedule, findRace } from '../steps/race-schedule';
import { optionalSource, source, type BuildContext } from './context';

/** 시트 픽업 약칭을 맞춰 볼 도감 항목(카드 ★2 이상, 서포트 SSR) */
function mapCandidates(cat: CatalogOutput): MapCandidate[] {
  const krOf = (d: { krDate: string | null; krEstimated: string | null }) =>
    d.krDate ?? d.krEstimated;
  return [
    ...cat.cards
      .filter((c) => c.rarity >= 2)
      .map((c) => ({
        id: c.id,
        kind: 'card' as const,
        name: c.name ?? c.nameJa,
        krDate: krOf(c.dates),
      })),
    ...cat.supports
      .filter((c) => c.rarity === 3)
      .map((c) => ({
        id: c.id,
        kind: 'support' as const,
        name: c.name ?? c.nameJa,
        type: c.type,
        krDate: krOf(c.dates),
      })),
  ];
}

export function emitFuture(
  { emit, warnings }: BuildContext,
  cat: CatalogOutput,
  model: KrJpOffsetModel,
  competitions: readonly Competition[],
  courses: readonly CourseItem[],
): void {
  const futureSrc = (f: string) => optionalSource(`future/${f}`);
  const sheetBanners = S.FutureBannersFile.parse(futureSrc('banners.json'));
  const targetFix = futureSrc('banner-targets.json')?.items ?? [];
  const mappedBanners = mapSheetBanners(
    sheetBanners.items,
    mapCandidates(cat),
    targetFix,
    parseBannerName,
  );
  const mr = mappedBanners.report;
  if (mr.unmapped.length)
    warnings.push(
      `미래시 픽업 약칭 미매핑 ${mr.unmapped.length}건(sources/future/banner-targets.json에 보정): ${mr.unmapped
        .map((u) => `${u.start} ${u.nickname}`)
        .join(', ')}`,
    );
  const income = S.FutureIncomeFile.parse(futureSrc('income.json'));
  const races = buildRaceSchedule(source('race-events.json'), competitions, makeKrEstimator(model));
  const unscheduled = income.items.filter(
    (i) => isRace(i.category) && !findRace(i.category, i.dates.jpDate, races),
  );
  if (unscheduled.length)
    warnings.push(
      `대회 일정표에 없는 시트 대회 ${unscheduled.length}건(날짜가 보상일로 보인다. collect race-events로 갱신): ${unscheduled.map((i) => i.id).join(', ')}`,
    );
  const fut = buildFuture(
    {
      income,
      banners: {
        ...sheetBanners,
        meta: {
          ...sheetBanners.meta,
          notes: [
            ...(sheetBanners.meta.notes ?? []),
            `픽업 대상 매핑 ${mr.mapped}/${mr.total}(이름 ${mr.byReason.name}, 하나 남음 ${mr.byReason.only}, 보정 ${mr.byReason.manual}), 대상 아님 ${mr.excluded.length}, 미매핑 ${mr.unmapped.length}${mr.unmapped.length ? `: ${mr.unmapped.map((u) => `${u.start} ${u.nickname}`).join(', ')}` : ''}`,
          ],
        },
        items: mappedBanners.banners,
      },
      gachaRules: futureSrc('gacha-rules.json'),
      news: futureSrc('news-notices.json'),
      kr: futureSrc('kr-notices.json') ? KrNoticesFile.parse(futureSrc('kr-notices.json')) : null,
      races,
    },
    model,
    cardNames(cat.cards, cat.supports),
  );
  emit('future/income.json', S.FutureIncomeFile, fut.income);
  emit('future/banners.json', S.FutureBannersFile, fut.banners, { pretty: true });
  const youtubeSrc = futureSrc('youtube.json');
  const youtube = youtubeSrc ? YoutubeFile.parse(youtubeSrc) : null;
  const events = fillRaceCourses(fut.events.items, races, competitions, courses, youtube);
  emit(
    'future/events.json',
    S.FutureEventsFile,
    { ...fut.events, items: events },
    { pretty: true },
  );
  if (youtube)
    emit(
      'future/opinions.json',
      S.FutureOpinionsFile,
      buildOpinions(youtube, {
        events,
        races,
        banners: new Set(fut.banners.items.map((b) => b.id)),
        cards: new Set(cat.cards.map((c) => c.id)),
      }),
      { pretty: true },
    );
  emit('future/gacha-rules.json', S.GachaRulesFile, fut.gachaRules, { pretty: true });
}
