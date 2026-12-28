"use client";

import { useEffect, useSyncExternalStore } from "react";
import { LuEye } from "react-icons/lu";
import { formatNumber } from "@/utils/stats";
import {
  getPageLive,
  readPage,
  subscribe,
  trackClick,
  type ClickKind,
} from "@/utils/liveStats";

const MINUTE = 60_000;

type Props = {
  path: string;
  /** Cuộn trong khung PDF không báo ra ngoài trang, nên phải chờ lâu hơn mới coi là để yên. */
  pdf?: boolean;
  className?: string;
};

/**
 * Dòng "1.234 lượt xem · 5 người đang đọc" dưới tiêu đề bài, đồng thời là nơi
 * báo cho máy chủ biết bài đang được đọc và người đọc đã bấm gì
 * (phần tử có data-stat, hoặc liên kết ra ngoài).
 *
 * Chưa nối được máy chủ thì chỉ để trống, chiều cao giữ nguyên nên trang không bị giật.
 */
export function LessonStats({ path, pdf = false, className = "" }: Props) {
  const stats = useSyncExternalStore(
    subscribe,
    () => getPageLive(path),
    () => null,
  );

  useEffect(
    () => readPage(path, (pdf ? 30 : 5) * MINUTE),
    [path, pdf],
  );

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element;
      const marked = target.closest<HTMLElement>("[data-stat]");
      if (marked) {
        trackClick(path, marked.dataset.stat as ClickKind);
      } else if (target.closest('article a[href^="http"]')) {
        trackClick(path, "link");
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [path]);

  return (
    <p
      className={`flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-primary/60 ${className}`}
    >
      {stats && (
        <span className="inline-flex items-center gap-1.5">
          <LuEye aria-hidden /> {formatNumber(stats.views)} lượt xem
        </span>
      )}
      {stats && stats.reading > 0 && (
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full bg-chart" />
          {formatNumber(stats.reading)} người đang đọc
        </span>
      )}
    </p>
  );
}
