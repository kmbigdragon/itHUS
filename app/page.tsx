import Link from "next/link";
import Image from "next/image";
import { FaBook } from "react-icons/fa";
import { LuArrowRight } from "react-icons/lu";
import SocialButtons from "@/components/home/SocialButtons";
import OpenSearchButton from "@/components/home/OpenSearchButton";
import { Circuit } from "@/components/backdrop/Circuit";
import { Logo } from "@/components/Logo";
import { ContributeSection } from "@/components/home/ContributeSection";
import { SubjectCard } from "@/components/subjects/SubjectCard";
import { buildTree } from "@/utils/tree";
import { pickFeatured } from "@/utils/featured";
import { isCompletedSubject } from "@/utils/subjects";

export const dynamic = "force-static";

// Vài ký hiệu trôi nhẹ ở khoảng trống hai bên ảnh
const SYMBOLS = [
  ["∫", "top-2 left-[6%] font-serif text-4xl italic md:text-5xl"],
  ["</>", "top-[16%] right-[3%] font-mono text-xl font-semibold md:text-2xl"],
  ["λ", "bottom-[8%] right-[9%] font-serif text-3xl italic md:text-4xl"],
  ["01", "bottom-[20%] left-[3%] font-mono text-lg font-semibold md:text-xl"],
];

export default async function Home() {
  const subjects = buildTree().filter((n) => !n.isFile);
  const completed = subjects.filter((s) => isCompletedSubject(s.name));
  const featured = await pickFeatured(completed, 8);

  return (
    <div className="bg-tint text-primary min-h-screen">
      {/* HERO */}
      <section className="relative isolate overflow-hidden px-6 py-16 md:py-28 band-hero text-base">
        <Circuit labels className="-z-10" />

        <div className="flex flex-col items-center text-center">
          <Logo
            width={1200}
            height={600}
            className="w-60 md:w-80 h-auto mb-8 md:mb-14 drop-shadow-[0_0_8px_var(--color-accent)]"
          />

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-4 md:mb-6">
            Chào mừng bạn đến với{" "}
            <span className="dark:text-secondary">itHUS</span>
          </h1>

          <p className="max-w-2xl text-base/80 mb-8">
            Nơi tổng hợp các kiến thức về Toán, Lập trình và nhiều lĩnh vực khác
          </p>

          {/* CTA */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <Link
              href="/subjects"
              className="cta flex items-center gap-3 px-6 py-3.5 rounded-xl font-semibold shadow-lg"
            >
              <FaBook /> Khám phá các Môn học
            </Link>
            <OpenSearchButton />
          </div>
        </div>
      </section>

      {/* MÔN TIÊU BIỂU */}
      {completed.length > 0 && (
        <section className="bg-secondary/10 dark:bg-band py-10 md:py-20 px-4 sm:px-6">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-2xl font-bold">Môn đã hoàn thành</h2>
            <p className="mt-1.5 mb-6 text-sm text-primary/70 sm:mb-8">
              {featured.byViews
                ? `Những môn được xem nhiều nhất trong ${completed.length} môn đã đủ bài`
                : `Vài môn tiêu biểu trong ${completed.length} môn đã đủ bài`}
            </p>

            {/* Luôn là 2 hàng: điện thoại 4 thẻ, máy tính 8 thẻ */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 max-lg:[&>:nth-child(n+5)]:hidden">
              {featured.subjects.map((s) => (
                <SubjectCard key={s.path} subject={s} />
              ))}
            </div>

            <div className="mt-8 text-center sm:mt-10">
              <Link
                href="/subjects"
                className="cta inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold shadow-lg"
              >
                Xem tất cả {subjects.length} môn học <LuArrowRight aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ABOUT ME */}
      <section
        className="max-w-6xl mx-auto px-5 sm:px-6 py-16 md:py-24 
                    flex flex-col md:flex-row gap-10 md:gap-16 items-center"
      >
        {/* RIGHT (Avatar lên trước trên mobile) */}
        <div className="relative w-full flex-1 flex justify-center order-1 md:order-2">
          {SYMBOLS.map(([text, position], i) => (
            <span
              key={text}
              aria-hidden
              className={`symbol loop text-accent ${position}`}
              style={{ animationDelay: `${-i * 2.6}s` }}
            >
              {text}
            </span>
          ))}
          <div
            className="w-48 h-48 sm:w-56 sm:h-56 md:w-80 md:h-80 
                    rounded-2xl bg-secondary/20 backdrop-blur 
                    overflow-hidden"
          >
            <Image
              src="/minh.jpg"
              alt="Big DragoN"
              width={400}
              height={400}
              loading="eager"
              className="w-full h-full object-cover transition-all duration-300 hover:scale-105"
            />
          </div>
        </div>

        {/* LEFT */}
        <div className="flex-1 space-y-4 text-left md:text-justify order-2 md:order-1">
          <div>
            <h2 className="text-2xl sm:text-3xl font-black text-accent">
              Trần Đăng Quang Minh
            </h2>
            <h3 className="text-xl sm:text-2xl font-bold text-secondary">
              Big DragoN
            </h3>
            <p className="text-accent mt-1 text-sm">
              Lập trình viên • Toán tin
            </p>
          </div>

          <p className="text-primary/80 leading-relaxed text-sm">
            Mình đang theo đuổi Software Engineering, tập trung vào Web
            Development và các hệ thống xử lý dữ liệu.
          </p>

          <p className="text-primary/80 leading-relaxed text-sm">
            Website này không phải blog, mà là nơi mình xây dựng một hệ thống
            kiến thức cá nhân — nơi mọi thứ được ghi chép, liên kết và tối ưu để
            tra cứu nhanh nhất.
          </p>

          <p className="text-primary/80 leading-relaxed text-sm">
            Nếu bạn cũng đang học Giải tích, Đại số, OOP, DSA,... hy vọng bạn sẽ
            tìm được thứ gì đó hữu ích ở đây.
          </p>

          {/* Socials */}
          <div className="pt-2">
            <SocialButtons />
          </div>
        </div>
      </section>

      {/* ĐÓNG GÓP */}
      <ContributeSection />
    </div>
  );
}
