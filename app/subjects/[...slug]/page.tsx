import type { Metadata } from "next";
import { MDXRemote } from "next-mdx-remote/rsc";
import { notFound } from "next/navigation";
import { getContentBySlug, buildBreadcrumb, getPrevNext } from "@/utils/slug";
import Link from "next/link";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import {
  LuArrowLeft,
  LuArrowRight,
  LuChevronRight,
  LuDownload,
  LuExternalLink,
  LuFileDown,
  LuFileText,
  LuFolder,
} from "react-icons/lu";
import { SimplexTable } from "@/components/mdx/SimplexTable";
import { SimplexSolver } from "@/components/mdx/SimplexSolver";
import { TwoPhaseSimplexSolver } from "@/components/mdx/TwoPhaseSimplexSolver";
import { Figure } from "@/components/mdx/Figure";
import { Fourier } from "@/components/mdx/Fourier";
import { FigureZoom } from "@/components/mdx/FigureZoom";
import { Formula } from "@/components/mdx/Formula";
import { CodeBlock, InlineCode } from "@/components/mdx/CodeBlock";
import { remarkCodeFile } from "@/utils/remarkCodeFile";
import { CompletedBadge } from "@/components/CompletedBadge";
import { LessonStats } from "@/components/LessonStats";
import { STATS_URL } from "@/utils/stats";
import { AdSlot } from "@/components/AdSlot";
import { ADSENSE_CLIENT } from "@/utils/ads";
import {
  buildTree,
  findNode,
  findFirstFile,
  type TreeNode,
} from "@/utils/tree";
import {
  describeCount,
  getSubjectCode,
  getSubjectTitle,
  isCompletedSubject,
} from "@/utils/subjects";

export { generateStaticParams } from "@/utils/slug";

// Mọi trang (bài, PDF, môn, chương) đều được dựng sẵn lúc build.
// URL không có trong danh sách trả 404 ngay, không render lại trên server.
export const dynamicParams = false;

type PageProps = {
  params: Promise<{
    slug: string[];
  }>;
};

/* =========================
   SEO
========================= */
/** "1. Công thức Euler" → "Công thức Euler", "Chương 2 – Tập mở" → "Tập mở", "Phần 1 – Hồi quy" → "Hồi quy" */
function stripNumber(name: string) {
  return name.replace(/^(chương\s+\d+\s*[–—-]|phần\s+(\d+|bổ sung)\s*[–—-]|\d+(\.\d+)*\.)\s*/i, "").trim();
}

function describePage(
  subject: string,
  name: string,
  data: ReturnType<typeof getContentBySlug>,
  node: TreeNode | null,
) {
  if (data?.type === "mdx") {
    return data.description ?? `${name}, bài học môn ${subject} tại HUS.`;
  }
  if (data?.type === "pdf") return `${name}, tài liệu PDF môn ${subject} tại HUS.`;

  // Liệt kê mục con, dừng ở khoảng 160 ký tự vì Google cắt phần dài hơn
  const intro = name === subject ? "Bài học môn" : `${name}, môn`;
  let text = `${intro} ${subject} tại HUS`;
  let separator = ": ";
  for (const child of node?.children ?? []) {
    const item = stripNumber(child.name);
    if (item === "Lời nói đầu") continue;
    if (text.length + separator.length + item.length > 157) return `${text}...`;
    text += separator + item;
    separator = ", ";
  }
  return `${text}.`;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;

  const data = getContentBySlug(slug);
  const node = findNode(buildTree(), slug);
  if (!data && !node) return {};

  const names = buildBreadcrumb(slug).map((item) => item.name);
  const code = getSubjectCode(names[0]);
  const subject = `${getSubjectTitle(names[0])}${code ? ` (${code})` : ""}`;
  const name = slug.length === 1 ? subject : (names.at(-1) ?? subject);

  const title =
    slug.length === 1
      ? `${subject} | itHUS`
      : `${data ? stripNumber(name) : name} - ${subject} | itHUS`;
  const description = describePage(subject, name, data, node);
  const url = `/subjects/${slug.join("/")}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "itHUS",
      locale: "vi_VN",
      type: data ? "article" : "website",
    },
  };
}

/* =========================
   BREADCRUMB
   Không lặp lại trang hiện tại vì tiêu đề đã nằm ngay bên dưới
========================= */
function Breadcrumb({ items }: { items: { name: string; href: string }[] }) {
  return (
    <nav aria-label="Đường dẫn" className="mb-3 text-xs sm:mb-4 sm:text-sm text-primary/60">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <li>
          <Link
            href="/subjects"
            className="transition-colors hover:text-secondary"
          >
            Môn học
          </Link>
        </li>
        {items.map((item, i) => {
          // cấp môn học chỉ hiện mã môn cho gọn
          const label =
            i === 0 ? (getSubjectCode(item.name) ?? item.name) : item.name;
          return (
            <li key={item.href} className="flex min-w-0 items-center gap-1.5">
              <LuChevronRight
                aria-hidden
                className="shrink-0 text-primary/30"
              />
              <Link
                href={item.href}
                title={item.name}
                className="max-w-[16rem] truncate transition-colors hover:text-secondary"
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* =========================
   DANH SÁCH NỘI DUNG THƯ MỤC
========================= */
function ItemRow({ node }: { node: TreeNode }) {
  const Icon =
    node.kind === "folder"
      ? LuFolder
      : node.kind === "pdf"
        ? LuFileDown
        : LuFileText;

  return (
    <li>
      <Link
        href={`/subjects/${node.path}`}
        className="flex items-start gap-3 rounded-lg px-3 py-2.5 text-sm text-primary/85 sm:py-2 transition-colors hover:bg-accent/15 hover:text-primary"
      >
        <Icon aria-hidden className="mt-0.5 shrink-0 text-primary/40" />
        <span className="min-w-0 flex-1">{node.name}</span>
        {node.kind === "folder" && (
          <span className="shrink-0 text-xs text-primary/45">
            {describeCount(node.lessons, node.pdfs)}
          </span>
        )}
      </Link>
    </li>
  );
}

function FolderContents({ nodes }: { nodes: TreeNode[] }) {
  // Gom các file liền nhau thành một khối, mỗi thư mục con là một khối riêng
  const blocks: (
    { type: "files"; items: TreeNode[] } | { type: "folder"; node: TreeNode }
  )[] = [];
  for (const node of nodes) {
    const last = blocks.at(-1);
    if (node.isFile) {
      if (last?.type === "files") last.items.push(node);
      else blocks.push({ type: "files", items: [node] });
    } else {
      blocks.push({ type: "folder", node });
    }
  }

  return (
    <div className="space-y-4">
      {blocks.map((block) =>
        block.type === "files" ? (
          <ul
            key={block.items[0].path}
            className="rounded-xl border border-primary/10 bg-surface p-2"
          >
            {block.items.map((n) => (
              <ItemRow key={n.path} node={n} />
            ))}
          </ul>
        ) : (
          <section
            key={block.node.path}
            className="overflow-hidden rounded-xl border border-primary/10 bg-surface"
          >
            <Link
              href={`/subjects/${block.node.path}`}
              className="flex items-baseline justify-between gap-4 border-b border-primary/10 px-5 py-3 transition-colors hover:bg-accent/10"
            >
              <h2 className="font-semibold text-primary">{block.node.name}</h2>
              <span className="shrink-0 text-xs text-primary/50">
                {describeCount(block.node.lessons, block.node.pdfs)}
              </span>
            </Link>
            {block.node.children && block.node.children.length > 0 ? (
              <ul className="p-2">
                {block.node.children.map((n) => (
                  <ItemRow key={n.path} node={n} />
                ))}
              </ul>
            ) : (
              <p className="px-5 py-3 text-sm text-primary/50">Chưa có bài.</p>
            )}
          </section>
        ),
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed border-primary/20 px-6 py-14 text-center">
      <p className="font-medium text-primary/70">Mục này chưa có nội dung.</p>
      <Link
        href="/subjects"
        className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:underline"
      >
        <LuArrowLeft aria-hidden /> Xem các môn đã có bài
      </Link>
    </div>
  );
}

/* =========================
   PAGE
========================= */
export default async function Page({ params }: PageProps) {
  const { slug } = await params;

  const data = getContentBySlug(slug);
  const node = findNode(buildTree(), slug);
  if (!data && !node) notFound();

  const breadcrumb = buildBreadcrumb(slug);
  const currentHref = `/subjects/${slug.join("/")}`;
  const { prev, next } = getPrevNext(currentHref);

  const isSubjectRoot = slug.length === 1 && node && !node.isFile;

  // Chỉ bài viết mới có quảng cáo: Google cấm đặt ở trang chỉ để điều hướng
  const showAds = data?.type === "mdx" && ADSENSE_CLIENT !== "";

  return (
    <div className="flex justify-center gap-6">
      {showAds && (
        <>
          <script
            async
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
            crossOrigin="anonymous"
          />
          {/* Bên trái: đứng yên, trôi đi khi cuộn */}
          <aside className="hidden w-40 shrink-0 py-12 min-[1680px]:block">
            <AdSlot position="left" minWidth={1680} />
          </aside>
        </>
      )}

      <div className="w-full min-w-0 max-w-4xl px-4 py-6 sm:px-6 sm:py-12">
        {!isSubjectRoot && <Breadcrumb items={breadcrumb.slice(0, -1)} />}

        {/* ================= FILE ================= */}
        {data && data.type === "mdx" && (
          <>
            <h1
              className={`text-2xl sm:text-3xl font-bold text-primary wrap-break-word ${STATS_URL ? "mb-2" : "mb-6"}`}
            >
              {data.title}
            </h1>
            {STATS_URL && <LessonStats path={currentHref} className="mb-6" />}

            <article className="text-[0.9375rem] leading-[1.7] sm:text-[1rem] sm:leading-7 [&_h1]:text-2xl sm:[&_h1]:text-3xl [&_h1]:font-bold [&_h1]:mb-4 [&_h2]:text-xl sm:[&_h2]:text-2xl [&_h2]:font-bold [&_h2]:mt-8 [&_h2]:mb-3 dark:[&_h2]:text-secondary [&_h3]:text-lg sm:[&_h3]:text-xl [&_h3]:font-bold [&_h3]:mt-6 [&_h3]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 sm:[&_ul]:pl-6 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-5 sm:[&_ol]:pl-6 [&_ol]:mb-4 [&_li]:mb-1 [&_p]:mb-4 [&_a]:text-secondary [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-primary [&_hr]:my-8 [&_hr]:border-primary/10 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1 [&_.katex]:max-w-full max-w-none wrap-break-word">
              <MDXRemote
                source={data.content}
                components={{
                  pre: CodeBlock,
                  code: InlineCode,
                  img: Figure,
                  SimplexTable,
                  SimplexSolver,
                  TwoPhaseSimplexSolver,
                  Formula,
                  Fourier,
                }}
                options={{
                  mdxOptions: {
                    remarkPlugins: [remarkGfm, remarkMath, remarkCodeFile],
                    rehypePlugins: [rehypeKatex],
                  },
                }}
              />
            </article>
            <FigureZoom />
            <AdSlot position="bottom" className="mt-12" />
          </>
        )}

        {data && data.type === "pdf" && (
          <>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-primary wrap-break-word">
                  {data.title}
                </h1>
                {STATS_URL && (
                  <LessonStats path={currentHref} pdf className="mt-2" />
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <a
                  href={data.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-stat="open"
                  className="inline-flex items-center gap-2 rounded-lg border border-primary/15 px-3 py-2 text-sm font-medium text-primary transition-colors hover:border-accent hover:bg-accent/10"
                >
                  <LuExternalLink aria-hidden /> Mở tab mới
                </a>
                <a
                  href={data.url}
                  download={`${data.title}.pdf`}
                  data-stat="download"
                  className="inline-flex items-center gap-2 rounded-lg border border-primary/15 px-3 py-2 text-sm font-medium text-primary transition-colors hover:border-accent hover:bg-accent/10"
                >
                  <LuDownload aria-hidden /> Tải xuống
                </a>
              </div>
            </div>
            <div className="w-full overflow-hidden rounded-xl border border-primary/10">
              <iframe
                src={data.url}
                className="h-[80vh] w-full"
                title={data.title}
              />
            </div>
            <p className="mt-3 text-sm text-primary/50 sm:hidden">
              Nếu file không hiện trên điện thoại, hãy bấm “Mở tab mới”.
            </p>
          </>
        )}

        {/* ================= FOLDER ================= */}
        {!data && node && !node.isFile && (
          <>
            {isSubjectRoot ? (
              <header className="mb-8">
                <div className="mb-2 flex flex-wrap items-center gap-3">
                  <span className="font-mono text-sm font-semibold text-secondary">
                    {getSubjectCode(node.name)}
                  </span>
                  {isCompletedSubject(node.name) && (
                    <CompletedBadge variant="label" />
                  )}
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-primary wrap-break-word">
                  {getSubjectTitle(node.name)}
                </h1>
                <p className="mt-2 text-sm text-primary/60">
                  {describeCount(node.lessons, node.pdfs)}
                </p>
                {(() => {
                  const first = findFirstFile(node);
                  return (
                    first && (
                      <Link
                        href={`/subjects/${first.path}`}
                        className="cta mt-5 inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
                      >
                        Bắt đầu đọc <LuArrowRight aria-hidden />
                      </Link>
                    )
                  );
                })()}
              </header>
            ) : (
              <header className="mb-6">
                <h1 className="text-xl sm:text-2xl font-bold text-primary wrap-break-word">
                  {node.name}
                </h1>
                <p className="mt-1 text-sm text-primary/60">
                  {describeCount(node.lessons, node.pdfs)}
                </p>
              </header>
            )}

            {node.children && node.children.length > 0 ? (
              <FolderContents nodes={node.children} />
            ) : (
              <EmptyState />
            )}
          </>
        )}

        {/* ================= BÀI TRƯỚC / BÀI SAU ================= */}
        {(prev || next) && (
          <nav
            aria-label="Chuyển bài"
            className="mt-12 grid gap-3 border-t border-primary/10 pt-6 sm:grid-cols-2"
          >
            {prev && (
              <Link
                href={prev.href}
                className="group flex items-center gap-3 rounded-lg border border-primary/10 px-4 py-3 transition-colors hover:border-accent hover:bg-accent/10"
              >
                <LuArrowLeft
                  aria-hidden
                  className="shrink-0 text-primary/40 transition-colors group-hover:text-secondary"
                />
                <div className="min-w-0">
                  <div className="mb-0.5 text-xs text-primary/50">Bài trước</div>
                  <div className="truncate text-sm font-medium text-primary/80 group-hover:text-primary">
                    {prev.title}
                  </div>
                </div>
              </Link>
            )}

            {next && (
              <Link
                href={next.href}
                className="group flex items-center justify-end gap-3 rounded-lg border border-primary/10 px-4 py-3 text-right transition-colors hover:border-accent hover:bg-accent/10 sm:col-start-2"
              >
                <div className="min-w-0">
                  <div className="mb-0.5 text-xs text-primary/50">
                    Bài tiếp theo
                  </div>
                  <div className="truncate text-sm font-medium text-primary/80 group-hover:text-primary">
                    {next.title}
                  </div>
                </div>
                <LuArrowRight
                  aria-hidden
                  className="shrink-0 text-primary/40 transition-colors group-hover:text-secondary"
                />
              </Link>
            )}
          </nav>
        )}
      </div>

      {/* Bên phải: dính theo khi cuộn, chỉ khi màn hình đủ cao để thấy trọn quảng cáo */}
      {showAds && (
        <aside className="hidden w-40 shrink-0 py-12 min-[1440px]:block">
          <AdSlot
            position="right"
            minWidth={1440}
            className="[@media(min-height:780px)]:sticky [@media(min-height:780px)]:top-20"
          />
        </aside>
      )}
    </div>
  );
}
