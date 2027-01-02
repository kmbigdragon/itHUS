"use client";

import { useEffect, useRef, useState } from "react";
import { LuX } from "react-icons/lu";

type Picture = { src: string; alt: string; invert: boolean; width: number };

/** Trên màn hình lớn hình phóng vừa khung; trên điện thoại giữ cỡ gốc để đọc được chữ, vuốt để xem hết. */
function zoomedWidth(img: HTMLImageElement) {
  const fit = Math.min(
    (window.innerWidth * 0.94) / img.naturalWidth,
    (window.innerHeight * 0.86) / img.naturalHeight,
  );
  return Math.round(img.naturalWidth * Math.max(1, fit));
}

/** Khung xem hình lớn, dùng chung cho mọi hình trong bài. */
export function FigureZoom() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picture, setPicture] = useState<Picture | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const button = (e.target as Element).closest("[data-zoom]");
      // Hình có hai bản sáng, tối: lấy bản đang hiện
      const img = [...(button?.querySelectorAll("img") ?? [])].find(
        (i) => i.offsetWidth > 0,
      );
      if (!img?.naturalWidth) return;
      setPicture({
        src: img.src,
        alt: img.alt,
        invert: img.classList.contains("figure-invert"),
        width: zoomedWidth(img),
      });
      dialog.current?.showModal();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Xem hình lớn"
      onClick={(e) => {
        // Bấm ra ngoài hình là đóng
        if (!(e.target instanceof HTMLImageElement)) dialog.current?.close();
      }}
      onClose={() => setPicture(null)}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-auto overscroll-contain bg-page backdrop:bg-black/60"
    >
      {picture && (
        <div className="flex min-h-full w-max min-w-full items-center justify-center py-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={picture.src}
            alt={picture.alt}
            style={{ width: picture.width }}
            className={`max-w-none ${picture.invert ? "figure-invert" : ""}`}
          />
        </div>
      )}
      <button
        type="button"
        aria-label="Đóng"
        className="fixed top-3 right-3 cursor-pointer rounded-full bg-band-raised p-2.5 text-base shadow-lg"
      >
        <LuX aria-hidden size={20} />
      </button>
    </dialog>
  );
}
