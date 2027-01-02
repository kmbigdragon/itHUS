// Dịch thử các bài .mdx để bắt lỗi cú pháp MDX và công thức LaTeX trước khi commit.
// Dùng: node scripts/check-mdx.mjs <file.mdx> ...
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import matter from "gray-matter";
import { serialize } from "next-mdx-remote/serialize";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

/** rehype-katex chỉ ghi công thức sai vào messages rồi tô đỏ, ở đây coi đó là lỗi */
const failOnBadFormula = () => (_tree, file) => {
  if (file.messages.length > 0) {
    throw new Error(
      file.messages.map((m) => `dòng ${m.line ?? "?"}: ${m.cause?.message ?? m.reason}`).join("\n  "),
    );
  }
};

// KaTeX cảnh báo mỗi khi gặp chữ tiếng Việt trong công thức, dù chữ vẫn hiện đúng
console.warn = () => {};

let failed = 0;
for (const path of process.argv.slice(2)) {
  const source = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  const { content } = matter(source);
  // Bù số dòng của phần đầu bài để báo đúng dòng trong file
  const header = source.slice(0, source.length - content.length).split("\n").length - 1;
  try {
    // Cùng plugin với app/subjects/[...slug]/page.tsx
    await serialize("\n".repeat(header) + content, {
      mdxOptions: {
        remarkPlugins: [remarkGfm, remarkMath],
        rehypePlugins: [rehypeKatex, failOnBadFormula],
      },
    });
  } catch (error) {
    failed++;
    console.error(`${relative(process.cwd(), path)}\n  ${error.message}\n`);
  }
}

if (failed > 0) {
  console.error(`${failed} bài có lỗi.`);
  process.exit(1);
}
