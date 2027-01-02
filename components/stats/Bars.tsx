import type { ReactNode } from "react";

export type Bar = {
  key: string;
  label: ReactNode;
  value: number;
  /** Con số ghi ở đầu thanh */
  text: string;
  /** Hiện khi rê chuột */
  hint?: string;
};

/** Biểu đồ thanh ngang. Mọi thanh cùng một màu vì độ dài đã nói lên độ lớn. */
export function Bars({
  bars,
  labelClass = "w-28 sm:w-36",
}: {
  bars: Bar[];
  labelClass?: string;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul className="space-y-1">
      {bars.map((b) => (
        <li
          key={b.key}
          className="group relative flex items-center gap-3 rounded-md px-1 py-1 text-sm hover:bg-accent/10"
        >
          <span className={`shrink-0 text-primary/80 ${labelClass}`}>
            {b.label}
          </span>
          <BarTrack ratio={b.value / max} text={b.text} />
          {b.hint && <BarHint>{b.hint}</BarHint>}
        </li>
      ))}
    </ul>
  );
}

/** Chú thích khi rê chuột lên một thanh. Phần tử cha cần có class "group relative". */
export function BarHint({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute right-0 bottom-full z-10 w-max max-w-full rounded-lg border border-primary/10 bg-surface px-3 py-1.5 text-sm text-primary opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
      {children}
    </span>
  );
}

/** Thanh và con số ở đầu thanh. Chừa sẵn chỗ cho con số để nó không bao giờ bị cắt. */
export function BarTrack({ ratio, text }: { ratio: number; text: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span
        aria-hidden
        className="h-3.5 shrink-0 rounded-r bg-chart transition-[width] duration-300 group-hover:brightness-90 motion-reduce:transition-none"
        style={{
          width: `calc((100% - 5.5rem) * ${ratio})`,
          minWidth: ratio > 0 ? 2 : 0,
        }}
      />
      <span className="whitespace-nowrap text-primary tabular-nums">{text}</span>
    </span>
  );
}
