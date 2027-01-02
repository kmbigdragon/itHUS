import type { ReactNode } from "react";
import { Signal, travel, type Trace } from "./signal";

/* Mạch điện tử làm nền: đường mạch đứng yên, vệt sáng chạy dọc mạch rồi làm nút ở cuối nháy lên,
   công thức hoặc mẩu code gắn ở nút đó sáng theo.
   Chỉ đổi transform và opacity nên GPU tự lo, điện thoại không phải vẽ lại. */

// Khung 1600 x 600, phủ kín dải nền như background-size: cover
const WIDTH = 1600;
const HEIGHT = 600;

// Cụm bên trái, cụm bên phải là hình xoay 180 độ. Điện thoại chỉ thấy cụm giữa.
const LEFT: Trace[] = [
  [
    [0, 90],
    [150, 90],
    [205, 145],
    [330, 145],
  ],
  [
    [0, 165],
    [95, 165],
    [170, 240],
    [280, 240],
    [310, 270],
    [310, 330],
  ],
  [
    [0, 300],
    [70, 300],
    [110, 340],
    [200, 340],
  ],
  [
    [0, 430],
    [140, 430],
    [200, 370],
    [245, 370],
  ],
  [
    [0, 520],
    [250, 520],
    [315, 455],
    [440, 455],
  ],
  [
    [380, 0],
    [380, 60],
    [430, 110],
    [430, 190],
  ],
];
const RIGHT = LEFT.map(
  (t): Trace => t.map(([x, y]) => [WIDTH - x, HEIGHT - y]),
);
const MIDDLE: Trace[] = [
  [
    [640, 0],
    [640, 75],
    [605, 110],
    [605, 210],
  ],
  [
    [745, 0],
    [745, 40],
    [715, 70],
  ],
  [
    [905, 0],
    [905, 60],
    [965, 120],
    [965, 180],
  ],
  [
    [690, 600],
    [690, 570],
    [640, 520],
  ],
  [
    [870, 600],
    [870, 560],
    [900, 530],
  ],
  [
    [985, 600],
    [985, 565],
    [945, 525],
  ],
];
const TRACES = [...MIDDLE, ...LEFT, ...RIGHT];

/**
 * Công thức và code gắn ở cuối vài đường mạch, khoá là vị trí trong TRACES.
 * Chỉ đặt ở chỗ trống hai bên, nhóm phone nằm cạnh nút bấm trên điện thoại.
 */
const LABELS: Record<
  number,
  {
    text: ReactNode;
    side: "left" | "right" | "top";
    code?: boolean;
    phone?: boolean;
  }
> = {
  3: {
    text: (
      <>
        ∑ 1/n<sup>2</sup>
      </>
    ),
    side: "top",
    phone: true,
  },
  5: { text: "{ }", side: "top", code: true, phone: true },
  6: { text: "O(n log n)", side: "right", code: true },
  7: { text: "∇ f(x) = 0", side: "right" },
  10: {
    text: (
      <>
        e<sup>iπ</sup> + 1 = 0
      </>
    ),
    side: "right",
  },
  12: { text: "∫ f(x) dx", side: "left" },
  13: { text: "SELECT * FROM itHUS", side: "left", code: true },
  16: { text: "P(A | B)", side: "left" },
};

const SPEED = 170; // đơn vị mỗi giây

/**
 * Mỗi mạch chạy một lượt rồi nghỉ lâu: máy tính thường có 2, 3 vệt sáng cùng lúc, điện thoại
 * khoảng 1. Các mạch trong cụm lần lượt thay nhau. Muốn thưa hơn thì tăng số giây trong cycle.
 */
const SIGNALS = TRACES.map((trace, i) => {
  const middle = i < MIDDLE.length;
  const cycle = middle ? 7.5 : 16;
  // Nhảy cóc trong cụm để hai lượt liền nhau không nằm cạnh nhau
  const turn = middle ? ((i * 5) % 6) / 6 : ((i * 5) % 12) / 12;
  const { css, end } = travel(`signal-${i}`, trace, SPEED, cycle);

  return {
    css:
      css +
      `@keyframes arrive-${i}{0%,${end.toFixed(2)}%{opacity:0;transform:scale(1)}${(end + 0.2).toFixed(2)}%{opacity:1;transform:scale(1)}${(end + 70 / cycle).toFixed(2)}%,100%{opacity:0;transform:scale(3.4)}}` +
      (LABELS[i]
        ? `@keyframes label-${i}{0%,${end.toFixed(2)}%{opacity:.4}${(end + 30 / cycle).toFixed(2)}%{opacity:1}${(end + 300 / cycle).toFixed(2)}%,100%{opacity:.4}}`
        : ""),
    cycle,
    delay: -1 - turn * cycle,
  };
});
const KEYFRAMES = SIGNALS.map((s) => s.css).join("");

type Props = {
  className?: string;
  /** Hiện công thức ở đầu mạch. Chỉ bật khi hai bên nội dung còn trống. */
  labels?: boolean;
  /** Bỏ cụm giữa, dùng khi nội dung trải rộng để mạch không chạy qua chữ */
  sides?: boolean;
};

export function Circuit({ className = "", labels = false, sides = false }: Props) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 overflow-hidden text-accent [container-type:size] ${className}`}
    >
      <style href="circuit" precedence="default">
        {KEYFRAMES}
      </style>
      <div className="circuit">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="size-full fill-none stroke-current stroke-[1.5] opacity-25"
        >
          {TRACES.map((trace, i) => {
            if (sides && i < MIDDLE.length) return null;
            const [x, y] = trace[trace.length - 1];
            return (
              <g key={i}>
                <path d={`M${trace.join("L")}`} />
                <circle cx={x} cy={y} r={4.5} />
              </g>
            );
          })}
        </svg>
        {TRACES.map((trace, i) => {
          if (sides && i < MIDDLE.length) return null;
          const { cycle, delay } = SIGNALS[i];
          const [x, y] = trace[trace.length - 1];
          const label = labels ? LABELS[i] : undefined;
          return (
            <div key={i} className={i < MIDDLE.length ? "" : "max-md:hidden"}>
              <Signal name={`signal-${i}`} cycle={cycle} delay={delay} />
              <span
                className="signal-arrive loop"
                style={{
                  left: `calc(${x} * var(--u))`,
                  top: `calc(${y} * var(--u))`,
                  animationName: `arrive-${i}`,
                  animationDuration: `${cycle.toFixed(2)}s`,
                  animationDelay: `${delay.toFixed(2)}s`,
                }}
              />
              {label && (
                <span
                  className={`circuit-label loop ${label.code ? "font-mono text-[0.8rem]" : "font-serif text-[1.05rem] italic"} ${label.phone ? "md:hidden" : ""}`}
                  data-side={label.side}
                  style={{
                    left: `calc(${x} * var(--u))`,
                    top: `calc(${y} * var(--u))`,
                    animationName: `label-${i}`,
                    animationDuration: `${cycle.toFixed(2)}s`,
                    animationDelay: `${delay.toFixed(2)}s`,
                  }}
                >
                  {label.text}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
