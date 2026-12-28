import type { Metadata } from "next";
import { Suspense } from "react";
import { Dashboard } from "@/components/stats/Dashboard";
import { STATS_URL } from "@/utils/stats";
import { buildTree } from "@/utils/tree";

const title = "Thống kê lượt xem bài giảng | itHUS";
const description =
  "Số lượt xem, người đọc, thời gian đọc và bảng xếp hạng các bài giảng trên itHUS, cập nhật trực tiếp.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/stats" },
  // Chưa có máy chủ thống kê thì trang này trống, không cho lên Google
  robots: STATS_URL ? undefined : { index: false },
  openGraph: {
    title,
    description,
    url: "/stats",
    siteName: "itHUS",
    locale: "vi_VN",
    type: "website",
  },
};

export default function StatsPage() {
  const subjects = buildTree()
    .filter((n) => !n.isFile && n.lessons + n.pdfs > 0)
    .map((n) => ({ slug: n.path, title: n.name }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="mb-6 text-3xl font-bold text-primary">
        Thống kê lượt xem
      </h1>
      {STATS_URL ? (
        <Suspense
          fallback={
            <p className="py-24 text-center text-primary/50">
              Đang tải số liệu…
            </p>
          }
        >
          <Dashboard subjects={subjects} />
        </Suspense>
      ) : (
        <p className="rounded-xl border border-dashed border-primary/20 px-6 py-14 text-center text-primary/60">
          Trang này chưa được nối với máy chủ thống kê.
        </p>
      )}
    </div>
  );
}
