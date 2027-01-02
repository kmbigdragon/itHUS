"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { formatNumber } from "@/utils/stats";
import { getLive, subscribe, watchLive } from "@/utils/liveStats";

/** Số người đang đọc ngay lúc này, cập nhật qua WebSocket. Không phụ thuộc bộ lọc. */
export function LivePanel() {
  const live = useSyncExternalStore(subscribe, getLive, () => null);
  useEffect(() => watchLive(), []);

  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-primary/10 bg-surface p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-semibold text-primary">
        <span
          aria-hidden
          className={`size-2 rounded-full ${live ? "bg-chart" : "bg-primary/20"}`}
        />
        Ngay lúc này
      </h2>
      <p className="mt-0.5 text-sm text-primary/60">
        Toàn trang, tự cập nhật từng giây
      </p>

      {!live ? (
        <p className="py-8 text-center text-sm text-primary/50">Đang kết nối…</p>
      ) : (
        <>
          <div className="mt-3 flex items-end gap-8">
            <p>
              <span className="block text-5xl font-semibold text-primary">
                {formatNumber(live.reading)}
              </span>
              <span className="text-sm text-primary/60">người đang đọc</span>
            </p>
            <p>
              <span className="block text-2xl font-semibold text-primary">
                {formatNumber(live.today)}
              </span>
              <span className="text-sm text-primary/60">lượt xem hôm nay</span>
            </p>
          </div>
          {live.pages.length === 0 ? (
            <p className="mt-4 border-t border-primary/10 pt-3 text-sm text-primary/50">
              Khi có người mở bài, tên bài sẽ hiện ở đây.
            </p>
          ) : (
            <ul className="mt-4 max-h-40 space-y-2 overflow-y-auto border-t border-primary/10 pt-3 text-sm">
              {live.pages.map((p) => (
                <li key={p.p} className="flex items-baseline justify-between gap-3">
                  <Link
                    href={p.p}
                    className="min-w-0 truncate text-primary/80 hover:text-secondary hover:underline"
                    title={`${p.context} › ${p.title}`}
                  >
                    {p.title}
                  </Link>
                  <span className="shrink-0 text-primary tabular-nums">
                    {formatNumber(p.n)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
