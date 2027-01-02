/* Vệt sáng chạy dọc một đường gấp khúc (dùng ở Circuit).
   Khung chứa phải đặt biến CSS --u là cỡ thật của 1 đơn vị toạ độ. */

export type Trace = [x: number, y: number][];

const TAIL = [0.9, 0.6, 0.36, 0.2, 0.1]; // độ sáng từ đầu đến cuối vệt
const TAIL_GAP = 0.05; // giây

/**
 * Keyframes cho một lượt chạy: đi với tốc độ đều (đơn vị mỗi giây) rồi tắt, nghỉ đến hết cycle giây.
 * end là phần trăm của chu kỳ lúc vệt sáng tới cuối đường.
 */
export function travel(name: string, trace: Trace, speed: number, cycle: number) {
  const percent = (walked: number) => (walked / speed / cycle) * 100;
  const at = ([x, y]: Trace[number], p: number, angle: number) =>
    `${p.toFixed(2)}%{transform:translate(calc(${x}*var(--u)),calc(${y}*var(--u))) rotate(${angle.toFixed()}deg)}`;

  let walked = 0;
  const moves = trace.slice(1).map((to, k) => {
    const [dx, dy] = [to[0] - trace[k][0], to[1] - trace[k][1]];
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    // Sang đoạn mới thì xoay vệt sáng ngay tại đỉnh
    const from = percent(walked) + (k > 0 ? 0.05 : 0);
    walked += Math.hypot(dx, dy);
    return at(trace[k], from, angle) + at(to, percent(walked), angle);
  });
  const end = percent(walked);

  return {
    css: `@keyframes ${name}{0%,${(end + 0.1).toFixed(2)}%,100%{opacity:0}${(end * 0.1).toFixed(2)}%,${end.toFixed(2)}%{opacity:var(--glow)}${moves.join("")}}`,
    end,
  };
}

export function Signal({ name, cycle, delay }: { name: string; cycle: number; delay: number }) {
  return TAIL.map((glow, k) => (
    <span
      key={k}
      className="signal loop"
      style={{
        ["--glow" as string]: glow,
        animationName: name,
        animationDuration: `${cycle.toFixed(2)}s`,
        animationDelay: `${(delay + k * TAIL_GAP).toFixed(2)}s`,
      }}
    />
  ));
}
