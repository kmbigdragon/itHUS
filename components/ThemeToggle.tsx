"use client";

import type { MouseEvent } from "react";
import { LuMoon, LuSun } from "react-icons/lu";
import { TOGGLE_THEME_EVENT } from "@/utils/theme";

/**
 * Nút đổi nền sáng, tối. Nền mới loang ra từ chỗ bấm nếu trình duyệt hỗ trợ.
 * Cả hai biểu tượng đều có sẵn trong HTML, CSS chọn cái cần hiện nên không lệch lúc hydrate.
 */
export function ThemeToggle() {
  function toggle(e: MouseEvent<HTMLButtonElement>) {
    const flip = () => {
      window.dispatchEvent(new Event(TOGGLE_THEME_EVENT));
    };
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !("startViewTransition" in document)) {
      flip();
      return;
    }

    const box = e.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    document
      .startViewTransition(flip)
      .ready.then(() =>
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0 at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 450,
            easing: "ease-out",
            pseudoElement: "::view-transition-new(root)",
          },
        ),
      )
      .catch(() => {}); // bấm liên tiếp thì lần trước bị huỷ, nền vẫn đổi đúng
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Đổi nền sáng, tối"
      title="Đổi nền sáng, tối"
      className="cursor-pointer rounded-lg p-2 text-base/80 transition-colors hover:bg-base/10 hover:text-base"
    >
      <LuSun aria-hidden size={20} className="hidden dark:block" />
      <LuMoon aria-hidden size={20} className="dark:hidden" />
    </button>
  );
}
