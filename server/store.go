package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

const (
	dbName       = "ithus.db"
	backupPrefix = "ithus-"
	backupSuffix = ".db"

	// maxVisitSeconds chặn một lượt đọc bị cộng thời gian vô hạn
	maxVisitSeconds = 4 * 3600
)

const schema = `
CREATE TABLE IF NOT EXISTS meta (
	key   TEXT PRIMARY KEY,
	value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS subjects (
	slug  TEXT PRIMARY KEY,
	title TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS pages (
	id      INTEGER PRIMARY KEY,
	path    TEXT NOT NULL UNIQUE,
	title   TEXT NOT NULL,
	context TEXT NOT NULL,
	subject TEXT NOT NULL,
	kind    TEXT NOT NULL,
	active  INTEGER NOT NULL DEFAULT 1,
	views   INTEGER NOT NULL DEFAULT 0
);

-- Người đọc chỉ là một mã băm, không có tên, email hay IP
CREATE TABLE IF NOT EXISTS visitors (
	id       INTEGER PRIMARY KEY,
	first_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS visits (
	id         INTEGER PRIMARY KEY,
	page_id    INTEGER NOT NULL REFERENCES pages(id),
	visitor    INTEGER NOT NULL REFERENCES visitors(id),
	started_at INTEGER NOT NULL,
	last_at    INTEGER NOT NULL,
	seconds    INTEGER NOT NULL DEFAULT 0,
	device     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS visits_time ON visits(started_at, page_id, visitor, seconds, device);
CREATE INDEX IF NOT EXISTS visits_resume ON visits(visitor, page_id, id);
CREATE INDEX IF NOT EXISTS visits_page ON visits(page_id, started_at);

CREATE TABLE IF NOT EXISTS clicks (
	id      INTEGER PRIMARY KEY,
	page_id INTEGER NOT NULL REFERENCES pages(id),
	kind    TEXT NOT NULL,
	at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS clicks_time ON clicks(at, page_id, kind);

-- Số người đọc cùng lúc cao nhất của mỗi ngày (day = số ngày từ 1970 theo giờ địa phương)
CREATE TABLE IF NOT EXISTS peaks (
	day     INTEGER PRIMARY KEY,
	reading INTEGER NOT NULL,
	at      INTEGER NOT NULL
);
`

// Store giữ hai kết nối: một để ghi (SQLite chỉ cho một luồng ghi),
// một nhóm chỉ đọc cho phần thống kê.
type Store struct {
	path     string
	w        *sql.DB
	r        *sql.DB
	secret   []byte
	offset   int64 // lệch múi giờ, tính bằng giây
	cooldown int64
}

func OpenStore(c Config) (*Store, error) {
	if err := os.MkdirAll(c.DataDir, 0o755); err != nil {
		return nil, err
	}
	path := filepath.Join(c.DataDir, dbName)

	w, err := sql.Open("sqlite", dsn(path, "journal_mode(WAL)", "synchronous(NORMAL)", "foreign_keys(1)")+"&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	w.SetMaxOpenConns(1)
	if _, err := w.Exec(schema); err != nil {
		_ = w.Close()
		return nil, fmt.Errorf("mở %s: %w", path, err)
	}

	r, err := sql.Open("sqlite", dsn(path, "query_only(1)"))
	if err != nil {
		_ = w.Close()
		return nil, err
	}
	r.SetMaxOpenConns(4)

	s := &Store{
		path:     path,
		w:        w,
		r:        r,
		offset:   int64(c.UTCOffset / time.Second),
		cooldown: int64(c.ViewCooldown / time.Second),
	}
	if s.secret, err = s.loadSecret(); err != nil {
		_ = s.Close()
		return nil, err
	}
	return s, nil
}

// dsn dựng địa chỉ file:///C:/... nên thư mục có dấu cách hoặc tiếng Việt vẫn chạy.
func dsn(path string, pragmas ...string) string {
	p := filepath.ToSlash(path)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	q := url.Values{"_pragma": append([]string{"busy_timeout(5000)"}, pragmas...)}
	return (&url.URL{Scheme: "file", Path: p, RawQuery: q.Encode()}).String()
}

func (s *Store) Close() error {
	return errors.Join(s.r.Close(), s.w.Close())
}

// loadSecret lấy khóa băm mã người đọc, lần đầu chạy thì tạo mới.
func (s *Store) loadSecret() ([]byte, error) {
	fresh := make([]byte, 32)
	if _, err := rand.Read(fresh); err != nil {
		return nil, err
	}
	if _, err := s.w.Exec(`INSERT INTO meta(key, value) VALUES('secret', ?) ON CONFLICT DO NOTHING`, hex.EncodeToString(fresh)); err != nil {
		return nil, err
	}
	var value string
	if err := s.w.QueryRow(`SELECT value FROM meta WHERE key = 'secret'`).Scan(&value); err != nil {
		return nil, err
	}
	return hex.DecodeString(value)
}

// VisitorID đổi mã ngẫu nhiên của trình duyệt thành số, không lần ngược lại được.
func (s *Store) VisitorID(raw string) int64 {
	mac := hmac.New(sha256.New, s.secret)
	mac.Write([]byte(raw))
	return int64(binary.BigEndian.Uint64(mac.Sum(nil)))
}

// day là số ngày tính từ 1970 theo giờ địa phương.
func (s *Store) day(t time.Time) int64 { return floorDiv(t.Unix()+s.offset, 86400) }

// dayStart là thời điểm 0 giờ của ngày đó.
func (s *Store) dayStart(day int64) int64 { return day*86400 - s.offset }

func floorDiv(a, b int64) int64 {
	q := a / b
	if a%b < 0 {
		q--
	}
	return q
}

/* =========================
   DANH SÁCH BÀI HỌC
========================= */

// Page là một bài học hoặc file PDF.
type Page struct {
	ID      int64
	Path    string
	Title   string
	Context string
	Subject string
	Kind    string
	Active  bool
	Views   int64
}

func (s *Store) Pages(ctx context.Context) ([]Page, error) {
	rows, err := s.w.QueryContext(ctx, `SELECT id, path, title, context, subject, kind, active, views FROM pages`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var pages []Page
	for rows.Next() {
		var p Page
		if err := rows.Scan(&p.ID, &p.Path, &p.Title, &p.Context, &p.Subject, &p.Kind, &p.Active, &p.Views); err != nil {
			return nil, err
		}
		pages = append(pages, p)
	}
	return pages, rows.Err()
}

// SaveCatalog ghi danh sách mới. Bài không còn trên trang chỉ bị đánh dấu là đã gỡ,
// số liệu cũ vẫn giữ.
func (s *Store) SaveCatalog(ctx context.Context, pages []Page, subjects map[string]string) error {
	return s.tx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.Exec(`UPDATE pages SET active = 0`); err != nil {
			return err
		}
		insert, err := tx.Prepare(`
			INSERT INTO pages(path, title, context, subject, kind) VALUES(?, ?, ?, ?, ?)
			ON CONFLICT(path) DO UPDATE SET
				title = excluded.title, context = excluded.context,
				subject = excluded.subject, kind = excluded.kind, active = 1`)
		if err != nil {
			return err
		}
		defer insert.Close()
		for _, p := range pages {
			if _, err := insert.Exec(p.Path, p.Title, p.Context, p.Subject, p.Kind); err != nil {
				return err
			}
		}
		for slug, title := range subjects {
			if _, err := tx.Exec(`INSERT INTO subjects(slug, title) VALUES(?, ?) ON CONFLICT(slug) DO UPDATE SET title = excluded.title`, slug, title); err != nil {
				return err
			}
		}
		return nil
	})
}

// MovePage dồn số liệu của đường dẫn cũ sang đường dẫn mới, dùng khi đổi tên bài.
func (s *Store) MovePage(ctx context.Context, from, to string) (moved int64, err error) {
	err = s.tx(ctx, func(tx *sql.Tx) error {
		var src, dst int64
		if err := tx.QueryRow(`SELECT id FROM pages WHERE path = ?`, from).Scan(&src); err != nil {
			return fmt.Errorf("không có bài %q", from)
		}
		if err := tx.QueryRow(`SELECT id FROM pages WHERE path = ?`, to).Scan(&dst); err != nil {
			return fmt.Errorf("không có bài %q", to)
		}
		if src == dst {
			return errors.New("hai đường dẫn giống nhau")
		}
		res, err := tx.Exec(`UPDATE visits SET page_id = ? WHERE page_id = ?`, dst, src)
		if err != nil {
			return err
		}
		moved, _ = res.RowsAffected()
		if _, err := tx.Exec(`UPDATE clicks SET page_id = ? WHERE page_id = ?`, dst, src); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE pages SET views = views + (SELECT views FROM pages WHERE id = ?) WHERE id = ?`, src, dst); err != nil {
			return err
		}
		_, err = tx.Exec(`UPDATE pages SET views = 0 WHERE id = ?`, src)
		return err
	})
	return moved, err
}

/* =========================
   GHI NHẬN LƯỢT XEM
========================= */

// StartVisit bắt đầu hoặc nối tiếp một lượt đọc.
// Cùng một người mở lại cùng một bài trong thời gian cooldown thì vẫn là lượt cũ.
// allowNew được hỏi ngay trước khi tạo lượt mới; trả về false thì id = 0.
func (s *Store) StartVisit(ctx context.Context, pageID, visitor int64, device string, now time.Time, allowNew func() bool) (id int64, counted bool, err error) {
	at := now.Unix()
	err = s.tx(ctx, func(tx *sql.Tx) error {
		var lastAt int64
		err := tx.QueryRow(`SELECT id, last_at FROM visits WHERE visitor = ? AND page_id = ? ORDER BY id DESC LIMIT 1`, visitor, pageID).Scan(&id, &lastAt)
		switch {
		case err == nil && at-lastAt < s.cooldown:
			_, err = tx.Exec(`UPDATE visits SET last_at = MAX(last_at, ?) WHERE id = ?`, at, id)
			return err
		case err != nil && !errors.Is(err, sql.ErrNoRows):
			return err
		}

		id = 0
		if !allowNew() {
			return nil
		}
		if _, err := tx.Exec(`INSERT INTO visitors(id, first_at) VALUES(?, ?) ON CONFLICT DO NOTHING`, visitor, at); err != nil {
			return err
		}
		res, err := tx.Exec(`INSERT INTO visits(page_id, visitor, started_at, last_at, device) VALUES(?, ?, ?, ?, ?)`, pageID, visitor, at, at, device)
		if err != nil {
			return err
		}
		if id, err = res.LastInsertId(); err != nil {
			return err
		}
		counted = true
		_, err = tx.Exec(`UPDATE pages SET views = views + 1 WHERE id = ?`, pageID)
		return err
	})
	if err != nil {
		return 0, false, err
	}
	return id, counted, nil
}

// readTime là số giây đọc cộng thêm cho một lượt.
type readTime struct {
	visit   int64
	seconds int64
	at      int64
}

func (s *Store) AddReadTime(ctx context.Context, items ...readTime) error {
	if len(items) == 0 {
		return nil
	}
	return s.tx(ctx, func(tx *sql.Tx) error {
		for _, it := range items {
			if _, err := tx.Exec(`UPDATE visits SET seconds = MIN(seconds + ?, ?), last_at = MAX(last_at, ?) WHERE id = ?`, it.seconds, maxVisitSeconds, it.at, it.visit); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) AddClick(ctx context.Context, pageID int64, kind string, now time.Time) error {
	_, err := s.w.ExecContext(ctx, `INSERT INTO clicks(page_id, kind, at) VALUES(?, ?, ?)`, pageID, kind, now.Unix())
	return err
}

func (s *Store) SavePeak(ctx context.Context, reading int, now time.Time) error {
	_, err := s.w.ExecContext(ctx, `
		INSERT INTO peaks(day, reading, at) VALUES(?, ?, ?)
		ON CONFLICT(day) DO UPDATE SET reading = excluded.reading, at = excluded.at
		WHERE excluded.reading > reading`, s.day(now), reading, now.Unix())
	return err
}

// TodayCounters đọc lại số liệu hôm nay khi máy chủ khởi động giữa ngày.
func (s *Store) TodayCounters(ctx context.Context, now time.Time) (views int64, peak int, err error) {
	day := s.day(now)
	if err = s.r.QueryRowContext(ctx, `SELECT COUNT(*) FROM visits WHERE started_at >= ?`, s.dayStart(day)).Scan(&views); err != nil {
		return 0, 0, err
	}
	err = s.r.QueryRowContext(ctx, `SELECT COALESCE(MAX(reading), 0) FROM peaks WHERE day = ?`, day).Scan(&peak)
	return views, peak, err
}

/* =========================
   SAO LƯU
========================= */

// Backup tạo một bản sao đầy đủ, chạy được cả khi máy chủ đang ghi.
func (s *Store) Backup(ctx context.Context, day string, keep int) (path string, err error) {
	dir := filepath.Join(filepath.Dir(s.path), "backups")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path = filepath.Join(dir, backupPrefix+day+backupSuffix)

	// Ghi ra file tạm rồi mới đổi tên: mất điện giữa chừng không để lại bản hỏng
	tmp := path + ".tmp"
	_ = os.Remove(tmp)
	// Kết nối riêng: lệnh này chỉ đọc dữ liệu gốc nên không cản việc ghi lượt xem,
	// nhưng nhóm kết nối chỉ đọc (query_only) không cho chạy
	db, err := sql.Open("sqlite", dsn(s.path))
	if err != nil {
		return "", err
	}
	_, err = db.ExecContext(ctx, `VACUUM INTO ?`, tmp)
	if err = errors.Join(err, db.Close()); err != nil {
		return "", err
	}
	if err := os.Rename(tmp, path); err != nil {
		return "", err
	}
	return path, pruneBackups(dir, keep)
}

func pruneBackups(dir string, keep int) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	var names []string
	for _, e := range entries {
		if _, ok := datedName(e.Name(), backupPrefix, backupSuffix); ok {
			names = append(names, e.Name())
		}
	}
	slices.Sort(names)
	for len(names) > max(keep, 1) {
		if err := os.Remove(filepath.Join(dir, names[0])); err != nil {
			return err
		}
		names = names[1:]
	}
	return nil
}

func (s *Store) tx(ctx context.Context, fn func(*sql.Tx) error) error {
	tx, err := s.w.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}
