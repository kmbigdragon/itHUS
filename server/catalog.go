package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	kindLesson = "lesson"
	kindPDF    = "pdf"

	subjectsPrefix = "/subjects/"
	maxCatalogSize = 8 << 20
)

// Catalog là danh sách bài học có thật trên trang, lấy từ /api/search của itHUS.
// Chỉ đường dẫn nằm trong danh sách mới được đếm, nên không ai chèn được tên bài lạ.
type Catalog struct {
	store  *Store
	log    *slog.Logger
	url    string
	client *http.Client
	retry  *limiter // hạn chế tải lại khi gặp đường dẫn lạ

	mu     sync.RWMutex
	byPath map[string]*Page
	bySlug map[string]bool // các môn học

	syncing sync.Mutex
}

func NewCatalog(ctx context.Context, store *Store, log *slog.Logger, url string) (*Catalog, error) {
	c := &Catalog{
		store:  store,
		log:    log,
		url:    url,
		client: &http.Client{Timeout: 30 * time.Second},
		retry:  newLimiter(1.0/60, 1),
	}
	return c, c.reload(ctx)
}

// Find trả về bài học theo đường dẫn. Bài vừa đăng có thể chưa có trong danh sách,
// khi đó tải lại danh sách (tối đa mỗi phút một lần) rồi tìm lần nữa.
func (c *Catalog) Find(ctx context.Context, path string) *Page {
	if p := c.lookup(path); p != nil {
		return p
	}
	if !validPath(path) || !c.retry.Allow("") {
		return nil
	}
	// Người đọc đang chờ, trang web trả lời chậm quá thì thôi
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := c.Sync(ctx); err != nil {
		c.log.Warn("không tải được danh sách bài học", "err", err)
		return nil
	}
	return c.lookup(path)
}

func (c *Catalog) lookup(path string) *Page {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if p := c.byPath[path]; p != nil && p.Active {
		return p
	}
	return nil
}

func (c *Catalog) reload(ctx context.Context) error {
	pages, err := c.store.Pages(ctx)
	if err != nil {
		return err
	}
	byPath := make(map[string]*Page, len(pages))
	bySlug := map[string]bool{}
	for i := range pages {
		byPath[pages[i].Path] = &pages[i]
		bySlug[pages[i].Subject] = true
	}
	c.mu.Lock()
	c.byPath, c.bySlug = byPath, bySlug
	c.mu.Unlock()
	return nil
}

// Known cho biết môn và bài trong bộ lọc có thật hay không (rỗng là không lọc).
// Bài đã gỡ vẫn xem lại được số liệu.
func (c *Catalog) Known(subject, path string) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return (subject == "" || c.bySlug[subject]) && (path == "" || c.byPath[path] != nil)
}

// Size đếm số bài và số PDF đang có trên trang.
func (c *Catalog) Size() (lessons, pdfs int) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	for _, p := range c.byPath {
		switch {
		case !p.Active:
		case p.Kind == kindPDF:
			pdfs++
		default:
			lessons++
		}
	}
	return lessons, pdfs
}

// Run cập nhật danh sách theo chu kỳ. Lần đầu thất bại thì thử lại sớm hơn.
func (c *Catalog) Run(ctx context.Context, every time.Duration) {
	for {
		wait := every
		if err := c.Sync(ctx); err != nil && ctx.Err() == nil {
			c.log.Warn("không tải được danh sách bài học", "err", err)
			wait = min(every, time.Minute)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

func (c *Catalog) Sync(ctx context.Context) error {
	c.syncing.Lock()
	defer c.syncing.Unlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "ithus-stats")
	res, err := c.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%s trả về mã %d", c.url, res.StatusCode)
	}

	pages, subjects, err := parseCatalog(io.LimitReader(res.Body, maxCatalogSize))
	if err != nil {
		return err
	}
	oldLessons, oldPDFs := c.Size()
	if err := c.store.SaveCatalog(ctx, pages, subjects); err != nil {
		return err
	}
	if err := c.reload(ctx); err != nil {
		return err
	}

	lessons, pdfs := c.Size()
	level := slog.LevelDebug
	if lessons != oldLessons || pdfs != oldPDFs {
		level = slog.LevelInfo
	}
	c.log.Log(ctx, level, "đã cập nhật danh sách bài học", "bai", lessons, "pdf", pdfs)
	return nil
}

func parseCatalog(r io.Reader) (pages []Page, subjects map[string]string, err error) {
	var items []struct {
		Title   string `json:"title"`
		Href    string `json:"href"`
		Kind    string `json:"kind"`
		Context string `json:"context"`
	}
	if err := json.NewDecoder(r).Decode(&items); err != nil {
		return nil, nil, fmt.Errorf("danh sách bài học không đúng định dạng: %w", err)
	}

	subjects = map[string]string{}
	for _, it := range items {
		if !validPath(it.Href) || it.Title == "" {
			continue
		}
		subject, rest, nested := strings.Cut(strings.TrimPrefix(it.Href, subjectsPrefix), "/")
		switch {
		case it.Kind == "folder" && !nested:
			subjects[subject] = it.Title
		case (it.Kind == kindLesson || it.Kind == kindPDF) && rest != "":
			pages = append(pages, Page{Path: it.Href, Title: it.Title, Context: it.Context, Subject: subject, Kind: it.Kind})
		}
	}
	// Danh sách rỗng gần như chắc chắn là lỗi, bỏ qua để không gỡ nhầm mọi bài
	if len(pages) == 0 {
		return nil, nil, errors.New("danh sách bài học rỗng")
	}
	return pages, subjects, nil
}

func validPath(path string) bool {
	return len(path) <= 512 && strings.HasPrefix(path, subjectsPrefix) && len(path) > len(subjectsPrefix)
}
