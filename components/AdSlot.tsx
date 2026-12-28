"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { ADSENSE_CLIENT, AD_SLOTS } from "@/utils/ads";

declare global {
  interface Window {
    adsbygoogle?: object[];
  }
}

function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function AdUnit({ slot }: { slot: string }) {
  const pushed = useRef(false);

  useEffect(() => {
    if (pushed.current) return;
    pushed.current = true;
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }, []);

  return (
    <div className="group has-[ins[data-ad-status=unfilled]]:hidden">
      <p className="mb-1 hidden text-center text-xs text-primary/50 group-has-[ins[data-ad-status=filled]]:block">
        Quảng cáo
      </p>
      <ins
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}

type Props = {
  position: keyof typeof AD_SLOTS;
  /** Màn hình hẹp hơn mức này thì không tạo quảng cáo, cũng không gửi yêu cầu tới Google. */
  minWidth?: number;
  className?: string;
};

export function AdSlot({ position, minWidth = 0, className }: Props) {
  const visible = useMinWidth(minWidth);
  const slot = AD_SLOTS[position];
  if (!ADSENSE_CLIENT || !slot || !visible) return null;

  return (
    <div className={className}>
      <AdUnit slot={slot} />
    </div>
  );
}
