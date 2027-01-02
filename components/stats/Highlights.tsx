import type { ReactNode } from "react";
import {
  formatAt,
  formatDate,
  formatDecimal,
  formatNumber,
  type Stats,
} from "@/utils/stats";
import { WEEKDAYS } from "./Heatmap";

const indexOfMax = (list: number[]) => list.indexOf(Math.max(...list));

/** Các con số lẻ rút ra từ cùng bộ số liệu với những biểu đồ khác. */
export function Highlights({ stats }: { stats: Stats }) {
  const { totals, heatmap, utcOffset } = stats;
  const any = totals.views > 0;

  // Chỉ tính những ngày đã có đếm, trang mới chạy 3 ngày thì không chia cho 30
  const start = Math.max(stats.from, stats.since);
  const days = Math.max(1, Math.ceil((stats.to - start) / 86400));

  const byHour = heatmap[0].map((_, h) => heatmap.reduce((s, row) => s + row[h], 0));
  const byDay = heatmap.map((row) => row.reduce((s, n) => s + n, 0));
  const hour = indexOfMax(byHour);

  const long = stats.durations
    .filter((d) => d.name === "lt15m" || d.name === "gte15m")
    .reduce((s, d) => s + d.count, 0);

  let half = 0;
  for (let seen = 0; half < stats.pages.length && seen < totals.views / 2; half++) {
    seen += stats.pages[half].views;
  }

  const available = stats.subjects.reduce((s, x) => s + x.pages, 0);
  const returning = totals.visitors - totals.new;

  const items: [string, ReactNode][] = [
    ["Lượt xem trung bình mỗi ngày", any && formatDecimal(totals.views / days)],
    [
      "Lượt xem trung bình mỗi người",
      any && formatDecimal(totals.views / totals.visitors),
    ],
    [
      "Người đọc mới / quay lại",
      any && `${formatNumber(totals.new)} / ${formatNumber(returning)}`,
    ],
    ["Lượt đọc trên 5 phút", any && `${Math.round((long / totals.views) * 100)}%`],
    ["Giờ đông nhất", any && `${hour}–${hour + 1} giờ`],
    ["Thứ đông nhất", any && WEEKDAYS[indexOfMax(byDay)]],
    [
      "Một nửa lượt xem nằm ở",
      any && `${formatNumber(half)} bài đứng đầu`,
    ],
    ["Bài chưa có ai xem", `${formatNumber(available - totals.pages)} bài`],
    [
      "Ngày nhiều lượt xem nhất từ trước đến nay",
      stats.bestDay &&
        `${formatDate(stats.bestDay.at, utcOffset)} (${formatNumber(stats.bestDay.count)} lượt)`,
    ],
  ];
  if (stats.peak) {
    items.push([
      "Đông người đọc cùng lúc nhất",
      `${formatNumber(stats.peak.count)} người, lúc ${formatAt(stats.peak.at, utcOffset, { hour: "2-digit", minute: "2-digit" })} ngày ${formatDate(stats.peak.at, utcOffset)}`,
    ]);
  }

  return (
    <section className="min-w-0 rounded-xl border border-primary/10 bg-surface p-4 sm:p-5">
      <h2 className="mb-2 font-semibold text-primary">Vài con số khác</h2>
      <dl className="divide-y divide-primary/5 text-sm">
        {items.map(([name, value]) => (
          <div key={name} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-primary/60">{name}</dt>
            <dd className="text-right font-medium text-primary">{value || "–"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
