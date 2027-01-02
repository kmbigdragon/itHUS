import fs from "fs";
import path from "path";
import { cache } from "react";
import type { ComponentPropsWithoutRef } from "react";

// turbopackIgnore: chỉ đọc lúc build, không đóng gói thư mục này vào serverless function
const PUBLIC_PATH = path.join(/*turbopackIgnore: true*/ process.cwd(), "public");

/** Kích thước ghi trong file, để trình duyệt chừa sẵn chỗ và bài không bị giật khi hình tải xong */
function readSize(file: string) {
  const data = fs.readFileSync(file);
  if (file.endsWith(".svg")) {
    const tag = data.toString("utf8").match(/<svg[^>]*>/)?.[0] ?? "";
    const width = Number(tag.match(/\swidth="([\d.]+)"/)?.[1]);
    const height = Number(tag.match(/\sheight="([\d.]+)"/)?.[1]);
    return width && height ? { width, height } : null;
  }
  if (file.endsWith(".gif")) {
    return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  }
  if (file.endsWith(".png")) {
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  return null;
}

const inspect = cache((src: string) => {
  const file = path.join(PUBLIC_PATH, decodeURI(src));
  if (!src.startsWith("/") || !fs.existsSync(file)) {
    return { size: null, darkSrc: null };
  }
  const dark = (s: string) => s.replace(/(\.\w+)$/, ".dark$1");
  return {
    size: readSize(file),
    darkSrc: fs.existsSync(dark(file)) ? dark(src) : null,
  };
});

/**
 * Hình trong bài, bấm vào để phóng to (xem FigureZoom).
 *
 * Nền tối: có file `ten-hinh.dark.svg` cạnh `ten-hinh.svg` thì dùng file đó,
 * không có thì CSS tự đảo sáng tối và giữ sắc màu.
 */
export function Figure({ src, alt = "" }: ComponentPropsWithoutRef<"img">) {
  if (typeof src !== "string") return null;
  const { size, darkSrc } = inspect(src);
  const shared = { ...size, alt, loading: "lazy", decoding: "async" } as const;

  // next/image không có lợi ở đây: SVG và GIF động được giữ nguyên, không nén lại
  /* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */
  return (
    <button
      type="button"
      data-zoom
      aria-label={`Phóng to hình: ${alt}`}
      className="block max-w-full cursor-zoom-in"
    >
      {darkSrc ? (
        <>
          <img {...shared} src={src} className="dark:hidden" />
          <img {...shared} src={darkSrc} className="hidden dark:block" />
        </>
      ) : (
        <img {...shared} src={src} className="figure-invert" />
      )}
    </button>
  );
  /* eslint-enable @next/next/no-img-element, jsx-a11y/alt-text */
}
