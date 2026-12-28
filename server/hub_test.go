package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

const (
	testOrigin = "https://ithus.example"
	testUA     = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36"
	lessonA    = "/subjects/a/1"
	lessonB    = "/subjects/b/1"
)

// site giả lập /api/search của itHUS.
type site struct {
	mu    sync.Mutex
	paths []string
}

func (s *site) ServeHTTP(w http.ResponseWriter, _ *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var items []map[string]string
	for _, p := range s.paths {
		items = append(items, map[string]string{"title": p, "href": p, "kind": "lesson", "context": ""})
	}
	_ = json.NewEncoder(w).Encode(items)
}

type fixture struct {
	t    *testing.T
	srv  *Server
	site *site
	url  string
}

func start(t *testing.T) *fixture {
	t.Helper()
	t.Parallel()
	f := &fixture{t: t, site: &site{paths: []string{lessonA, lessonB}}}
	web := httptest.NewServer(f.site)
	t.Cleanup(web.Close)

	values := map[string]string{
		"ITHUS_ADDR": "127.0.0.1:0", "ITHUS_SITE_URL": testOrigin, "ITHUS_CATALOG_URL": web.URL, "ITHUS_LOG_LEVEL": "debug",
	}
	c, err := parseConfig(t.TempDir(), func(k string) string { return values[k] })
	if err != nil {
		t.Fatal(err)
	}
	// Cổng 0: hệ điều hành tự chọn, nên phải biết cổng thật trước khi kết nối
	port := httptest.NewServer(http.NotFoundHandler())
	c.Addr = port.Listener.Addr().String()
	port.Close()

	if f.srv, err = Launch(c, false); err != nil {
		t.Fatal(err)
	}
	f.url = "http://" + c.Addr
	t.Cleanup(f.stop)
	f.wait("tải xong danh sách bài", func() bool { return f.srv.hub.catalog.lookup(lessonA) != nil })
	return f
}

func (f *fixture) stop() {
	if f.srv != nil {
		if err := f.srv.Shutdown(); err != nil {
			f.t.Error(err)
		}
		f.srv = nil
	}
}

func (f *fixture) wait(what string, ok func() bool) {
	f.t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		if ok() {
			return
		}
	}
	f.t.Fatalf("chờ quá lâu: %s", what)
}

type tab struct {
	t    *testing.T
	conn *websocket.Conn
}

func (f *fixture) dial(origin, ua string) (*websocket.Conn, *http.Response, error) {
	return websocket.Dial(f.t.Context(), f.url+"/ws", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}, "User-Agent": {ua}}})
}

func (f *fixture) open(visitor string) *tab {
	f.t.Helper()
	conn, _, err := f.dial(testOrigin, testUA)
	if err != nil {
		f.t.Fatal(err)
	}
	f.t.Cleanup(func() { _ = conn.CloseNow() })
	b := &tab{f.t, conn}
	if visitor != "" {
		b.send(inMessage{Type: "hello", Visitor: visitor, Device: "mobile"})
	}
	return b
}

func (b *tab) send(m inMessage) {
	b.t.Helper()
	if err := wsjson.Write(b.t.Context(), b.conn, m); err != nil {
		b.t.Fatal(err)
	}
}

// until đọc tin cho tới khi gặp tin thỏa điều kiện.
func (b *tab) until(what string, ok func(m map[string]any) bool) map[string]any {
	b.t.Helper()
	ctx, cancel := context.WithTimeout(b.t.Context(), 5*time.Second)
	defer cancel()
	for {
		var m map[string]any
		if err := wsjson.Read(ctx, b.conn, &m); err != nil {
			b.t.Fatalf("chờ %s: %v", what, err)
		}
		if ok(m) {
			return m
		}
	}
}

func (b *tab) untilPage(path string, views, reading float64) {
	b.t.Helper()
	b.until("số liệu của "+path, func(m map[string]any) bool {
		return m["t"] == "page" && m["p"] == path && m["views"] == views && m["reading"] == reading
	})
}

func visitorName(n int) string { return strings.Repeat(string(rune('a'+n)), 20) }

func TestReadersSeeEachOther(t *testing.T) {
	f := start(t)
	first := f.open(visitorName(0))
	first.send(inMessage{Type: "view", Path: lessonA})
	first.untilPage(lessonA, 1, 1)

	second := f.open(visitorName(1))
	second.send(inMessage{Type: "view", Path: lessonA})
	second.untilPage(lessonA, 2, 2)
	first.untilPage(lessonA, 2, 2)

	// Cùng một người mở thêm tab: không thêm lượt xem, không thêm người đọc
	again := f.open(visitorName(1))
	again.send(inMessage{Type: "view", Path: lessonA})
	again.untilPage(lessonA, 2, 2)

	board := f.open("")
	board.send(inMessage{Type: "watch"})
	board.until("số liệu trực tiếp", func(m map[string]any) bool {
		return m["t"] == "live" && m["reading"] == 2.0 && m["today"] == 2.0 && len(m["pages"].([]any)) == 1
	})

	// Chuyển bài: bài cũ bớt người, bài mới thêm lượt
	second.send(inMessage{Type: "view", Path: lessonB})
	second.untilPage(lessonB, 1, 1)
	board.until("hai bài đang có người đọc", func(m map[string]any) bool {
		return m["t"] == "live" && m["today"] == 3.0 && len(m["pages"].([]any)) == 2
	})
	_ = again.conn.Close(websocket.StatusNormalClosure, "")
	first.untilPage(lessonA, 2, 1)
}

func TestReadingTimeAndClicksAreSaved(t *testing.T) {
	f := start(t)
	b := f.open(visitorName(0))
	b.send(inMessage{Type: "view", Path: lessonA})
	b.untilPage(lessonA, 1, 1)
	b.send(inMessage{Type: "click", Path: lessonA, Kind: "copy"})
	b.send(inMessage{Type: "click", Path: lessonA, Kind: "lạ"})
	time.Sleep(1200 * time.Millisecond)
	b.send(inMessage{Type: "leave"})
	b.send(inMessage{Type: "ping"})
	b.until("pong", func(m map[string]any) bool { return m["t"] == "pong" })

	out, err := f.srv.store.Stats(t.Context(), Filter{Range: "all"}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if out.Totals.Seconds < 1 || out.Totals.Seconds > 3 || out.Totals.Clicks != 1 {
		t.Errorf("Totals = %+v", out.Totals)
	}
	if len(out.Devices) != 1 || out.Devices[0].Name != "mobile" {
		t.Errorf("Devices = %+v", out.Devices)
	}
}

func TestShutdownSavesReadersInProgress(t *testing.T) {
	f := start(t)
	b := f.open(visitorName(0))
	b.send(inMessage{Type: "view", Path: lessonA})
	b.untilPage(lessonA, 1, 1)
	time.Sleep(1200 * time.Millisecond)

	config := f.srv.config
	go func() { // đọc tới khi đóng, để trả lời khung đóng như trình duyệt
		for {
			if _, _, err := b.conn.Read(context.Background()); err != nil {
				return
			}
		}
	}()
	f.stop()

	s, err := OpenStore(config)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	out, err := s.Stats(t.Context(), Filter{Range: "all"}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if out.Totals.Views != 1 || out.Totals.Seconds < 1 {
		t.Errorf("tắt máy chủ làm mất số liệu: %+v", out.Totals)
	}
}

func TestUnknownPathsAreIgnored(t *testing.T) {
	f := start(t)
	b := f.open(visitorName(0))
	for _, p := range []string{"/subjects/khong/co", "/", "", "/subjects/" + strings.Repeat("x", 2000)} {
		b.send(inMessage{Type: "view", Path: p})
	}
	b.send(inMessage{Type: "ping"})
	b.until("pong", func(m map[string]any) bool {
		if m["t"] == "page" {
			t.Errorf("đã đếm đường dẫn không có thật: %v", m)
		}
		return m["t"] == "pong"
	})
	out, _ := f.srv.store.Stats(t.Context(), Filter{Range: "all"}, time.Now())
	if out.Totals.Views != 0 {
		t.Errorf("Views = %d", out.Totals.Views)
	}
}

func TestNewLessonIsPickedUpWithoutRestart(t *testing.T) {
	f := start(t)
	f.site.mu.Lock()
	f.site.paths = append(f.site.paths, "/subjects/a/moi-dang")
	f.site.mu.Unlock()

	b := f.open(visitorName(0))
	b.send(inMessage{Type: "view", Path: "/subjects/a/moi-dang"})
	b.untilPage("/subjects/a/moi-dang", 1, 1)
}

func TestStrangersAreRefused(t *testing.T) {
	f := start(t)
	for name, tc := range map[string]struct{ origin, ua string }{
		"trang khác":         {"https://evil.example", testUA},
		"không có origin":    {"", testUA},
		"trình thu thập web": {testOrigin, "Mozilla/5.0 (compatible; Googlebot/2.1)"},
	} {
		conn, res, err := f.dial(tc.origin, tc.ua)
		if err == nil {
			_ = conn.CloseNow()
			t.Errorf("%s: phải bị từ chối", name)
		} else if res == nil || res.StatusCode != http.StatusForbidden {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestFloodingClosesTheConnection(t *testing.T) {
	f := start(t)
	b := f.open(visitorName(0))
	go func() {
		for range 200 {
			if wsjson.Write(context.Background(), b.conn, inMessage{Type: "leave"}) != nil {
				return
			}
		}
	}()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	_, _, err := b.conn.Read(ctx)
	if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Errorf("err = %v", err)
	}
}

func TestStatsAPI(t *testing.T) {
	f := start(t)
	b := f.open(visitorName(0))
	b.send(inMessage{Type: "view", Path: lessonA})
	b.untilPage(lessonA, 1, 1)

	get := func(query, origin string) (*http.Response, string) {
		req, _ := http.NewRequest("GET", f.url+"/api/stats"+query, nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		return res, string(body)
	}

	res, body := get("?range=7d&subject=a&kind=lesson", testOrigin)
	var out Stats
	if err := json.Unmarshal([]byte(body), &out); err != nil || res.StatusCode != 200 {
		t.Fatalf("%d %v %s", res.StatusCode, err, body)
	}
	if out.Totals.Views != 1 || out.Pages[0].Path != lessonA {
		t.Errorf("%+v", out)
	}
	if got := res.Header.Get("Access-Control-Allow-Origin"); got != testOrigin {
		t.Errorf("CORS = %q", got)
	}
	if res, _ := get("", "https://evil.example"); res.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Error("trang khác không được cấp CORS")
	}
	for query, want := range map[string]int{
		"?range=1000y": 400, "?kind=mp4": 400, "?subject=khong-co": 404, "?path=/subjects/x/y": 404, "": 200, "?path=" + lessonA: 200,
	} {
		if res, body := get(query, ""); res.StatusCode != want {
			t.Errorf("%s: %d %s, cần %d", query, res.StatusCode, body, want)
		}
	}
	if res, err := http.Get(f.url + "/healthz"); err != nil || res.StatusCode != 200 {
		t.Error(res, err)
	}
}

// Nhiều người vào ra liên tục, cuối cùng số đếm trong bộ nhớ phải về 0
// và khớp với cơ sở dữ liệu.
func TestManyReadersAtOnce(t *testing.T) {
	f := start(t)
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			b := f.open(visitorName(i))
			b.send(inMessage{Type: "view", Path: lessonA})
			b.send(inMessage{Type: "view", Path: lessonB})
			b.send(inMessage{Type: "leave"})
			b.send(inMessage{Type: "view", Path: lessonA})
			b.send(inMessage{Type: "ping"})
			b.until("pong", func(m map[string]any) bool { return m["t"] == "pong" })
			_ = b.conn.Close(websocket.StatusNormalClosure, "")
		})
	}
	wg.Wait()
	f.wait("mọi người rời đi", func() bool {
		connections, reading, today := f.srv.hub.Counts()
		return connections == 0 && reading == 0 && today == 40
	})
	out, _ := f.srv.store.Stats(t.Context(), Filter{Range: "all"}, time.Now())
	if out.Totals.Views != 40 || out.Totals.Visitors != 20 {
		t.Errorf("Totals = %+v", out.Totals)
	}
}
