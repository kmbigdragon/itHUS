"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import {
  LuChevronDown,
  LuDownload,
  LuFileDown,
  LuFileText,
  LuSearch,
} from "react-icons/lu";
import {
  formatDurationShort,
  formatNumber,
  type Stats,
} from "@/utils/stats";
import { BarHint, BarTrack } from "./Bars";
import { Segmented, Select, SmallButton } from "./controls";
import { Delta, RankMove } from "./Delta";
import { PageDetail } from "./PageDetail";
import {
  averageSeconds,
  downloadCsv,
  plain,
  RANK_METRICS,
  rankPages,
  type RankedPage,
  type RankMetric,
} from "./rankPages";

type View = "both" | "chart" | "list";
type Limit = "10" | "20" | "50" | "all";
type Order = "high" | "low";

const LIMITS: Limit[] = ["10", "20", "50", "all"];

export function Ranking({ stats }: { stats: Stats }) {
  const [metricChoice, setMetric] = useState<RankMetric>("views");
  const [order, setOrder] = useState<Order>("high");
  const [limit, setLimit] = useState<Limit>("10");
  const [view, setView] = useState<View>("both");
  const [search, setSearch] = useState("");

  // Kỳ này không so được với kỳ trước thì tiêu chí "tăng thêm" không có nghĩa
  const metric =
    metricChoice === "growth" && !stats.previous ? "views" : metricChoice;

  const ranked = rankPages(stats.pages, metric);
  const words = plain(search).split(/\s+/).filter(Boolean);
  const found = ranked.filter((p) => {
    const text = plain(`${p.title} ${p.context}`);
    return words.every((w) => text.includes(w));
  });
  if (order === "low") found.reverse();
  const shown = limit === "all" ? found : found.slice(0, Number(limit));
  const { label } = RANK_METRICS[metric];

  return (
    <section className="rounded-xl border border-primary/10 bg-surface p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-primary">Xếp hạng bài giảng</h2>
          <p className="mt-0.5 text-sm text-primary/60">
            Theo {label.toLowerCase()}, {formatNumber(ranked.length)} bài được
            xếp hạng
          </p>
        </div>
        <SmallButton onClick={() => downloadCsv(found, stats)}>
          <LuDownload aria-hidden /> Tải CSV
        </SmallButton>
      </header>

      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Select
          label="Xếp theo"
          value={metric}
          onChange={setMetric}
          options={(Object.keys(RANK_METRICS) as RankMetric[]).map((m) => ({
            value: m,
            label: RANK_METRICS[m].label,
            disabled: m === "growth" && !stats.previous,
          }))}
        />
        <Select
          label="Thứ tự"
          value={order}
          onChange={setOrder}
          options={[
            { value: "high", label: "Cao nhất trước" },
            { value: "low", label: "Thấp nhất trước" },
          ]}
        />
        <Select
          label="Hiện"
          value={limit}
          onChange={setLimit}
          options={LIMITS.map((l) => ({
            value: l,
            label: l === "all" ? "Tất cả" : `${l} bài`,
          }))}
        />
        <Segmented
          label="Cách hiển thị"
          value={view}
          onChange={setView}
          options={[
            { value: "both", label: "Cả hai" },
            { value: "chart", label: "Biểu đồ" },
            { value: "list", label: "Danh sách" },
          ]}
        />
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Tìm bài trong bảng xếp hạng</span>
          <LuSearch
            aria-hidden
            className="absolute top-1/2 left-3 -translate-y-1/2 text-primary/40"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm bài hoặc môn"
            className="w-full rounded-lg border border-primary/15 bg-surface py-2 pr-3 pl-9 text-sm text-primary placeholder:text-primary/40 hover:border-accent"
          />
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-primary/50">
          {ranked.length === 0
            ? "Chưa có số liệu trong khoảng này."
            : "Không có bài nào khớp."}
        </p>
      ) : (
        <div className="space-y-8">
          {view !== "list" && <RankChart pages={shown} metric={metric} />}
          {view !== "chart" && (
            <RankTable
              pages={shown}
              metric={metric}
              onMetric={setMetric}
              stats={stats}
            />
          )}
        </div>
      )}
    </section>
  );
}

function PageName({ page }: { page: RankedPage }) {
  const Icon = page.kind === "pdf" ? LuFileDown : LuFileText;
  return (
    <span className="flex min-w-0 items-start gap-2">
      <Icon aria-hidden className="mt-0.5 shrink-0 text-primary/40" />
      <span className="min-w-0">
        {page.removed ? (
          <span className="text-primary/60">{page.title} (đã gỡ)</span>
        ) : (
          <Link
            href={page.path}
            className="font-medium text-primary hover:text-secondary hover:underline"
          >
            {page.title}
          </Link>
        )}
        <span className="block text-xs text-primary/50">{page.context}</span>
      </span>
    </span>
  );
}

/* =========================
   BIỂU ĐỒ
========================= */
function RankChart({
  pages,
  metric,
}: {
  pages: RankedPage[];
  metric: RankMetric;
}) {
  const { label, format } = RANK_METRICS[metric];
  const max = Math.max(...pages.map((p) => p.value));
  return (
    <ol aria-label={`Biểu đồ xếp hạng theo ${label.toLowerCase()}`} className="space-y-1">
      {pages.map((p) => (
        <li
          key={p.path}
          className="group relative grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-md px-1 py-1.5 text-sm hover:bg-accent/10 md:grid-cols-[1.75rem_minmax(0,22rem)_minmax(0,1fr)] md:gap-x-4"
        >
          <span className="text-right text-primary/50 tabular-nums">
            {p.rank}
          </span>
          <PageName page={p} />
          <span className="col-start-2 md:col-start-3">
            <BarTrack ratio={p.value / max} text={format(p.value)} />
          </span>
          <BarHint>
            {formatNumber(p.views)} lượt xem, {formatNumber(p.visitors)} người
            đọc, {formatDurationShort(averageSeconds(p))} mỗi lượt
          </BarHint>
        </li>
      ))}
    </ol>
  );
}

/* =========================
   DANH SÁCH
========================= */
const COLUMNS: { metric: RankMetric; label: string; className?: string }[] = [
  { metric: "views", label: "Lượt xem" },
  { metric: "visitors", label: "Người đọc", className: "hidden sm:table-cell" },
  { metric: "seconds", label: "Tổng thời gian", className: "hidden md:table-cell" },
  { metric: "average", label: "Mỗi lượt", className: "hidden sm:table-cell" },
  { metric: "clicks", label: "Lượt bấm", className: "hidden lg:table-cell" },
];

function RankTable({
  pages,
  metric,
  onMetric,
  stats,
}: {
  pages: RankedPage[];
  metric: RankMetric;
  onMetric: (metric: RankMetric) => void;
  stats: Stats;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const compare = stats.previous !== null;
  // Tiêu chí đang xếp phải luôn thấy được, kể cả trên điện thoại
  const visible = (c: (typeof COLUMNS)[number]) =>
    c.metric === metric ? "" : (c.className ?? "");
  const compareClass = metric === "growth" ? "" : "hidden md:table-cell";

  return (
    <table className="w-full text-sm" aria-label="Danh sách xếp hạng">
      <thead>
        <tr className="border-b border-primary/15 text-primary/60">
          <th scope="col" className="w-10 py-2 pr-2 text-right font-medium">
            Hạng
          </th>
          <th scope="col" className="py-2 pl-2 text-left font-medium">
            Bài
          </th>
          {COLUMNS.map((c) => (
            <th
              key={c.metric}
              scope="col"
              aria-sort={c.metric === metric ? "descending" : undefined}
              className={`py-2 pl-4 text-right font-medium ${visible(c)}`}
            >
              <button
                type="button"
                onClick={() => onMetric(c.metric)}
                className={`cursor-pointer hover:text-secondary hover:underline ${c.metric === metric ? "font-semibold text-primary" : ""}`}
              >
                {c.label}
              </button>
            </th>
          ))}
          {compare && (
            <th
              scope="col"
              className={`py-2 pl-4 text-right font-medium ${compareClass}`}
            >
              So với kỳ trước
            </th>
          )}
          <th
            scope="col"
            className="hidden py-2 pl-4 text-right font-medium lg:table-cell"
          >
            Từ trước đến nay
          </th>
          <th scope="col" className="w-9">
            <span className="sr-only">Chi tiết</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {pages.map((p) => (
          <Fragment key={p.path}>
            <tr className="border-b border-primary/5 align-top">
              <td className="py-2.5 pr-2 text-right">
                <span className="block font-medium text-primary tabular-nums">
                  {p.rank}
                </span>
                {compare && metric !== "growth" && <RankMove moved={p.moved} />}
              </td>
              <td className="py-2.5 pl-2">
                <PageName page={p} />
              </td>
              {COLUMNS.map((c) => (
                <td
                  key={c.metric}
                  className={`py-2.5 pl-4 text-right whitespace-nowrap tabular-nums ${c.metric === metric ? "font-medium text-primary" : "text-primary/80"} ${visible(c)}`}
                >
                  {RANK_METRICS[c.metric].format(
                    c.metric === "average"
                      ? averageSeconds(p)
                      : p[c.metric as "views"],
                  )}
                </td>
              ))}
              {compare && (
                <td
                  className={`py-2.5 pl-4 text-right whitespace-nowrap ${compareClass}`}
                >
                  <Delta now={p.views} before={p.previous?.views ?? 0} />
                </td>
              )}
              <td className="hidden py-2.5 pl-4 text-right text-primary/80 tabular-nums lg:table-cell">
                {formatNumber(p.total)}
              </td>
              <td className="py-1.5 pl-1 text-right">
                <button
                  type="button"
                  aria-expanded={open === p.path}
                  aria-label={`Chi tiết bài ${p.title}`}
                  onClick={() => setOpen(open === p.path ? null : p.path)}
                  className="cursor-pointer rounded-lg p-2 text-primary/50 hover:bg-accent/15 hover:text-primary"
                >
                  <LuChevronDown
                    aria-hidden
                    className={`transition-transform ${open === p.path ? "rotate-180" : ""}`}
                  />
                </button>
              </td>
            </tr>
            {open === p.path && (
              <tr className="border-b border-primary/5">
                <td colSpan={COLUMNS.length + 5} className="p-0">
                  <PageDetail page={p} range={stats.range} />
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
