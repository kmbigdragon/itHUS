import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from "react";
import {
  FaCss3,
  FaGolang,
  FaHtml5,
  FaJava,
  FaJs,
  FaPython,
} from "react-icons/fa6";
import { LuFileText, LuTerminal } from "react-icons/lu";
import {
  SiC,
  SiCplusplus,
  SiGnometerminal,
  SiRust,
  SiTypescript,
} from "react-icons/si";
import { TbSql } from "react-icons/tb";
import { VscJson } from "react-icons/vsc";
import { highlight, type Grammar } from "@/utils/highlight";
import { CopyCodeButton } from "./CopyCodeButton";

type Language = { name: string; icon: ReactNode; grammar?: Grammar };

const bash: Language = {
  name: "Bash",
  icon: <SiGnometerminal className="text-[#89e051]" />,
  grammar: "bash",
};
const javascript: Language = {
  name: "JavaScript",
  icon: <FaJs className="text-[#f1dd3f]" />,
  grammar: "javascript",
};
const typescript: Language = {
  name: "TypeScript",
  icon: <SiTypescript className="text-[#3b9cff]" />,
  grammar: "typescript",
};
const text: Language = {
  name: "Văn bản",
  icon: <LuFileText className="text-[#cccccc]" />,
};

// Tên ghi sau dấu ``` → nhãn, logo và ngữ pháp để tô màu
const languages: Record<string, Language> = {
  bash,
  c: { name: "C", icon: <SiC className="text-[#659ad2]" />, grammar: "c" },
  cpp: {
    name: "C++",
    icon: <SiCplusplus className="text-[#659ad2]" />,
    grammar: "cpp",
  },
  css: { name: "CSS", icon: <FaCss3 className="text-[#42a5f5]" />, grammar: "css" },
  go: { name: "Go", icon: <FaGolang className="text-[#00add8]" />, grammar: "go" },
  html: { name: "HTML", icon: <FaHtml5 className="text-[#e44d26]" />, grammar: "html" },
  java: { name: "Java", icon: <FaJava className="text-[#f89820]" />, grammar: "java" },
  javascript,
  js: javascript,
  json: { name: "JSON", icon: <VscJson className="text-[#f1dd3f]" />, grammar: "json" },
  output: { name: "Kết quả", icon: <LuTerminal className="text-[#cccccc]" /> },
  python: {
    name: "Python",
    icon: <FaPython className="text-[#4b9cd3]" />,
    grammar: "python",
  },
  rust: { name: "Rust", icon: <SiRust className="text-[#dea584]" />, grammar: "rust" },
  sh: { ...bash, name: "Shell" },
  sql: { name: "SQL", icon: <TbSql className="text-[#3b9cff]" />, grammar: "sql" },
  text,
  ts: typescript,
  typescript,
};

/** `code` trong dòng. Khối code nằm trong <pre> do CodeBlock vẽ. */
export function InlineCode(props: ComponentPropsWithoutRef<"code">) {
  return <code className="rounded bg-secondary/30 dark:bg-secondary/20 box-decoration-clone px-1.5 py-0.5 font-mono text-[0.875em] sm:text-[0.9em]" {...props} />;
}

type FenceProps = {
  className?: string;
  children?: ReactNode;
  "data-file"?: string;
};

/**
 * Khung code kiểu VS Code: tên file, ngôn ngữ, logo và nút chép.
 *
 * ```python title="knn.py"
 */
export async function CodeBlock({ children }: ComponentPropsWithoutRef<"pre">) {
  const fence: FenceProps = isValidElement<FenceProps>(children)
    ? children.props
    : { children };

  const lang = fence.className?.replace("language-", "") ?? "text";
  const { name, icon, grammar } = languages[lang] ?? { ...text, name: lang };
  const file = fence["data-file"];
  const code = String(fence.children ?? "").replace(/\n$/, "");
  const html = await highlight(code, grammar);

  return (
    <figure
      data-code-block
      data-lang={lang}
      className="my-6 overflow-hidden rounded-lg bg-code shadow-md dark:ring-1 dark:ring-primary/10"
    >
      <figcaption className="flex items-stretch justify-between gap-3 bg-code-bar text-xs leading-5">
        <span className="flex min-w-0 items-center gap-2 border-t-2 border-accent bg-code px-4 py-2.5 font-mono sm:px-5 text-white">
          <span aria-hidden className="shrink-0 text-base">
            {icon}
          </span>
          <span className="truncate">{file ?? name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 pr-3 text-[#9d9d9d]">
          {file && <span className="hidden sm:inline">{name}</span>}
          <CopyCodeButton />
        </span>
      </figcaption>
      {/* Đệm đặt ở <code> rộng bằng dòng dài nhất, để cuộn ngang tới cuối vẫn còn lề phải */}
      <div
        className="text-[0.8125rem] leading-relaxed sm:text-sm [&_code]:block [&_code]:w-max [&_code]:min-w-full [&_code]:px-4 [&_code]:py-4 sm:[&_code]:px-5 sm:[&_code]:py-5 [&_pre]:font-mono [&_pre]:whitespace-pre [&_pre]:[tab-size:4] [&_pre]:[scrollbar-color:color-mix(in_oklab,var(--color-accent)_45%,transparent)_transparent] [&_pre]:[scrollbar-width:thin]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </figure>
  );
}
