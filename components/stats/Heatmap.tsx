"use client";

import { Fragment, useState } from "react";
import { formatNumber } from "@/utils/stats";

export const WEEKDAYS = [
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
  "Chủ nhật",
];
const SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

// Một màu, càng đậm càng nhiều. Ô không có lượt xem dùng màu xám gần nền.
const RAMP = ["#c9e9e4", "#93d0c8", "#57b3a9", "#009688", "#006f66", "#004a47"];
const NONE = "#f0f4f3";

/** Lượt xem theo thứ trong tuần (hàng) và giờ trong ngày (cột). */
export function Heatmap({ rows }: { rows: number[][] }) {
  const [cell, setCell] = useState<{ d: number; h: number } | null>(null);
  const max = Math.max(1, ...rows.flat());
  const color = (n: number) =>
    n === 0 ? NONE : RAMP[Math.min(RAMP.length, Math.ceil((n / max) * RAMP.length)) - 1];

  return (
    <div>
      <div
        className="relative grid grid-cols-[2rem_repeat(24,minmax(0,1fr))] gap-0.5 text-xs text-primary/60"
        onPointerLeave={() => setCell(null)}
        role="img"
        aria-label="Lượt xem theo thứ và giờ. Bấm Bảng số để xem từng con số."
      >
        {rows.map((row, d) => (
          <Fragment key={d}>
            <span className="flex items-center">{SHORT[d]}</span>
            {row.map((n, h) => (
              <span
                key={h}
                onPointerEnter={() => setCell({ d, h })}
                className={`h-6 rounded-sm sm:h-7 ${cell?.d === d && cell.h === h ? "outline-2 outline-primary" : ""}`}
                style={{ backgroundColor: color(n) }}
              />
            ))}
          </Fragment>
        ))}
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="pt-1 text-center whitespace-nowrap tabular-nums">
            {h % 6 === 0 || h === 23 ? h : ""}
          </span>
        ))}

        {cell && (
          <div
            className="pointer-events-none absolute z-10 w-max rounded-lg border border-primary/10 bg-white px-3 py-2 text-sm shadow-lg"
            style={{
              // Hàng dưới thì hiện phía trên ô và ngược lại, để không che ô đang xem
              ...(cell.d < 3
                ? { top: `calc((100% - 1.25rem) * ${(cell.d + 1) / 7} + 4px)` }
                : { bottom: `calc(100% - (100% - 1.25rem) * ${cell.d / 7} + 4px)` }),
              ...(cell.h < 12
                ? { left: `calc(2rem + (100% - 2rem) * ${cell.h / 24})` }
                : { right: `calc((100% - 2rem) * ${(23 - cell.h) / 24})` }),
            }}
          >
            <p className="font-semibold text-primary">
              {formatNumber(rows[cell.d][cell.h])} lượt xem
            </p>
            <p className="text-primary/60">
              {WEEKDAYS[cell.d]}, {cell.h}–{cell.h + 1} giờ
            </p>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-primary/60">
        <span>0</span>
        {[NONE, ...RAMP].map((c) => (
          <span
            key={c}
            aria-hidden
            className="h-3 w-5 rounded-sm"
            style={{ backgroundColor: c }}
          />
        ))}
        <span>{formatNumber(max)} lượt</span>
      </div>
    </div>
  );
}
