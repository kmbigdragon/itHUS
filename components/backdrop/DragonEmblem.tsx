/** Nửa phải của đầu rồng, trục giữa là x = 0. Nửa trái là hình soi gương */
const HALF = [
  "M0 24L24 130L84 232L72 318L26 462L0 462", // mào
  "M0 120L36 262L0 396", // ngọc
  "M25 132L60 84L122 104L196 212", // mảnh giáp sau mào
  "M76 313L476 -24L264 352L222 486L204 474L236 340L476 -24", // sừng
  "M236 340L72 548L42 636L0 646", // mày, sống mũi
  "M26 462L66 482L72 548M66 482L236 340",
  "M204 474L104 622L58 752L0 784M104 622L124 706L58 752", // má, mép
  "M222 486L212 596L134 776L0 1000", // hàm
  "M228 466L286 446L372 520L196 920L122 796M372 520L318 540L256 664L146 742M318 540L220 506", // giáp ốp hàm
  "M52 755L56 832L26 769", // nanh
  "M24 712L50 690", // mũi
].join("");

/** Viền ngoài của nửa phải, tô màu nền trang để lưới vảy không lọt vào trong hình.
    Lấn qua trục giữa một chút cho hai nửa khít nhau */
const OUTLINE =
  "M-4 24H0L24 130L60 84L122 104L196 212L476 -24L264 352L228 466L286 446L372 520L196 920L122 796L0 1000H-4Z";

/**
 * Nền trang môn học: đầu rồng góc cạnh nét mảnh, nhìn thẳng, trên lưới vảy mờ. Cả hai đứng yên giữa màn hình,
 * thẻ môn học cuộn qua phía trước. Phần tử cha phải có class pin-clip để hình không tràn xuống chân trang,
 * và đặt biến --scene bằng màu nền.
 */
export function DragonEmblem() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-16 bottom-0 -z-10 text-secondary dark:text-accent"
    >
      <div className="scales absolute inset-0 opacity-10" />
      <svg
        viewBox="-486 -34 972 1044"
        className="absolute inset-0 size-full px-3 py-[4svh]"
      >
        <path id="dragon-outline" d={OUTLINE} fill="var(--scene)" />
        <use href="#dragon-outline" transform="scale(-1 1)" />
        <g id="dragon-half">
          <path
            className="opacity-40 dark:opacity-50"
            d={HALF}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeMiterlimit={9}
            vectorEffect="non-scaling-stroke"
          />
          <path d="M90 556L184 438L190 494L120 548Z" fill="currentColor" className="opacity-40 dark:opacity-50" />
        </g>
        <use href="#dragon-half" transform="scale(-1 1)" />
      </svg>
    </div>
  );
}
