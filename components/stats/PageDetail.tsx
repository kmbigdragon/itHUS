"use client";

import {
  formatDate,
  formatDuration,
  formatNumber,
  type PageStat,
  type RangeKey,
} from "@/utils/stats";
import { Bars } from "./Bars";
import { countBars } from "./labels";
import { averageSeconds } from "./rankPages";
import { TrendChart } from "./TrendChart";
import { useStats } from "./useStats";

/** Phần mở rộng dưới một dòng xếp hạng: diễn biến và cách đọc của riêng bài đó. */
export function PageDetail({ page, range }: { page: PageStat; range: RangeKey }) {
  const { stats, failed } = useStats(
    new URLSearchParams({ range, path: page.path }).toString(),
  );

  if (!stats) {
    return (
      <p className="px-4 py-10 text-center text-sm text-primary/50">
        {failed ? "Chưa tải được chi tiết của bài này." : "Đang tải…"}
      </p>
    );
  }

  const facts = [
    ["Lượt xem", formatNumber(stats.totals.views)],
    ["Người đọc", formatNumber(stats.totals.visitors)],
    ["Thời gian mỗi lượt", formatDuration(averageSeconds(stats.totals))],
    ["Từ trước đến nay", `${formatNumber(page.total)} lượt`],
    [
      "Ngày nhiều lượt nhất",
      stats.bestDay
        ? `${formatDate(stats.bestDay.at, stats.utcOffset)} (${formatNumber(stats.bestDay.count)})`
        : "–",
    ],
  ];

  return (
    <div className="space-y-5 bg-accent/5 p-4 sm:p-5">
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt className="text-xs text-primary/60">{name}</dt>
            <dd className="font-medium text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-medium text-primary/80">
            Lượt xem theo thời gian
          </h3>
          <TrendChart
            points={stats.series}
            metric="views"
            bucket={stats.bucket}
            offset={stats.utcOffset}
            label={`Lượt xem của bài ${page.title}`}
          />
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-medium text-primary/80">
            Đọc trong bao lâu
          </h3>
          <Bars bars={countBars(stats.durations)} />
        </div>
      </div>
    </div>
  );
}
