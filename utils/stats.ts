/**
 * Phần dùng chung cho lượt xem và trang /stats.
 * Số liệu lấy từ máy chủ trong thư mục server/.
 */

/**
 * Địa chỉ máy chủ thống kê, ví dụ https://ithus-live.bigdragon.info.vn.
 * Không khai báo NEXT_PUBLIC_STATS_URL thì mọi phần thống kê tự ẩn.
 */
export const STATS_URL = (process.env.NEXT_PUBLIC_STATS_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

export type PageKind = "lesson" | "pdf";
export type RangeKey = "today" | "7d" | "30d" | "90d" | "365d" | "all";
export type Bucket = "hour" | "day" | "week" | "month";

/* =========================
   DỮ LIỆU TỪ /api/stats
   Khớp với các struct trong server/stats.go
========================= */
export type Metrics = {
  views: number;
  visitors: number;
  seconds: number;
  clicks: number;
};

export type Totals = Metrics & { new: number; pages: number };

export type Point = {
  at: number;
  views: number;
  visitors: number;
  seconds: number;
};

export type PageStat = Metrics & {
  path: string;
  title: string;
  context: string;
  subject: string;
  kind: PageKind;
  removed?: boolean;
  total: number;
  lastAt: number;
  previous?: Metrics;
};

export type SubjectStat = {
  slug: string;
  title: string;
  pages: number;
  viewed: number;
  views: number;
  visitors: number;
  seconds: number;
};

export type Count = { name: string; count: number };
export type DayRecord = { at: number; count: number };

export type Stats = {
  generatedAt: number;
  since: number;
  range: RangeKey;
  from: number;
  to: number;
  days: number;
  bucket: Bucket;
  utcOffset: number;
  cooldown: number;
  totals: Totals;
  previous: Totals | null;
  series: Point[];
  pages: PageStat[];
  subjects: SubjectStat[];
  heatmap: number[][];
  devices: Count[];
  clicks: Count[];
  durations: Count[];
  bestDay: DayRecord | null;
  peak: DayRecord | null;
  catalog: { lessons: number; pdfs: number };
};

/* =========================
   ĐỊNH DẠNG
========================= */
const numberFormat = new Intl.NumberFormat("vi-VN");

/** 1234 -> "1.234" */
export function formatNumber(n: number) {
  return numberFormat.format(Math.round(n));
}

/** Tối đa một chữ số lẻ: 2.345 -> "2,3" */
export function formatDecimal(n: number) {
  return n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
}

function splitSeconds(total: number) {
  const s = Math.round(total);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
}

/** 252 -> "4 phút 12 giây" */
export function formatDuration(seconds: number) {
  const [h, m, s] = splitSeconds(seconds);
  const parts =
    h > 0
      ? [`${formatNumber(h)} giờ`, m && `${m} phút`]
      : m > 0
        ? [`${m} phút`, s && `${s} giây`]
        : [`${s} giây`];
  return parts.filter(Boolean).join(" ");
}

/** Dạng ngắn cho bảng: 252 -> "4p 12s" */
export function formatDurationShort(seconds: number) {
  const [h, m, s] = splitSeconds(seconds);
  if (h > 0) return m ? `${formatNumber(h)}h ${m}p` : `${formatNumber(h)}h`;
  if (m > 0) return s ? `${m}p ${s}s` : `${m}p`;
  return `${s}s`;
}

/**
 * Định dạng một mốc thời gian theo múi giờ của máy chủ, để ngày trên biểu đồ
 * luôn khớp với cách máy chủ chia ngày.
 */
export function formatAt(
  at: number,
  utcOffset: number,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat("vi-VN", {
    ...options,
    timeZone: "UTC",
  }).format((at + utcOffset) * 1000);
}

export function formatDate(at: number, utcOffset: number) {
  return formatAt(at, utcOffset, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Ngày và tháng: "28/12". Tự ghép vì trình duyệt viết dạng này là "28-12". */
export function formatDayMonth(at: number, utcOffset: number) {
  return formatDate(at, utcOffset).slice(0, 5);
}

export function formatTime(at: number, utcOffset: number) {
  return formatAt(at, utcOffset, { hour: "2-digit", minute: "2-digit" });
}
