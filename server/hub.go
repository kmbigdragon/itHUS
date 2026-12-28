package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"sync"
	"time"

	"github.com/coder/websocket"
)

const (
	// Trình duyệt gửi ping mỗi 30 giây, im lặng quá mốc này coi như đã mất kết nối
	idleTimeout  = 75 * time.Second
	writeTimeout = 10 * time.Second
	flushEvery   = time.Minute
	maxLivePages = 20
)

var (
	visitorPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
	deviceNames    = []string{"desktop", "tablet", "mobile"}
	clickNames     = []string{"copy", "open", "download", "link"}
)

// inMessage là tin từ trình duyệt.
//
//	{"t":"hello","v":"<mã ngẫu nhiên>","d":"mobile"}  gửi đầu tiên
//	{"t":"view","p":"/subjects/..."}                  bắt đầu đọc một bài
//	{"t":"leave"}                                     rời bài, ẩn tab hoặc để yên quá lâu
//	{"t":"click","p":"/subjects/...","k":"copy"}
//	{"t":"watch"}                                     nhận số liệu trực tiếp cho dashboard
//	{"t":"ping"}
type inMessage struct {
	Type    string `json:"t"`
	Visitor string `json:"v"`
	Device  string `json:"d"`
	Path    string `json:"p"`
	Kind    string `json:"k"`
}

// pageMessage báo số lượt xem và số người đang đọc của một bài.
type pageMessage struct {
	Type    string `json:"t"`
	Path    string `json:"p"`
	Views   int64  `json:"views"`
	Reading int    `json:"reading"`
}

type LivePage struct {
	Path    string `json:"p"`
	Title   string `json:"title"`
	Context string `json:"context"`
	Reading int    `json:"n"`
}

// Live là số liệu trực tiếp gửi cho dashboard.
type Live struct {
	Type    string     `json:"t"`
	Reading int        `json:"reading"`
	Today   int64      `json:"today"`
	Pages   []LivePage `json:"pages"`
}

// client là một tab trình duyệt.
type client struct {
	conn *websocket.Conn
	ip   string // dạng để ghi log
	key  string // khóa để giới hạn theo IP
	send chan []byte

	// Chỉ luồng đọc của chính client này dùng
	visitor int64
	hello   bool
	device  string
	views   int

	// Được hub.mu bảo vệ
	page     *Page // nil là không đọc bài nào
	visit    int64 // 0 là không ghi thời gian (vượt giới hạn)
	since    time.Time
	lastSeen time.Time
	watching bool
	closed   bool
}

// room là những người đang đọc một bài. Một người mở nhiều tab chỉ tính một.
type room struct {
	page    *Page
	tabs    map[*client]struct{}
	readers map[int64]int // mã người đọc -> số tab
}

// Hub giữ mọi kết nối và gửi số liệu mới cho đúng nơi cần.
type Hub struct {
	store   *Store
	catalog *Catalog
	log     *slog.Logger
	now     func() time.Time
	quota   *limiter // số lượt xem mới theo IP
	clicks  *limiter // số lượt bấm theo IP
	active  sync.WaitGroup

	mu       sync.Mutex
	clients  map[*client]struct{}
	rooms    map[int64]*room
	views    map[int64]int64 // lượt xem mới hơn số trong catalog
	readers  map[int64]int
	dirty    map[int64]struct{}
	live     bool // số liệu trực tiếp đã thay đổi
	day      int64
	today    int64
	peak     int
	stopping bool
}

func NewHub(ctx context.Context, c Config, store *Store, catalog *Catalog, log *slog.Logger) (*Hub, error) {
	h := &Hub{
		store:   store,
		catalog: catalog,
		log:     log,
		now:     time.Now,
		quota:   newLimiter(float64(c.ViewsPerHour)/3600, float64(c.ViewsPerHour)),
		clicks:  newLimiter(float64(c.ViewsPerHour)/3600, float64(c.ViewsPerHour)),
		clients: map[*client]struct{}{},
		rooms:   map[int64]*room{},
		views:   map[int64]int64{},
		readers: map[int64]int{},
		dirty:   map[int64]struct{}{},
	}
	now := h.now()
	h.day = store.day(now)
	var err error
	h.today, h.peak, err = store.TodayCounters(ctx, now)
	return h, err
}

/* =========================
   MỘT KẾT NỐI
========================= */

// Serve phục vụ một kết nối cho tới khi nó đóng.
func (h *Hub) Serve(w http.ResponseWriter, r *http.Request, key, ip string, origins []string) {
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: origins})
	if err != nil {
		h.log.Debug("không mở được websocket", "ip", ip, "err", err)
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(4096)

	opened := h.now()
	c := &client{conn: conn, ip: ip, key: key, send: make(chan []byte, 16), lastSeen: opened}
	if !h.add(c) {
		_ = conn.Close(websocket.StatusGoingAway, "server stopping")
		return
	}
	defer h.active.Done()

	// r.Context() không dùng được sau khi kết nối đã chuyển sang websocket
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go c.writeLoop(ctx)

	err = h.readLoop(ctx, c)

	end := h.now()
	if errors.Is(err, context.DeadlineExceeded) {
		end = c.lastSeen // mất mạng: chỉ tính tới lần cuối còn tín hiệu
	}
	h.remove(c, end)
	h.log.Info("ngắt kết nối", "ip", ip, "giay", int(end.Sub(opened).Seconds()), "luot_moi", c.views, "ma", int(websocket.CloseStatus(err)))
}

func (c *client) writeLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case msg := <-c.send:
			wctx, cancel := context.WithTimeout(ctx, writeTimeout)
			err := c.conn.Write(wctx, websocket.MessageText, msg)
			cancel()
			if err != nil {
				_ = c.conn.CloseNow()
				return
			}
		}
	}
}

func (h *Hub) readLoop(ctx context.Context, c *client) error {
	pace := newLimiter(5, 40)
	for {
		rctx, cancel := context.WithTimeout(ctx, idleTimeout)
		typ, raw, err := c.conn.Read(rctx)
		cancel()
		if err != nil {
			return err
		}
		if !pace.Allow("") {
			h.log.Warn("gửi tin quá nhanh, ngắt kết nối", "ip", c.ip)
			return c.conn.Close(websocket.StatusPolicyViolation, "too many messages")
		}
		var m inMessage
		if typ != websocket.MessageText || json.Unmarshal(raw, &m) != nil {
			return c.conn.Close(websocket.StatusPolicyViolation, "bad message")
		}

		h.mu.Lock()
		c.lastSeen = h.now()
		h.mu.Unlock()
		h.handle(ctx, c, m)
	}
}

func (h *Hub) handle(ctx context.Context, c *client, m inMessage) {
	switch m.Type {
	case "ping":
		h.push(c, map[string]string{"t": "pong"})

	case "hello":
		if c.hello || !visitorPattern.MatchString(m.Visitor) {
			return
		}
		c.hello = true
		c.visitor = h.store.VisitorID(m.Visitor)
		if slices.Contains(deviceNames, m.Device) {
			c.device = m.Device
		}

	case "view":
		if c.hello {
			h.view(ctx, c, m.Path)
		}

	case "leave":
		h.leave(c, h.now())

	case "click":
		if !c.hello || !slices.Contains(clickNames, m.Kind) || !h.clicks.Allow(c.key) {
			return
		}
		page := h.catalog.Find(ctx, m.Path)
		if page == nil {
			return
		}
		if err := h.store.AddClick(ctx, page.ID, m.Kind, h.now()); err != nil {
			h.log.Error("không ghi được lượt bấm", "err", err)
			return
		}
		h.log.Debug("lượt bấm", "loai", m.Kind, "bai", page.Path)

	case "watch":
		h.mu.Lock()
		c.watching = true
		msg := h.liveMessage()
		h.mu.Unlock()
		h.push(c, msg)
	}
}

func (h *Hub) view(ctx context.Context, c *client, path string) {
	page := h.catalog.Find(ctx, path)
	if page == nil {
		h.log.Debug("bỏ qua đường dẫn lạ", "ip", c.ip, "bai", path)
		h.leave(c, h.now())
		return
	}
	h.mu.Lock()
	same := c.page != nil && c.page.ID == page.ID
	h.mu.Unlock()
	if same {
		return
	}
	now := h.now()
	h.leave(c, now)

	visit, counted, err := h.store.StartVisit(ctx, page.ID, c.visitor, c.device, now, func() bool { return h.quota.Allow(c.key) })
	if err != nil {
		h.log.Error("không ghi được lượt xem", "bai", page.Path, "err", err)
		return
	}
	if visit == 0 {
		h.log.Warn("vượt giới hạn lượt xem mỗi giờ", "ip", c.ip)
	}

	h.mu.Lock()
	if c.closed {
		h.mu.Unlock()
		return
	}
	h.rollDay(now)
	if h.views[page.ID] < page.Views {
		h.views[page.ID] = page.Views
	}
	if counted {
		c.views++
		h.today++
		h.views[page.ID]++
	}
	rm := h.rooms[page.ID]
	if rm == nil {
		rm = &room{page: page, tabs: map[*client]struct{}{}, readers: map[int64]int{}}
		h.rooms[page.ID] = rm
	}
	rm.tabs[c] = struct{}{}
	rm.readers[c.visitor]++
	h.readers[c.visitor]++
	c.page, c.visit, c.since = page, visit, now
	h.dirty[page.ID] = struct{}{}
	h.live = true
	msg := h.pageMessage(rm)
	h.mu.Unlock()

	h.push(c, msg)
	if counted {
		h.log.Info("lượt xem mới", "bai", page.Path, "tong", msg.Views, "thiet_bi", c.device, "ip", c.ip)
	}
}

// leave kết thúc việc đọc bài hiện tại và ghi số giây đã đọc.
func (h *Hub) leave(c *client, end time.Time) {
	h.mu.Lock()
	item, ok := c.elapsed(end)
	if c.page != nil {
		id := c.page.ID
		if rm := h.rooms[id]; rm != nil {
			delete(rm.tabs, c)
			decrease(rm.readers, c.visitor)
			if len(rm.tabs) == 0 {
				delete(h.rooms, id)
			}
		}
		decrease(h.readers, c.visitor)
		c.page, c.visit = nil, 0
		h.dirty[id] = struct{}{}
		h.live = true
	}
	h.mu.Unlock()

	if ok {
		h.saveTime(item)
	}
}

func decrease(m map[int64]int, key int64) {
	if m[key]--; m[key] <= 0 {
		delete(m, key)
	}
}

// elapsed lấy số giây chưa ghi của lượt đang đọc. Gọi khi đang giữ hub.mu.
func (c *client) elapsed(end time.Time) (readTime, bool) {
	if c.page == nil || c.visit == 0 {
		return readTime{}, false
	}
	seconds := int64(end.Sub(c.since) / time.Second)
	if seconds <= 0 {
		return readTime{}, false
	}
	c.since = c.since.Add(time.Duration(seconds) * time.Second)
	return readTime{visit: c.visit, seconds: seconds, at: end.Unix()}, true
}

func (h *Hub) saveTime(items ...readTime) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := h.store.AddReadTime(ctx, items...); err != nil {
		h.log.Error("không ghi được thời gian đọc", "err", err)
	}
}

func (h *Hub) add(c *client) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.stopping {
		return false
	}
	h.clients[c] = struct{}{}
	h.active.Add(1)
	return true
}

func (h *Hub) remove(c *client, end time.Time) {
	h.leave(c, end)
	h.mu.Lock()
	c.closed = true
	delete(h.clients, c)
	h.mu.Unlock()
}

/* =========================
   GỬI SỐ LIỆU
========================= */

func (h *Hub) push(c *client, msg any) {
	raw, err := json.Marshal(msg)
	if err != nil {
		h.log.Error("không tạo được tin", "err", err)
		return
	}
	c.enqueue(raw)
}

// enqueue không bao giờ chờ. Trình duyệt nhận quá chậm thì bị ngắt, nó sẽ tự kết nối lại.
func (c *client) enqueue(raw []byte) {
	select {
	case c.send <- raw:
	default:
		go c.conn.CloseNow()
	}
}

func (h *Hub) pageMessage(rm *room) pageMessage {
	return pageMessage{Type: "page", Path: rm.page.Path, Views: h.views[rm.page.ID], Reading: len(rm.readers)}
}

func (h *Hub) liveMessage() Live {
	h.rollDay(h.now())
	live := Live{Type: "live", Reading: len(h.readers), Today: h.today, Pages: make([]LivePage, 0, len(h.rooms))}
	for _, rm := range h.rooms {
		live.Pages = append(live.Pages, LivePage{Path: rm.page.Path, Title: rm.page.Title, Context: rm.page.Context, Reading: len(rm.readers)})
	}
	slices.SortFunc(live.Pages, func(a, b LivePage) int {
		return cmp.Or(cmp.Compare(b.Reading, a.Reading), cmp.Compare(a.Path, b.Path))
	})
	if len(live.Pages) > maxLivePages {
		live.Pages = live.Pages[:maxLivePages]
	}
	return live
}

// rollDay đặt lại bộ đếm trong ngày khi qua nửa đêm. Gọi khi đang giữ hub.mu.
func (h *Hub) rollDay(now time.Time) {
	if day := h.store.day(now); day != h.day {
		h.day, h.today, h.peak = day, 0, 0
		h.live = true
	}
}

// broadcast gửi các thay đổi đã dồn lại, mỗi giây một lần là đủ mượt.
func (h *Hub) broadcast(ctx context.Context) {
	now := h.now()
	h.mu.Lock()
	h.rollDay(now)

	for id := range h.dirty {
		if rm := h.rooms[id]; rm != nil {
			raw, _ := json.Marshal(h.pageMessage(rm))
			for c := range rm.tabs {
				c.enqueue(raw)
			}
		}
	}
	clear(h.dirty)

	peak := 0
	if h.live {
		h.live = false
		var raw []byte
		for c := range h.clients {
			if !c.watching {
				continue
			}
			if raw == nil {
				raw, _ = json.Marshal(h.liveMessage())
			}
			c.enqueue(raw)
		}
		if len(h.readers) > h.peak {
			h.peak = len(h.readers)
			peak = h.peak
		}
	}
	h.mu.Unlock()

	if peak > 0 {
		if err := h.store.SavePeak(ctx, peak, now); err != nil {
			h.log.Error("không ghi được mức cao nhất", "err", err)
		}
	}
}

// flush ghi thời gian đọc của những người còn đang đọc,
// nhờ vậy máy có tắt đột ngột cũng chỉ mất khoảng một phút số liệu.
func (h *Hub) flush() {
	h.mu.Lock()
	var items []readTime
	for c := range h.clients {
		if item, ok := c.elapsed(c.lastSeen); ok {
			items = append(items, item)
		}
	}
	h.mu.Unlock()
	h.saveTime(items...)
}

func (h *Hub) Run(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	flush := time.NewTicker(flushEvery)
	defer flush.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			h.broadcast(ctx)
		case <-flush.C:
			h.flush()
		}
	}
}

// Counts trả về số kết nối, số người đang đọc và lượt xem trong ngày.
func (h *Hub) Counts() (connections, reading int, today int64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.rollDay(h.now())
	return len(h.clients), len(h.readers), h.today
}

// Stop ghi nốt thời gian đọc rồi đóng mọi kết nối.
func (h *Hub) Stop() {
	h.mu.Lock()
	h.stopping = true
	list := make([]*client, 0, len(h.clients))
	for c := range h.clients {
		c.closed = true // từ đây không nhận thêm lượt đọc nào
		list = append(list, c)
	}
	h.mu.Unlock()

	now := h.now()
	for _, c := range list {
		h.leave(c, now)
		go c.conn.Close(websocket.StatusGoingAway, "server stopping")
	}
	h.active.Wait()
}
