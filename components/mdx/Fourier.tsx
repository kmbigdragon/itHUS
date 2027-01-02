/* Chuỗi Fourier của sóng vuông: các vòng tròn quay nối đuôi nhau, đầu mút cuối cùng vẽ ra sóng.
   Mọi chuyển động là transform nên GPU tự lo. Đơn vị là em: đổi cỡ bằng font-size. */

const HARMONICS = [1, 3, 5, 7];
const PERIOD = 8; // giây
const WAVELENGTH = 9;
const WAVES = 8; // số chu kỳ vẽ sẵn, đủ dài cho khung rộng nhất
const START = 5; // khoảng cách từ tâm đến chỗ sóng bắt đầu
const radius = (k: number) => 2 / k;

const wave = Array.from({ length: WAVES * 64 + 1 }, (_, i) => {
  const x = (i / 64) * WAVELENGTH;
  const y = HARMONICS.reduce(
    (sum, k) => sum + radius(k) * Math.sin((k * i * Math.PI) / 32),
    0,
  );
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
}).join("L");

/** Đoạn nối từ đầu mút sang sóng: luôn ngang bằng đầu mút nên phải tính sẵn từng vị trí */
const link = Array.from({ length: 97 }, (_, i) => {
  const angle = (i / 96) * Math.PI * 2;
  const x = HARMONICS.reduce((sum, k) => sum + radius(k) * Math.cos(k * angle), 0);
  const y = HARMONICS.reduce((sum, k) => sum - radius(k) * Math.sin(k * angle), 0);
  return `${((i / 96) * 100).toFixed(2)}%{transform:translate(${x.toFixed(2)}em,${y.toFixed(2)}em) scaleX(${(START - x).toFixed(2)})}`;
}).join("");

function Arm({ level = 0 }: { level?: number }) {
  const r = radius(HARMONICS[level]);
  // Vòng con đã quay theo vòng mẹ, nên chỉ cần quay thêm phần chênh lệch (luôn là 2 lần)
  return (
    <span
      className="fourier-arm loop"
      style={{ animationDuration: `${level === 0 ? PERIOD : PERIOD / 2}s` }}
    >
      <span
        className="absolute rounded-full border border-current opacity-35"
        style={{ width: `${2 * r}em`, height: `${2 * r}em`, left: `${-r}em`, top: `${-r}em` }}
      />
      <span
        className="absolute -top-px left-0 h-0.5 bg-current opacity-80"
        style={{ width: `${r}em` }}
      />
      <span className="absolute top-0" style={{ left: `${r}em` }}>
        {level + 1 < HARMONICS.length ? (
          <Arm level={level + 1} />
        ) : (
          <span className="absolute -top-1 -left-1 size-2 rounded-full bg-current" />
        )}
      </span>
    </span>
  );
}

export function Fourier() {
  return (
    <div
      aria-hidden
      className="pointer-events-none relative my-6 h-[6.8em] overflow-hidden text-[0.75rem] text-accent mask-[linear-gradient(90deg,#000_60%,transparent)] sm:text-[1.25rem]"
    >
      <style href="fourier-link" precedence="default">
        {`@keyframes fourier-link{${link}}`}
      </style>
      <div className="absolute top-1/2 left-[3.4em]">
        <Arm />
        <span
          className="loop absolute top-0 left-0 h-px w-[1em] origin-left bg-current opacity-50"
          style={{ animation: `fourier-link ${PERIOD}s linear infinite` }}
        />
      </div>
      <div
        className="absolute inset-y-0 right-0 overflow-hidden"
        style={{ left: `${3.4 + START}em` }}
      >
        <svg
          viewBox={`0 -3.4 ${WAVES * WAVELENGTH} 6.8`}
          className="fourier-wave loop fill-none stroke-current"
          style={{
            width: `${WAVES * WAVELENGTH}em`,
            animationDuration: `${PERIOD}s`,
            ["--wavelength" as string]: `${WAVELENGTH}em`,
          }}
        >
          <path d={`M${wave}`} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
