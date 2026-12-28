package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"regexp"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"time"
)

// Trình thu thập không phải người đọc, không đếm. [^u] để chừa điện thoại hiệu CUBOT.
var botPattern = regexp.MustCompile(`(?i)(^|[^u])bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python-|go-http-client`)

// API là phần HTTP của máy chủ.
type API struct {
	config  Config
	store   *Store
	catalog *Catalog
	hub     *Hub
	log     *slog.Logger
	started time.Time

	requests *limiter // số yêu cầu theo IP
	cache    statsCache

	mu    sync.Mutex
	conns map[string]int // số websocket đang mở theo IP
}

func NewAPI(c Config, store *Store, catalog *Catalog, hub *Hub, log *slog.Logger) *API {
	return &API{
		config:   c,
		store:    store,
		catalog:  catalog,
		hub:      hub,
		log:      log,
		started:  time.Now(),
		requests: newLimiter(5, 300),
		conns:    map[string]int{},
	}
}

func (a *API) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("Máy chủ thống kê của itHUS đang chạy.\n"))
	})
	mux.HandleFunc("GET /healthz", a.health)
	mux.HandleFunc("GET /api/stats", a.stats)
	mux.HandleFunc("OPTIONS /api/", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("GET /ws", a.socket)
	return a.wrap(mux)
}

/* =========================
   LỚP BỌC CHUNG: giới hạn, CORS, log, bắt lỗi
========================= */

type ipKey struct{}

func clientIP(r *http.Request) string {
	ip, _ := r.Context().Value(ipKey{}).(string)
	return ip
}

func (a *API) wrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ip := realIP(r)
		r = r.WithContext(context.WithValue(r.Context(), ipKey{}, ip))
		rec := &recorder{ResponseWriter: w}

		defer func() {
			if v := recover(); v != nil {
				a.log.Error("lỗi khi xử lý yêu cầu", "path", r.URL.Path, "err", v, "stack", string(debug.Stack()))
				if rec.status == 0 {
					http.Error(rec, "internal error", http.StatusInternalServerError)
				}
			}
			level := slog.LevelInfo
			if r.URL.Path == "/healthz" || rec.status == http.StatusSwitchingProtocols {
				level = slog.LevelDebug // websocket đã có dòng "ngắt kết nối" riêng
			}
			a.log.Log(r.Context(), level, "yêu cầu", "method", r.Method, "path", r.URL.Path, "query", r.URL.RawQuery,
				"status", rec.status, "ms", time.Since(start).Milliseconds(), "ip", a.showIP(ip))
		}()

		h := rec.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Add("Vary", "Origin")
		if origin := r.Header.Get("Origin"); a.allowed(origin) {
			h.Set("Access-Control-Allow-Origin", origin)
			h.Set("Access-Control-Max-Age", "86400")
		}
		if !a.requests.Allow(limitKey(ip)) {
			h.Set("Retry-After", "10")
			http.Error(rec, "too many requests", http.StatusTooManyRequests)
			return
		}
		next.ServeHTTP(rec, r)
	})
}

func (a *API) allowed(origin string) bool {
	return origin != "" && slices.Contains(a.config.AllowedOrigins, strings.ToLower(origin))
}

func (a *API) showIP(ip string) string {
	if a.config.LogFullIP {
		return ip
	}
	return maskIP(ip)
}

// recorder nhớ mã trạng thái để ghi log.
type recorder struct {
	http.ResponseWriter
	status int
}

func (r *recorder) WriteHeader(code int) {
	if r.status == 0 {
		r.status = code
	}
	r.ResponseWriter.WriteHeader(code)
}

func (r *recorder) Write(p []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.ResponseWriter.Write(p)
}

func (r *recorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

// realIP lấy IP thật của người đọc. Chỉ tin CF-Connecting-IP khi yêu cầu đến từ
// chính máy này (cloudflared), vì ai kết nối thẳng cũng tự đặt được header đó.
func realIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	if addr.Unmap().IsLoopback() {
		if cf, err := netip.ParseAddr(strings.TrimSpace(r.Header.Get("CF-Connecting-IP"))); err == nil {
			addr = cf
		}
	}
	return addr.Unmap().WithZone("").String()
}

// limitKey gom IPv6 theo /64, vì một nhà mạng cấp cả dải /64 cho một thuê bao.
func limitKey(ip string) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil || addr.Is4() {
		return ip
	}
	prefix, err := addr.Prefix(64)
	if err != nil {
		return ip
	}
	return prefix.String()
}

/* =========================
   CÁC ĐƯỜNG DẪN
========================= */

func (a *API) health(w http.ResponseWriter, _ *http.Request) {
	connections, reading, today := a.hub.Counts()
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":          true,
		"version":     version(),
		"uptime":      int64(time.Since(a.started).Seconds()),
		"connections": connections,
		"reading":     reading,
		"today":       today,
	})
}

func (a *API) stats(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := Filter{Range: q.Get("range"), Subject: q.Get("subject"), Kind: q.Get("kind"), Path: q.Get("path")}
	if f.Range == "" {
		f.Range = "30d"
	}
	if _, ok := rangeDays[f.Range]; !ok {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "range phải là today, 7d, 30d, 90d, 365d hoặc all"})
		return
	}
	if f.Kind != "" && f.Kind != kindLesson && f.Kind != kindPDF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "kind phải là lesson hoặc pdf"})
		return
	}
	if !a.catalog.Known(f.Subject, f.Path) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "không có môn học hoặc bài này"})
		return
	}

	body, err := a.cache.get(f, func() ([]byte, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		out, err := a.store.Stats(ctx, f, time.Now())
		if err != nil {
			return nil, err
		}
		return json.Marshal(out)
	})
	if err != nil {
		a.log.Error("không tính được thống kê", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "không tính được thống kê"})
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	// private: Cloudflare không được lưu chung, vì header CORS khác nhau tùy trang gọi
	w.Header().Set("Cache-Control", "private, max-age=10")
	_, _ = w.Write(body)
}

func (a *API) socket(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if !a.allowed(r.Header.Get("Origin")) {
		a.log.Warn("từ chối kết nối từ trang lạ", "origin", r.Header.Get("Origin"), "ip", a.showIP(ip))
		http.Error(w, "origin not allowed", http.StatusForbidden)
		return
	}
	if ua := r.UserAgent(); ua == "" || botPattern.MatchString(ua) {
		http.Error(w, "not counted", http.StatusForbidden)
		return
	}

	key := limitKey(ip)
	a.mu.Lock()
	full := a.conns[key] >= a.config.MaxConnPerIP
	if !full {
		a.conns[key]++
	}
	a.mu.Unlock()
	if full {
		a.log.Warn("quá nhiều kết nối từ một IP", "ip", a.showIP(ip))
		http.Error(w, "too many connections", http.StatusTooManyRequests)
		return
	}
	defer func() {
		a.mu.Lock()
		if a.conns[key]--; a.conns[key] <= 0 {
			delete(a.conns, key)
		}
		a.mu.Unlock()
	}()

	a.hub.Serve(w, r, key, a.showIP(ip), a.config.AllowedOrigins)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

/* =========================
   NHỚ TẠM KẾT QUẢ THỐNG KÊ
========================= */

const (
	cacheFor  = 10 * time.Second
	cacheSize = 256
)

// statsCache giữ kết quả 10 giây, và khi nhiều người hỏi cùng lúc thì chỉ tính một lần.
type statsCache struct {
	mu    sync.Mutex
	items map[Filter]*cacheItem
}

type cacheItem struct {
	once sync.Once
	at   time.Time
	body []byte
	err  error
}

func (c *statsCache) get(f Filter, build func() ([]byte, error)) ([]byte, error) {
	now := time.Now()
	c.mu.Lock()
	it := c.items[f]
	if it == nil || now.Sub(it.at) > cacheFor {
		if c.items == nil || len(c.items) >= cacheSize {
			c.items = map[Filter]*cacheItem{}
		}
		it = &cacheItem{at: now}
		c.items[f] = it
	}
	c.mu.Unlock()

	it.once.Do(func() { it.body, it.err = build() })
	if it.err != nil {
		c.mu.Lock()
		if c.items[f] == it {
			delete(c.items, f)
		}
		c.mu.Unlock()
	}
	return it.body, it.err
}
