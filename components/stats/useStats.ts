"use client";

import { useEffect, useState } from "react";
import { STATS_URL, type Stats } from "@/utils/stats";

const REFRESH_EVERY = 60_000;

/**
 * Tải số liệu theo bộ lọc và tự làm mới mỗi phút.
 * Khi đổi bộ lọc, số liệu cũ vẫn được giữ (stale = true) để trang không bị giật.
 */
export function useStats(query: string) {
  const [state, setState] = useState<{
    query: string;
    stats: Stats | null;
    failed: boolean;
  }>({ query: "", stats: null, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();

    async function load() {
      try {
        const res = await fetch(`${STATS_URL}/api/stats?${query}`, {
          signal: abort.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const stats = (await res.json()) as Stats;
        setState({ query, stats, failed: false });
      } catch {
        if (abort.signal.aborted) return;
        setState((s) => ({ ...s, query, failed: true }));
      }
    }

    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_EVERY);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [query, attempt]);

  return {
    stats: state.stats,
    stale: state.query !== query,
    failed: state.failed && state.query === query,
    retry: () => setAttempt((n) => n + 1),
  };
}
