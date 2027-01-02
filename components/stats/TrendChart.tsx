"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatAt,
  formatDayMonth,
  formatDuration,
  formatNumber,
  type Bucket,
  type Point,
} from "@/utils/stats";

export type TrendMetric = "views" | "visitors" | "seconds";

export const TREND_LABELS: Record<TrendMetric, string> = {
  views: "Lượt xem",
  visitors: "Người đọc",
  seconds: "Thời gian đọc",
};

const HEIGHT = 240;
const TOP = 12;
const RIGHT = 18;
const BOTTOM = 28;

/** Bề rộng thật của khung, để chữ trong SVG không bị co giãn theo màn hình. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Thời gian đọc hiện theo giây, phút hoặc giờ tùy độ lớn. */
function axisUnit(metric: TrendMetric, max: number) {
  if (metric !== "seconds") return { size: 1, suffix: "" };
  if (max >= 7200) return { size: 3600, suffix: " giờ" };
  if (max >= 120) return { size: 60, suffix: " phút" };
  return { size: 1, suffix: " giây" };
}

/** Khoảng chia tròn số (1, 2, 5, 10, 20...) cho khoảng 4 vạch. */
function niceStep(max: number) {
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  const step = [1, 2, 5, 10].find((m) => m * power >= rough) ?? 10;
  return step * power;
}

export function pointLabel(at: number, bucket: Bucket, offset: number) {
  const day = formatDayMonth(at, offset);
  switch (bucket) {
    case "hour": {
      const hour = new Date((at + offset) * 1000).getUTCHours();
      return `${hour}–${hour + 1} giờ`;
    }
    case "day":
      return `${formatAt(at, offset, { weekday: "long" })}, ${day}`;
    case "week":
      return `Tuần từ ${day}`;
    default:
      return formatAt(at, offset, { month: "long", year: "numeric" });
  }
}

function tickLabel(at: number, bucket: Bucket, offset: number) {
  if (bucket === "hour") {
    return `${new Date((at + offset) * 1000).getUTCHours()}h`;
  }
  return bucket === "month"
    ? formatAt(at, offset, { month: "numeric", year: "numeric" })
    : formatDayMonth(at, offset);
}

export function TrendChart({
  points,
  metric,
  bucket,
  offset,
  label,
}: {
  points: Point[];
  metric: TrendMetric;
  bucket: Bucket;
  offset: number;
  label: string;
}) {
  const [box, width] = useWidth();
  const [picked, setPicked] = useState<number | null>(null);

  const max = Math.max(0, ...points.map((p) => p[metric]));
  const unit = axisUnit(metric, max);
  const step = niceStep(max / unit.size);
  const top = Math.max(step, Math.ceil(max / unit.size / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => {
    const n = i * step;
    return { n, text: formatNumber(n) + (n > 0 ? unit.suffix : "") };
  });

  const left = Math.max(...ticks.map((t) => t.text.length)) * 7 + 12;
  const plotWidth = Math.max(0, width - left - RIGHT);
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const x = (i: number) =>
    left +
    (points.length > 1 ? (i / (points.length - 1)) * plotWidth : plotWidth / 2);
  const y = (value: number) =>
    TOP + plotHeight * (1 - value / unit.size / top);

  const line = points.map((p, i) => `${x(i)},${y(p[metric])}`).join(" L");
  const every = Math.max(1, Math.ceil(points.length / (plotWidth / 58)));

  // Đổi khoảng thời gian có thể làm số mốc ít đi, nên không tin thẳng chỉ số cũ
  const index = picked !== null && picked < points.length ? picked : null;
  const point = index === null ? null : points[index];

  const pick = (clientX: number, rect: DOMRect) => {
    const ratio = plotWidth ? (clientX - rect.left - left) / plotWidth : 0;
    setPicked(
      Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))),
    );
  };

  return (
    <div ref={box} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`${label}. Dùng phím mũi tên trái, phải để xem từng mốc.`}
          className="block touch-pan-y rounded"
          onPointerMove={(e) =>
            pick(e.clientX, e.currentTarget.getBoundingClientRect())
          }
          onPointerDown={(e) =>
            pick(e.clientX, e.currentTarget.getBoundingClientRect())
          }
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setPicked(null);
          }}
          onBlur={() => setPicked(null)}
          onKeyDown={(e) => {
            const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (!move) return;
            e.preventDefault();
            setPicked(
              Math.min(
                points.length - 1,
                Math.max(0, (index ?? points.length) + move),
              ),
            );
          }}
        >
          {ticks.map((t) => {
            const ty = y(t.n * unit.size);
            return (
              <g key={t.n}>
                <line
                  x1={left}
                  x2={width - RIGHT}
                  y1={ty}
                  y2={ty}
                  className={t.n === 0 ? "stroke-primary/25" : "stroke-primary/10"}
                />
                <text
                  x={left - 8}
                  y={ty}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-primary/60 text-xs tabular-nums"
                >
                  {t.text}
                </text>
              </g>
            );
          })}

          {points.map(
            (p, i) =>
              // Tính lùi từ mốc cuối để mốc mới nhất luôn có nhãn
              (points.length - 1 - i) % every === 0 && (
                <text
                  key={p.at}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  className="fill-primary/60 text-xs tabular-nums"
                >
                  {tickLabel(p.at, bucket, offset)}
                </text>
              ),
          )}

          {points.length > 1 && (
            <>
              <path
                d={`M${x(0)},${y(0)} L${line} L${x(points.length - 1)},${y(0)} Z`}
                className="fill-chart/10"
              />
              <path
                d={`M${line}`}
                className="fill-none stroke-chart stroke-2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {index !== null && (
            <line
              x1={x(index)}
              x2={x(index)}
              y1={TOP}
              y2={HEIGHT - BOTTOM}
              className="stroke-primary/30"
            />
          )}
          <circle
            cx={x(index ?? points.length - 1)}
            cy={y(points[index ?? points.length - 1]?.[metric] ?? 0)}
            r={4.5}
            className="fill-chart stroke-surface stroke-2"
          />
        </svg>
      )}

      {point && index !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-max rounded-lg border border-primary/10 bg-surface px-3 py-2 text-sm shadow-lg"
          style={
            x(index) > width / 2
              ? { right: width - x(index) + 10 }
              : { left: x(index) + 10 }
          }
        >
          <p className="mb-1 text-primary/60">
            {pointLabel(point.at, bucket, offset)}
            {index === points.length - 1 && " (chưa hết)"}
          </p>
          {(Object.keys(TREND_LABELS) as TrendMetric[]).map((m) => (
            <p key={m} className="flex items-baseline justify-between gap-4">
              <span className="text-primary/60">{TREND_LABELS[m]}</span>
              <span
                className={m === metric ? "font-semibold text-primary" : "text-primary/80"}
              >
                {m === "seconds" ? formatDuration(point[m]) : formatNumber(point[m])}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
