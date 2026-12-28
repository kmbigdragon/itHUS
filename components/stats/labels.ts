import { formatNumber, type Count } from "@/utils/stats";
import type { Bar } from "./Bars";
import type { Table } from "./Card";

/** Tên hiển thị cho các mã mà máy chủ trả về. */
const NAMES: Record<string, string> = {
  // thời gian đọc mỗi lượt
  lt30s: "Dưới 30 giây",
  lt2m: "30 giây – 2 phút",
  lt5m: "2 – 5 phút",
  lt15m: "5 – 15 phút",
  gte15m: "Trên 15 phút",
  // thiết bị
  desktop: "Máy tính",
  tablet: "Máy tính bảng",
  mobile: "Điện thoại",
  "": "Không rõ",
  // lượt bấm
  copy: "Chép code",
  open: "Mở PDF ở tab mới",
  download: "Tải PDF",
  link: "Liên kết ngoài",
};

const share = (n: number, total: number) =>
  `${Math.round((n / Math.max(1, total)) * 100)}%`;

export const sum = (list: Count[]) => list.reduce((s, c) => s + c.count, 0);

export function countBars(list: Count[]): Bar[] {
  const total = sum(list);
  return list.map((c) => ({
    key: c.name,
    label: NAMES[c.name] ?? c.name,
    value: c.count,
    text: share(c.count, total),
    hint: `${formatNumber(c.count)} lượt`,
  }));
}

export function countTable(head: string, list: Count[]): Table {
  const total = sum(list);
  return {
    head: [head, "Số lượt", "Tỉ lệ"],
    rows: list.map((c) => ({
      key: c.name,
      cells: [
        NAMES[c.name] ?? c.name,
        formatNumber(c.count),
        share(c.count, total),
      ],
    })),
  };
}
