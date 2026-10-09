import { useFormatter, useTranslations } from 'next-intl';

import type { DailyStat } from './queries';

/** Views per day as bars, drawn on the server; each bar names its day and count. */
export function DailyChart({ daily }: { daily: DailyStat[] }) {
  const t = useTranslations('Stats');
  const format = useFormatter();
  const max = Math.max(1, ...daily.map((day) => day.views));
  const width = 8;
  const gap = daily.length > 120 ? 1 : 2;
  const height = 120;
  const day = (iso: string) =>
    format.dateTime(new Date(`${iso}T00:00:00Z`), { day: 'numeric', month: 'short' });
  const total = daily.reduce((sum, entry) => sum + entry.views, 0);

  return (
    <figure>
      <svg
        viewBox={`0 0 ${daily.length * (width + gap)} ${height}`}
        preserveAspectRatio="none"
        className="h-32 w-full"
        role="img"
        aria-label={t('chartLabel', { count: total, days: daily.length })}
      >
        {daily.map((entry, index) => {
          const barHeight = entry.views === 0 ? 1 : Math.max(3, (entry.views / max) * height);
          return (
            <rect
              key={entry.day}
              x={index * (width + gap)}
              y={height - barHeight}
              width={width}
              height={barHeight}
              rx={1.5}
              className={entry.views === 0 ? 'fill-line' : 'fill-accent'}
            >
              <title>{t('barTitle', { day: day(entry.day), count: entry.views })}</title>
            </rect>
          );
        })}
      </svg>
      {daily.length > 0 && (
        <figcaption className="mt-1 flex justify-between text-xs text-muted">
          <span>{day(daily[0]!.day)}</span>
          <span>{t('peak', { count: max === 1 && total === 0 ? 0 : max })}</span>
          <span>{day(daily[daily.length - 1]!.day)}</span>
        </figcaption>
      )}
    </figure>
  );
}
