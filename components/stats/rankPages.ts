import {
  formatDate,
  formatDurationShort,
  formatNumber,
  type Metrics,
  type PageStat,
  type Stats,
} from "@/utils/stats";

export type RankMetric =
  | "views"
  | "visitors"
  | "seconds"
  | "average"
  | "clicks"
  | "growth";

export const RANK_METRICS: Record<
  RankMetric,
  { label: string; format: (n: number) => string }
> = {
  views: { label: "Lượt xem", format: formatNumber },
  visitors: { label: "Người đọc", format: formatNumber },
  seconds: { label: "Tổng thời gian đọc", format: formatDurationShort },
  average: { label: "Thời gian mỗi lượt", format: formatDurationShort },
  clicks: { label: "Lượt bấm", format: formatNumber },
  growth: { label: "Lượt xem tăng thêm", format: (n) => `+${formatNumber(n)}` },
};

export type RankedPage = PageStat & {
  rank: number;
  /** Số bậc tăng (dương) hoặc giảm (âm) so với kỳ trước; null là kỳ trước chưa có hạng */
  moved: number | null;
  value: number;
};

export const averageSeconds = (m: Metrics) =>
  m.views ? m.seconds / m.views : 0;

function valueOf(m: Metrics, metric: Exclude<RankMetric, "growth">) {
  return metric === "average" ? averageSeconds(m) : m[metric];
}

/** Xếp hạng theo một tiêu chí. Bài có giá trị 0 không được xếp. */
export function rankPages(pages: PageStat[], metric: RankMetric): RankedPage[] {
  const measured = pages.map((p) => ({
    ...p,
    value:
      metric === "growth"
        ? p.previous
          ? p.views - p.previous.views
          : 0
        : valueOf(p, metric),
  }));
  const ranked = measured
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value || b.views - a.views || b.total - a.total);

  const before = new Map<string, number>();
  if (metric !== "growth") {
    pages
      .flatMap((p) =>
        p.previous ? [{ path: p.path, value: valueOf(p.previous, metric) }] : [],
      )
      .filter((p) => p.value > 0)
      .sort((a, b) => b.value - a.value)
      .forEach((p, i) => before.set(p.path, i + 1));
  }

  return ranked.map((p, i) => {
    const old = before.get(p.path);
    return { ...p, rank: i + 1, moved: old === undefined ? null : old - (i + 1) };
  });
}

/** Bỏ dấu, chữ thường: gõ "hoi quy" vẫn tìm ra "Hồi quy". */
export function plain(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

/** Tải bảng xếp hạng về dạng CSV. BOM ở đầu để Excel đọc đúng tiếng Việt. */
export function downloadCsv(pages: RankedPage[], stats: Stats) {
  const head = [
    "Hạng",
    "Bài",
    "Thuộc",
    "Loại",
    "Lượt xem",
    "Lượt xem kỳ trước",
    "Người đọc",
    "Tổng giây đọc",
    "Giây đọc mỗi lượt",
    "Lượt bấm",
    "Tổng lượt xem từ trước đến nay",
    "Đường dẫn",
  ];
  const rows = pages.map((p) => [
    p.rank,
    p.title,
    p.context,
    p.kind === "pdf" ? "PDF" : "Bài học",
    p.views,
    p.previous?.views ?? "",
    p.visitors,
    p.seconds,
    Math.round(averageSeconds(p)),
    p.clicks,
    p.total,
    location.origin + p.path,
  ]);
  const text = [head, ...rows]
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");

  const url = URL.createObjectURL(
    new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  const day = formatDate(stats.generatedAt, stats.utcOffset).replace(/\//g, "-");
  link.href = url;
  link.download = `ithus-xep-hang-${stats.range}-${day}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
