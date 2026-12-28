import { LuMinus, LuTrendingDown, LuTrendingUp } from "react-icons/lu";
import { formatDecimal, formatNumber } from "@/utils/stats";

/** Mức tăng giảm so với kỳ trước, có mũi tên và dấu nên không chỉ dựa vào màu. */
export function Delta({ now, before }: { now: number; before: number }) {
  if (before === 0 && now === 0) return null;
  if (before === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[#006c10]">
        <LuTrendingUp aria-hidden /> kỳ trước là 0
      </span>
    );
  }
  const change = ((now - before) / before) * 100;
  const size = Math.abs(change);
  const text = `${size < 10 ? formatDecimal(size) : formatNumber(size)}%`;
  if (text === "0%") {
    return (
      <span className="inline-flex items-center gap-1 text-primary/60">
        <LuMinus aria-hidden /> không đổi
      </span>
    );
  }
  return change > 0 ? (
    <span className="inline-flex items-center gap-1 text-[#006c10]">
      <LuTrendingUp aria-hidden /> +{text}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[#b42324]">
      <LuTrendingDown aria-hidden /> −{text}
    </span>
  );
}

/** Số bậc thay đổi trong bảng xếp hạng. */
export function RankMove({ moved }: { moved: number | null }) {
  if (moved === null) {
    return <span className="text-xs text-primary/50">mới</span>;
  }
  if (moved === 0) {
    return (
      <span className="text-xs text-primary/40" aria-label="giữ nguyên hạng">
        –
      </span>
    );
  }
  return (
    <span
      className={`text-xs whitespace-nowrap tabular-nums ${moved > 0 ? "text-[#006c10]" : "text-[#b42324]"}`}
      aria-label={`${moved > 0 ? "tăng" : "giảm"} ${Math.abs(moved)} bậc`}
    >
      {moved > 0 ? "▲" : "▼"} {Math.abs(moved)}
    </span>
  );
}
