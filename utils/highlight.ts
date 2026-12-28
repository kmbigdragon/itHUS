import { createHighlighterCore, type LanguageInput } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import darkPlus from "shiki/themes/dark-plus.mjs";

/* Tô màu code bằng Shiki với theme Dark+ của VS Code.
   Chạy lúc dựng trang trên server, trình duyệt chỉ nhận HTML đã tô màu. */

// Chỉ nạp ngữ pháp của ngôn ngữ nào thật sự xuất hiện trong bài
const grammars = {
  bash: () => import("shiki/langs/bash.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
} satisfies Record<string, LanguageInput>;

export type Grammar = keyof typeof grammars;

const highlighter = createHighlighterCore({
  themes: [darkPlus],
  langs: [],
  engine: createJavaScriptRegexEngine(),
});

/** Trả về HTML `<pre class="shiki">…</pre>`. Không có ngữ pháp thì để chữ thường. */
export async function highlight(code: string, grammar?: Grammar) {
  const shiki = await highlighter;
  if (grammar) await shiki.loadLanguage(grammars[grammar]);
  return shiki.codeToHtml(code, {
    lang: grammar ?? "text",
    theme: "dark-plus",
  });
}
