"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LuRefreshCw, LuTriangleAlert } from "react-icons/lu";
import {
  formatDate,
  formatDuration,
  formatDurationShort,
  formatNumber,
  formatTime,
  type PageKind,
  type RangeKey,
  type Stats,
  type Totals,
} from "@/utils/stats";
import { Bars } from "./Bars";
import { Card } from "./Card";
import { Segmented, Select, SmallButton } from "./controls";
import { Delta } from "./Delta";
import { Heatmap, WEEKDAYS } from "./Heatmap";
import { Highlights } from "./Highlights";
import { countBars, countTable, sum } from "./labels";
import { LivePanel } from "./LivePanel";
import { averageSeconds } from "./rankPages";
import { Ranking } from "./Ranking";
import {
  pointLabel,
  TREND_LABELS,
  TrendChart,
  type TrendMetric,
} from "./TrendChart";
import { useStats } from "./useStats";

const RANGES: { value: RangeKey; label: string }[] = [
  { value: "today", label: "Hôm nay" },
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "90d", label: "90 ngày" },
  { value: "365d", label: "1 năm" },
  { value: "all", label: "Tất cả" },
];

export type SubjectOption = { slug: string; title: string };

export function Dashboard({ subjects }: { subjects: SubjectOption[] }) {
  // Bộ lọc nằm trên URL để gửi được liên kết cho người khác
  const params = useSearchParams();
  const range = RANGES.find((r) => r.value === params.get("range"))?.value ?? "30d";
  const subject = subjects.some((s) => s.slug === params.get("subject"))
    ? (params.get("subject") ?? "")
    : "";
  const kindParam = params.get("kind");
  const kind: PageKind | "" =
    kindParam === "lesson" || kindParam === "pdf" ? kindParam : "";

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", `?${next}`);
  };

  const query = new URLSearchParams({ range });
  if (subject) query.set("subject", subject);
  if (kind) query.set("kind", kind);
  const { stats, stale, failed, retry } = useStats(query.toString());

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label="Khoảng thời gian"
          value={range}
          options={RANGES}
          onChange={(v) => setFilter("range", v)}
        />
        <Select
          label="Môn"
          value={subject}
          onChange={(v) => setFilter("subject", v)}
          className="max-w-full sm:max-w-xs"
          options={[
            { value: "", label: "Tất cả các môn" },
            ...subjects.map((s) => ({ value: s.slug, label: s.title })),
          ]}
        />
        <Select
          label="Loại"
          value={kind}
          onChange={(v) => setFilter("kind", v)}
          options={[
            { value: "", label: "Bài học và PDF" },
            { value: "lesson", label: "Bài học" },
            { value: "pdf", label: "PDF" },
          ]}
        />
      </div>

      {failed && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/15 bg-surface px-4 py-3 text-sm text-primary"
        >
          <LuTriangleAlert aria-hidden className="shrink-0 text-primary/60" />
          <span className="min-w-0 flex-1">
            Chưa nối được máy chủ thống kê, có thể máy chủ đang tắt.
            {stats &&
              ` Bên dưới là số liệu lúc ${formatTime(stats.generatedAt, stats.utcOffset)}.`}
          </span>
          <SmallButton onClick={retry}>
            <LuRefreshCw aria-hidden /> Thử lại
          </SmallButton>
        </div>
      )}

      {stats ? (
        <div
          aria-busy={stale}
          className={`space-y-5 transition-opacity ${stale ? "opacity-50" : ""}`}
        >
          <Overview stats={stats} />
        </div>
      ) : (
        !failed && (
          <p className="py-24 text-center text-primary/50">Đang tải số liệu…</p>
        )
      )}
    </div>
  );
}

function Overview({ stats }: { stats: Stats }) {
  const { totals, previous, utcOffset } = stats;
  const [trend, setTrend] = useState<TrendMetric>("views");
  const available = stats.subjects.reduce((s, x) => s + x.pages, 0);
  const from =
    stats.range === "today"
      ? "Từ 0 giờ"
      : `Từ ${formatDate(Math.max(stats.from, stats.since), utcOffset)}`;
  const subjects = stats.subjects
    .filter((s) => s.views > 0)
    .sort((a, b) => b.views - a.views);

  return (
    <>
      <p className="text-sm text-primary/60">
        {stats.since === 0
          ? "Chưa có lượt xem nào được ghi nhận."
          : `${from} đến ${formatTime(stats.generatedAt, utcOffset)} ngày ${formatDate(stats.generatedAt, utcOffset)}. Bắt đầu đếm từ ${formatDate(stats.since, utcOffset)}.`}
        {previous
          ? " Mức tăng giảm so với khoảng cùng độ dài ngay trước đó."
          : stats.range !== "all" && stats.since > 0
            ? " Chưa đủ số liệu của kỳ trước để so sánh."
            : ""}
      </p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile
          label="Lượt xem"
          value={formatNumber(totals.views)}
          now={totals}
          before={previous}
          pick={(t) => t.views}
        />
        <Tile
          label="Người đọc"
          value={formatNumber(totals.visitors)}
          now={totals}
          before={previous}
          pick={(t) => t.visitors}
        />
        <Tile
          label="Tổng thời gian đọc"
          value={formatDurationShort(totals.seconds)}
          now={totals}
          before={previous}
          pick={(t) => t.seconds}
        />
        <Tile
          label="Thời gian mỗi lượt"
          value={formatDurationShort(averageSeconds(totals))}
          now={totals}
          before={previous}
          pick={averageSeconds}
        />
        <Tile
          label="Lượt bấm"
          value={formatNumber(totals.clicks)}
          now={totals}
          before={previous}
          pick={(t) => t.clicks}
        />
        <Tile
          label="Bài có người xem"
          value={formatNumber(totals.pages)}
          extra={`trên ${formatNumber(available)} bài`}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card
          title={`${TREND_LABELS[trend]} theo thời gian`}
          className="lg:col-span-2"
          empty={totals.views === 0}
          actions={
            <Segmented
              label="Số liệu trên biểu đồ"
              value={trend}
              onChange={setTrend}
              options={(Object.keys(TREND_LABELS) as TrendMetric[]).map((m) => ({
                value: m,
                label: TREND_LABELS[m],
              }))}
            />
          }
          table={{
            head: ["Thời gian", "Lượt xem", "Người đọc", "Thời gian đọc"],
            rows: stats.series.toReversed().map((p) => ({
              key: String(p.at),
              cells: [
                pointLabel(p.at, stats.bucket, utcOffset),
                formatNumber(p.views),
                formatNumber(p.visitors),
                formatDurationShort(p.seconds),
              ],
            })),
          }}
        >
          <TrendChart
            points={stats.series}
            metric={trend}
            bucket={stats.bucket}
            offset={utcOffset}
            label={`${TREND_LABELS[trend]} theo thời gian`}
          />
        </Card>
        <LivePanel />
      </div>

      <Ranking stats={stats} />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card
          title="Xếp hạng môn học"
          note="Theo lượt xem"
          empty={subjects.length === 0}
          table={{
            head: ["Môn", "Lượt xem", "Người đọc", "Mỗi lượt", "Bài đã xem"],
            rows: subjects.map((s) => ({
              key: s.slug,
              cells: [
                s.title,
                formatNumber(s.views),
                formatNumber(s.visitors),
                formatDurationShort(s.seconds / s.views),
                `${s.viewed}/${s.pages}`,
              ],
            })),
          }}
        >
          <Bars
            labelClass="w-36 sm:w-56"
            bars={subjects.map((s) => ({
              key: s.slug,
              label: (
                <Link
                  href={`/subjects/${s.slug}`}
                  className="hover:text-secondary hover:underline"
                >
                  {s.title}
                </Link>
              ),
              value: s.views,
              text: formatNumber(s.views),
              hint: `${formatNumber(s.visitors)} người đọc, ${formatDuration(s.seconds / s.views)} mỗi lượt, ${s.viewed}/${s.pages} bài có người xem`,
            }))}
          />
        </Card>
        <Highlights stats={stats} />
      </div>

      <Card
        title="Giờ nào có nhiều lượt xem"
        note="Theo thứ trong tuần và giờ trong ngày"
        empty={totals.views === 0}
        table={{
          head: ["Giờ", ...WEEKDAYS],
          rows: Array.from({ length: 24 }, (_, h) => ({
            key: String(h),
            cells: [
              `${h}–${h + 1} giờ`,
              ...stats.heatmap.map((row) => formatNumber(row[h])),
            ],
          })),
        }}
      >
        <Heatmap rows={stats.heatmap} />
      </Card>

      <div className="grid items-start gap-5 md:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Đọc trong bao lâu"
          note="Thời gian mở bài của mỗi lượt xem"
          empty={totals.views === 0}
          table={countTable("Thời gian", stats.durations)}
        >
          <Bars bars={countBars(stats.durations)} />
        </Card>
        <Card
          title="Thiết bị"
          note="Theo lượt xem"
          empty={totals.views === 0}
          table={countTable("Thiết bị", stats.devices)}
        >
          <Bars bars={countBars(stats.devices)} />
        </Card>
        <Card
          title="Người đọc bấm gì"
          note={`${formatNumber(sum(stats.clicks))} lượt bấm`}
          empty={stats.clicks.length === 0}
          table={countTable("Loại", stats.clicks)}
        >
          <Bars bars={countBars(stats.clicks)} />
        </Card>
      </div>

      <p className="text-sm text-primary/60">
        Mở lại cùng một bài trong vòng {formatDuration(stats.cooldown)} chỉ tính
        một lượt. Thời gian đọc dừng lại khi bạn chuyển sang tab khác hoặc để
        yên quá lâu. Mỗi trình duyệt chỉ được nhận ra bằng một mã ngẫu nhiên,
        không kèm tên hay email.
      </p>
    </>
  );
}

function Tile({
  label,
  value,
  extra,
  now,
  before,
  pick,
}: {
  label: string;
  value: string;
  extra?: ReactNode;
  now?: Totals;
  before?: Totals | null;
  pick?: (t: Totals) => number;
}) {
  return (
    <div className="rounded-xl border border-primary/10 bg-surface px-4 py-3">
      <p className="text-sm text-primary/60">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-primary">{value}</p>
      {(extra || before) && (
        <p className="mt-1 min-h-5 text-sm text-primary/60">
          {extra}
          {now && before && pick && (
            <Delta now={pick(now)} before={pick(before)} />
          )}
        </p>
      )}
    </div>
  );
}
