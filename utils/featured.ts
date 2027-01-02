import { STATS_URL, type Stats } from "./stats";
import { FEATURED_SUBJECTS, getSubjectCode } from "./subjects";
import type { TreeNode } from "./tree";

/**
 * Lượt xem 30 ngày qua của từng mã môn. Trang chủ là trang tĩnh nên chỉ hỏi máy chủ
 * thống kê một lần lúc build. Không hỏi được thì trả về rỗng, build vẫn chạy tiếp.
 */
async function getSubjectViews(): Promise<Map<string, number>> {
  if (!STATS_URL) return new Map();
  try {
    const res = await fetch(`${STATS_URL}/api/stats?range=30d`, {
      cache: "no-store", // không dùng lại số liệu của lần build trước
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { subjects } = (await res.json()) as Stats;
    return new Map(
      subjects.map((s) => [getSubjectCode(s.slug) ?? s.slug, s.views]),
    );
  } catch (error) {
    console.warn("Không lấy được lượt xem, dùng FEATURED_SUBJECTS:", error);
    return new Map();
  }
}

/** Xếp môn nhiều lượt xem lên trước, bằng nhau thì theo FEATURED_SUBJECTS */
export async function pickFeatured(subjects: TreeNode[], count: number) {
  const views = await getSubjectViews();
  const score = (s: TreeNode) => {
    const code = getSubjectCode(s.name) ?? "";
    const rank = FEATURED_SUBJECTS.indexOf(code);
    return { views: views.get(code) ?? 0, rank: rank < 0 ? Infinity : rank };
  };
  const featured = subjects
    .map((subject) => ({ subject, ...score(subject) }))
    .sort((a, b) => b.views - a.views || (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0))
    .slice(0, count);
  return {
    subjects: featured.map((f) => f.subject),
    byViews: featured.some((f) => f.views > 0),
  };
}
