/**
 * Kết nối WebSocket tới máy chủ thống kê, cả trang dùng chung MỘT kết nối.
 * - Bài học gọi readPage() khi mở, trang /stats gọi watchLive().
 * - Ẩn tab hoặc để yên quá lâu thì báo ngừng đọc, thời gian đọc không bị tính khống.
 * - Mất kết nối thì tự nối lại, chờ lâu dần để không dồn dập khi máy chủ tắt.
 */
import { STATS_URL } from "./stats";

export type PageLive = { views: number; reading: number };
export type LivePage = { p: string; title: string; context: string; n: number };
export type Live = { reading: number; today: number; pages: LivePage[] };
export type ClickKind = "copy" | "open" | "download" | "link";

type Incoming =
  | ({ t: "page"; p: string } & PageLive)
  | ({ t: "live" } & Live)
  | { t: "pong" };

const PING_EVERY = 30_000;
const SILENT_LIMIT = 75_000; // không nhận được gì trong khoảng này: coi như đã đứt
const HIDDEN_LIMIT = 30_000; // tab ẩn quá lâu thì đóng hẳn kết nối
const RETRY_MAX = 5 * 60_000;
const VISITOR_KEY = "ithus-visitor";

/* =========================
   TRẠNG THÁI CHO REACT (useSyncExternalStore)
========================= */
const pages = new Map<string, PageLive>();
let live: Live | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const getPageLive = (path: string) => pages.get(path) ?? null;
export const getLive = () => live;

/* =========================
   KẾT NỐI
========================= */
let reading: { path: string; idleAfter: number } | null = null;
let watchers = 0;

let socket: WebSocket | null = null;
let failures = 0;
let lastMessage = 0;
let lastActivity = 0;
let idle = false;

let pingTimer: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

/** Mã ngẫu nhiên của trình duyệt này, chỉ để không đếm trùng một người. */
function visitorId() {
  let id: string | null = null;
  try {
    id = localStorage.getItem(VISITOR_KEY);
  } catch {
    // trình duyệt chặn lưu trữ: dùng mã tạm cho lần mở này
  }
  if (id) return id;

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(VISITOR_KEY, id);
  } catch {}
  return id;
}

function deviceType() {
  if (!matchMedia("(pointer: coarse)").matches) return "desktop";
  return Math.min(screen.width, screen.height) >= 600 ? "tablet" : "mobile";
}

function send(message: Record<string, string>) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function sendView() {
  if (reading && !idle && !document.hidden) send({ t: "view", p: reading.path });
}

function connect() {
  if (document.hidden || (!reading && watchers === 0)) return;
  clearTimeout(closeTimer);
  if (socket) return;
  clearTimeout(retryTimer);

  const ws = new WebSocket(`${STATS_URL.replace(/^http/, "ws")}/ws`);
  socket = ws;

  ws.onopen = () => {
    failures = 0;
    lastMessage = Date.now();
    send({ t: "hello", v: visitorId(), d: deviceType() });
    if (watchers > 0) send({ t: "watch" });
    sendView();
    pingTimer = setInterval(heartbeat, PING_EVERY);
  };
  ws.onmessage = (event) => {
    lastMessage = Date.now();
    receive(JSON.parse(event.data) as Incoming);
  };
  ws.onclose = () => dropped(ws);
}

function receive(message: Incoming) {
  if (message.t === "page") {
    pages.set(message.p, { views: message.views, reading: message.reading });
  } else if (message.t === "live") {
    live = message;
  } else {
    return;
  }
  notify();
}

/** Kết nối đã mất: giữ lại số lượt xem, bỏ số người đang đọc vì không còn đúng. */
function dropped(ws: WebSocket) {
  if (socket !== ws) return;
  socket = null;
  clearInterval(pingTimer);
  for (const [path, value] of pages) pages.set(path, { ...value, reading: 0 });
  live = null;
  notify();

  const wait = Math.min(RETRY_MAX, 1000 * 2 ** failures);
  failures++;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, wait * (0.75 + Math.random() / 2));
}

function disconnect() {
  const ws = socket;
  if (!ws) return;
  dropped(ws);
  clearTimeout(retryTimer);
  failures = 0;
  ws.close();
}

function heartbeat() {
  const now = Date.now();
  if (now - lastMessage > SILENT_LIMIT) {
    const ws = socket;
    if (ws) {
      dropped(ws);
      ws.close();
    }
    return;
  }
  if (reading && !idle && now - lastActivity > reading.idleAfter) {
    idle = true;
    send({ t: "leave" });
  }
  send({ t: "ping" });
}

/** Không còn ai cần thì đóng, nhưng chờ một chút phòng khi chỉ là chuyển bài. */
function release() {
  if (reading || watchers > 0) return;
  clearTimeout(closeTimer);
  closeTimer = setTimeout(disconnect, 5000);
}

/* =========================
   THEO DÕI TAB
========================= */
let listening = false;

function listen() {
  if (listening) return;
  listening = true;

  const active = () => {
    lastActivity = Date.now();
    if (idle) {
      idle = false;
      sendView();
    }
  };
  for (const type of ["pointermove", "pointerdown", "scroll", "keydown"]) {
    addEventListener(type, active, { passive: true });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      send({ t: "leave" });
      clearTimeout(closeTimer);
      closeTimer = setTimeout(disconnect, HIDDEN_LIMIT);
    } else {
      idle = false;
      lastActivity = Date.now();
      connect();
      sendView();
    }
  });
  // Đóng khi rời trang để nút Quay lại của trình duyệt vẫn mở được bản lưu sẵn
  addEventListener("pagehide", disconnect);
  addEventListener("pageshow", (e) => {
    if (e.persisted) connect();
  });
  addEventListener("online", () => {
    failures = 0;
    connect();
  });
}

/* =========================
   HÀM DÙNG TRONG COMPONENT
========================= */

/** Bắt đầu đọc một bài. Gọi hàm trả về khi rời bài. */
export function readPage(path: string, idleAfter: number) {
  const current = { path, idleAfter };
  reading = current;
  idle = false;
  lastActivity = Date.now();
  listen();
  connect();
  sendView();

  return () => {
    if (reading !== current) return;
    reading = null;
    send({ t: "leave" });
    release();
  };
}

/** Nhận số liệu trực tiếp cho trang /stats. */
export function watchLive() {
  watchers++;
  listen();
  connect();
  send({ t: "watch" });
  return () => {
    watchers--;
    release();
  };
}

export function trackClick(path: string, kind: ClickKind) {
  send({ t: "click", p: path, k: kind });
}
