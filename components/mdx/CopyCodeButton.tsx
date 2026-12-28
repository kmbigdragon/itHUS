"use client";

import { useEffect, useRef, useState } from "react";
import { LuCheck, LuCopy } from "react-icons/lu";

/** Chép nội dung thẻ <pre> nằm cùng khung [data-code-block] với nút này. */
export function CopyCodeButton() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(button: HTMLButtonElement) {
    const code = button
      .closest("[data-code-block]")
      ?.querySelector("pre")?.textContent;
    if (!code) return;

    try {
      await navigator.clipboard.writeText(code);
    } catch {
      return; // trình duyệt chặn clipboard: giữ nguyên nút, không báo "Đã chép"
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      data-stat="copy"
      onClick={(e) => copy(e.currentTarget)}
      aria-label={copied ? "Đã chép code" : "Chép code"}
      className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-[#cccccc] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-accent"
    >
      {copied ? (
        <LuCheck aria-hidden className="text-[#89d185]" />
      ) : (
        <LuCopy aria-hidden />
      )}
      <span aria-live="polite">{copied ? "Đã chép" : "Chép"}</span>
    </button>
  );
}
