"use client";

import { useEffect, useRef } from "react";

/** Khung lệnh tự gõ từng dòng khi cuộn tới. "#" là chú thích, "$" là lệnh. */
export function Terminal({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (el.dataset.typing) el.dataset.typing = "run";
          observer.disconnect();
        } else {
          // Chỉ giấu chữ khi khung còn ngoài màn hình, người đọc không thấy chữ biến mất
          el.dataset.typing = "wait";
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <pre
      ref={ref}
      className="terminal overflow-x-auto px-5 py-5 font-mono text-xs leading-7 sm:text-[13px]"
    >
      <code>
        {lines.map((line, i) => (
          <span key={i} className="block min-h-7">
            <span
              className="terminal-line"
              style={{
                ["--chars" as string]: line.length || 1,
                ["--before" as string]: lines.slice(0, i).join("").length,
              }}
            >
              {line.startsWith("$") ? (
                <>
                  <span className="text-accent select-none">$ </span>
                  <span className="text-base/90">{line.slice(2)}</span>
                </>
              ) : (
                <span className="text-base/55">{line}</span>
              )}
            </span>
            {i === lines.length - 1 && (
              <span
                aria-hidden
                className="terminal-cursor loop"
                style={{ ["--before" as string]: lines.join("").length }}
              />
            )}
          </span>
        ))}
      </code>
    </pre>
  );
}
