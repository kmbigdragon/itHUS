package main

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
)

// Filter là các lựa chọn của người xem dashboard. Mọi con số đều tính theo cùng bộ lọc.
type Filter struct {
	Range   string // today, 7d, 30d, 90d, 365d, all
	Subject string // slug môn học, rỗng là tất cả
	Kind    string // lesson, pdf, rỗng là tất cả
	Path    string // một bài cụ thể, rỗng là tất cả
}

var rangeDays = map[string]int64{"today": 1, "7d": 7, "30d": 30, "90d": 90, "365d": 365, "all": 0}

type Totals struct {
	Views    int64 `json:"views"`
	Visitors int64 `json:"visitors"`
	New      int64 `json:"new"` // người lần đầu ghé trang trong kỳ, chỉ tính cho kỳ hiện tại
	Seconds  int64 `json:"seconds"`
	Clicks   int64 `json:"clicks"`
	Pages    int64 `json:"pages"` // số bài đang đăng có ít nhất một lượt xem
}

type Point struct {
	At       int64 `json:"at"`
	Views    int64 `json:"views"`
	Visitors int64 `json:"visitors"`
	Seconds  int64 `json:"seconds"`
}

type PageMetrics struct {
	Views    int64 `json:"views"`
	Visitors int64 `json:"visitors"`
	Seconds  int64 `json:"seconds"`
	Clicks   int64 `json:"clicks"`
}

type PageStat struct {
	Path     string       `json:"path"`
	Title    string       `json:"title"`
	Context  string       `json:"context"`
	Subject  string       `json:"subject"`
	Kind     string       `json:"kind"`
	Removed  bool         `json:"removed,omitempty"` // bài không còn trên trang
	Total    int64        `json:"total"`             // lượt xem từ trước đến nay
	LastAt   int64        `json:"lastAt"`
	Previous *PageMetrics `json:"previous,omitempty"`
	PageMetrics
}

type SubjectStat struct {
	Slug     string `json:"slug"`
	Title    string `json:"title"`
	Pages    int64  `json:"pages"`  // số bài đang có
	Viewed   int64  `json:"viewed"` // số bài có lượt xem trong kỳ
	Views    int64  `json:"views"`
	Visitors int64  `json:"visitors"`
	Seconds  int64  `json:"seconds"`
}

type Count struct {
	Name  string `json:"name"`
	Count int64  `json:"count"`
}

type Record struct {
	At    int64 `json:"at"`
	Count int64 `json:"count"`
}

type Stats struct {
	GeneratedAt int64         `json:"generatedAt"`
	Since       int64         `json:"since"` // lượt xem đầu tiên từng ghi nhận, 0 là chưa có
	Range       string        `json:"range"`
	From        int64         `json:"from"`
	To          int64         `json:"to"`
	Days        int64         `json:"days"`
	Bucket      string        `json:"bucket"` // hour, day, week, month
	UTCOffset   int64         `json:"utcOffset"`
	Cooldown    int64         `json:"cooldown"` // số giây mở lại bài không tính lượt mới
	Totals      Totals        `json:"totals"`
	Previous    *Totals       `json:"previous"` // null khi kỳ trước chưa được ghi nhận đầy đủ
	Series      []Point       `json:"series"`
	Pages       []PageStat    `json:"pages"`
	Subjects    []SubjectStat `json:"subjects"`
	Heatmap     [7][24]int64  `json:"heatmap"` // hàng 0 là thứ Hai
	Devices     []Count       `json:"devices"`
	Clicks      []Count       `json:"clicks"`
	Durations   []Count       `json:"durations"` // lượt xem chia theo thời gian đọc
	BestDay     *Record       `json:"bestDay"`   // tính từ trước đến nay, theo bộ lọc
	Peak        *Record       `json:"peak"`      // số người đọc cùng lúc cao nhất, chỉ có khi không lọc
	Catalog     struct {
		Lessons int64 `json:"lessons"`
		PDFs    int64 `json:"pdfs"`
	} `json:"catalog"`
}

/* =========================
   TÍNH THỐNG KÊ
   Mỗi kỳ chỉ đọc bảng visits đúng một lần rồi gom mọi con số trong Go.
   Cách này nhanh hơn nhiều so với viết mỗi biểu đồ một câu SQL,
   và các biểu đồ luôn khớp nhau vì dùng chung dữ liệu.
========================= */

func (s *Store) Stats(ctx context.Context, f Filter, now time.Time) (*Stats, error) {
	days, ok := rangeDays[f.Range]
	if !ok {
		return nil, fmt.Errorf("khoảng thời gian không hợp lệ: %q", f.Range)
	}
	// Transaction chỉ đọc: số liệu không đổi giữa chừng dù vẫn có người đang xem bài
	tx, err := s.r.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	out := &Stats{
		GeneratedAt: now.Unix(),
		Range:       f.Range,
		To:          now.Unix() + 1, // gồm cả giây hiện tại
		UTCOffset:   s.offset,
		Cooldown:    s.cooldown,
		Series:      []Point{},
		Pages:       []PageStat{},
		Subjects:    []SubjectStat{},
	}
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(MIN(started_at), 0) FROM visits`).Scan(&out.Since); err != nil {
		return nil, err
	}

	today := s.day(now)
	if days == 0 {
		first := today
		if out.Since > 0 {
			first = s.day(time.Unix(out.Since, 0))
		}
		days = today - first + 1
	}
	out.Days = days
	out.From = s.dayStart(today - days + 1)
	out.Bucket = bucketFor(days)

	c := &counter{ctx: ctx, tx: tx, filter: f, offset: s.offset, out: out, index: map[int64]int{}}
	if err := c.loadPages(); err != nil {
		return nil, err
	}
	if err := c.current(now); err != nil {
		return nil, err
	}

	// Kỳ trước lùi đúng chừng ấy ngày và dừng ở cùng thời điểm trong ngày,
	// để "hôm nay đến 10 giờ" được so với "hôm qua đến 10 giờ".
	from, to := out.From-days*86400, out.To-days*86400
	if f.Range != "all" && out.Since > 0 && out.Since <= from+86400 {
		if err := c.previous(from, to); err != nil {
			return nil, err
		}
	}
	if err := c.records(); err != nil {
		return nil, err
	}
	c.finish()
	return out, nil
}

// counter gom số liệu của một lần tính.
type counter struct {
	ctx    context.Context
	tx     *sql.Tx
	filter Filter
	offset int64
	out    *Stats

	pages    []pageInfo
	index    map[int64]int // mã bài -> vị trí trong pages, chỉ gồm bài khớp bộ lọc
	subjects map[string]int
}

type pageInfo struct {
	stat    PageStat
	subject int // vị trí trong out.Subjects, -1 nếu môn không còn bài nào
}

// unique đếm số người khác nhau trong từng nhóm.
type unique map[[2]int64]struct{}

func (u unique) add(group, visitor int64) (first bool) {
	key := [2]int64{group, visitor}
	if _, seen := u[key]; seen {
		return false
	}
	u[key] = struct{}{}
	return true
}

func (c *counter) rows(scan func(*sql.Rows) error, text string, args ...any) error {
	rows, err := c.tx.QueryContext(c.ctx, text, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}

// loadPages đọc danh sách bài khớp bộ lọc và các môn có ít nhất một bài đang đăng.
func (c *counter) loadPages() error {
	c.subjects = map[string]int{}
	titles := map[string]string{}
	err := c.rows(func(r *sql.Rows) error {
		var slug, title string
		err := r.Scan(&slug, &title)
		titles[slug] = title
		return err
	}, `SELECT slug, title FROM subjects`)
	if err != nil {
		return err
	}

	f := c.filter
	return c.rows(func(r *sql.Rows) error {
		var id int64
		var active bool
		p := pageInfo{subject: -1}
		if err := r.Scan(&id, &p.stat.Path, &p.stat.Title, &p.stat.Context, &p.stat.Subject, &p.stat.Kind, &active, &p.stat.Total); err != nil {
			return err
		}
		if active && p.stat.Kind == kindPDF {
			c.out.Catalog.PDFs++
		} else if active {
			c.out.Catalog.Lessons++
		}
		if (f.Subject != "" && f.Subject != p.stat.Subject) || (f.Kind != "" && f.Kind != p.stat.Kind) || (f.Path != "" && f.Path != p.stat.Path) {
			return nil
		}

		p.stat.Removed = !active
		i, ok := c.subjects[p.stat.Subject]
		if !ok && active { // bài đang đăng được đọc trước, xem ORDER BY bên dưới
			i, ok = len(c.out.Subjects), true
			c.subjects[p.stat.Subject] = i
			c.out.Subjects = append(c.out.Subjects, SubjectStat{Slug: p.stat.Subject, Title: cmp.Or(titles[p.stat.Subject], p.stat.Subject)})
		}
		if ok {
			p.subject = i
			if active {
				c.out.Subjects[i].Pages++
			}
		}
		c.index[id] = len(c.pages)
		c.pages = append(c.pages, p)
		return nil
	}, `SELECT id, path, title, context, subject, kind, active, views FROM pages ORDER BY active DESC, path`)
}

// visits duyệt các lượt xem khớp bộ lọc trong khoảng [from, to).
func (c *counter) visits(from, to int64, each func(p *pageInfo, page, visitor, at, seconds int64, device string)) error {
	text := `SELECT page_id, visitor, started_at, seconds, device FROM visits WHERE started_at >= ? AND started_at < ?`
	args := []any{from, to}
	if c.filter.Path != "" {
		for id := range c.index { // lọc một bài thì index chỉ có đúng bài đó
			text += ` AND page_id = ?`
			args = append(args, id)
		}
	}
	return c.rows(func(r *sql.Rows) error {
		var page, visitor, at, seconds int64
		var device string
		if err := r.Scan(&page, &visitor, &at, &seconds, &device); err != nil {
			return err
		}
		if i, ok := c.index[page]; ok {
			each(&c.pages[i], page, visitor, at, seconds, device)
		}
		return nil
	}, text, args...)
}

func (c *counter) clicks(from, to int64, each func(p *pageInfo, kind string, n int64)) error {
	return c.rows(func(r *sql.Rows) error {
		var page, n int64
		var kind string
		if err := r.Scan(&page, &kind, &n); err != nil {
			return err
		}
		if i, ok := c.index[page]; ok {
			each(&c.pages[i], kind, n)
		}
		return nil
	}, `SELECT page_id, kind, COUNT(*) FROM clicks WHERE at >= ? AND at < ? GROUP BY page_id, kind`, from, to)
}

// durationSteps là các mốc thời gian đọc, tên dùng làm khóa ở giao diện.
var durationSteps = []struct {
	name  string
	below int64
}{
	{"lt30s", 30},
	{"lt2m", 120},
	{"lt5m", 300},
	{"lt15m", 900},
	{"gte15m", 1 << 62},
}

func (c *counter) current(now time.Time) error {
	out, total := c.out, &c.out.Totals

	// Dựng sẵn mọi mốc, kể cả mốc không có lượt xem, để đường biểu đồ không bị nối tắt
	points := map[int64]int{}
	step := int64(86400)
	if out.Bucket == "hour" {
		step = 3600
	}
	for at := out.From; at <= now.Unix(); at += step {
		key := bucketKey(out.Bucket, at+c.offset)
		if _, ok := points[key]; !ok {
			points[key] = len(out.Series)
			out.Series = append(out.Series, Point{At: at})
		}
	}

	out.Durations = make([]Count, len(durationSteps))
	for i, step := range durationSteps {
		out.Durations[i].Name = step.name
	}

	fresh := map[int64]bool{} // những người lần đầu ghé trang trong kỳ này
	err := c.rows(func(r *sql.Rows) error {
		var id int64
		err := r.Scan(&id)
		fresh[id] = true
		return err
	}, `SELECT id FROM visitors WHERE first_at >= ?`, out.From)
	if err != nil {
		return err
	}

	everyone, byPoint, byPage, bySubject := unique{}, unique{}, unique{}, unique{}
	devices, clicks := map[string]int64{}, map[string]int64{}

	err = c.visits(out.From, out.To, func(p *pageInfo, page, visitor, at, seconds int64, device string) {
		local := at + c.offset
		total.Views++
		total.Seconds += seconds
		if everyone.add(0, visitor) {
			total.Visitors++
			if fresh[visitor] {
				total.New++
			}
		}

		if i, ok := points[bucketKey(out.Bucket, local)]; ok {
			out.Series[i].Views++
			out.Series[i].Seconds += seconds
			if byPoint.add(int64(i), visitor) {
				out.Series[i].Visitors++
			}
		}

		if p.stat.Views == 0 && !p.stat.Removed {
			total.Pages++
			out.Subjects[p.subject].Viewed++
		}
		p.stat.Views++
		p.stat.Seconds += seconds
		p.stat.LastAt = max(p.stat.LastAt, at)
		if byPage.add(page, visitor) {
			p.stat.Visitors++
		}

		if p.subject >= 0 {
			s := &out.Subjects[p.subject]
			s.Views++
			s.Seconds += seconds
			if bySubject.add(int64(p.subject), visitor) {
				s.Visitors++
			}
		}

		day := local / 86400
		out.Heatmap[(day+3)%7][local%86400/3600]++ // 1/1/1970 là thứ Năm
		devices[device]++
		for i, step := range durationSteps {
			if seconds < step.below {
				out.Durations[i].Count++
				break
			}
		}
	})
	if err != nil {
		return err
	}
	err = c.clicks(out.From, out.To, func(p *pageInfo, kind string, n int64) {
		total.Clicks += n
		p.stat.Clicks += n
		clicks[kind] += n
	})
	out.Devices, out.Clicks = ranked(devices), ranked(clicks)
	return err
}

func (c *counter) previous(from, to int64) error {
	total := &Totals{}
	c.out.Previous = total
	for i := range c.pages {
		c.pages[i].stat.Previous = &PageMetrics{}
	}

	everyone, byPage := unique{}, unique{}
	err := c.visits(from, to, func(p *pageInfo, page, visitor, _, seconds int64, _ string) {
		prev := p.stat.Previous
		total.Views++
		total.Seconds += seconds
		if everyone.add(0, visitor) {
			total.Visitors++
		}
		if prev.Views == 0 && !p.stat.Removed {
			total.Pages++
		}
		prev.Views++
		prev.Seconds += seconds
		if byPage.add(page, visitor) {
			prev.Visitors++
		}
	})
	if err != nil {
		return err
	}
	return c.clicks(from, to, func(p *pageInfo, _ string, n int64) {
		total.Clicks += n
		p.stat.Previous.Clicks += n
	})
}

// records tìm ngày đông nhất từ trước đến nay và mức đọc cùng lúc cao nhất.
func (c *counter) records() error {
	f := c.filter
	var where []string
	args := []any{c.offset}
	for _, it := range [][2]string{{"subject", f.Subject}, {"kind", f.Kind}, {"path", f.Path}} {
		if it[1] != "" {
			where = append(where, it[0]+" = ?")
			args = append(args, it[1])
		}
	}
	filtered := ""
	if len(where) > 0 {
		filtered = ` WHERE page_id IN (SELECT id FROM pages WHERE ` + strings.Join(where, " AND ") + `)`
	}
	err := c.rows(func(r *sql.Rows) error {
		var day, n int64
		err := r.Scan(&day, &n)
		c.out.BestDay = &Record{At: day*86400 - c.offset, Count: n}
		return err
	}, `SELECT (started_at + ?) / 86400 AS d, COUNT(*) AS n FROM visits`+filtered+` GROUP BY d ORDER BY n DESC, d DESC LIMIT 1`, args...)
	if err != nil || len(where) > 0 {
		return err
	}
	return c.rows(func(r *sql.Rows) error {
		c.out.Peak = &Record{}
		return r.Scan(&c.out.Peak.At, &c.out.Peak.Count)
	}, `SELECT at, reading FROM peaks ORDER BY reading DESC, day DESC LIMIT 1`)
}

func (c *counter) finish() {
	for _, p := range c.pages {
		if p.stat.Total > 0 {
			c.out.Pages = append(c.out.Pages, p.stat)
		}
	}
	slices.SortFunc(c.out.Pages, func(a, b PageStat) int {
		return cmp.Or(cmp.Compare(b.Views, a.Views), cmp.Compare(a.Path, b.Path))
	})
}

func ranked(counts map[string]int64) []Count {
	list := make([]Count, 0, len(counts))
	for name, n := range counts {
		list = append(list, Count{name, n})
	}
	slices.SortFunc(list, func(a, b Count) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.Name, b.Name))
	})
	return list
}

/* =========================
   CHIA THEO THỜI GIAN
========================= */

func bucketFor(days int64) string {
	switch {
	case days <= 1:
		return "hour"
	case days <= 120:
		return "day"
	case days <= 730:
		return "week"
	default:
		return "month"
	}
}

func bucketKey(bucket string, local int64) int64 {
	switch bucket {
	case "hour":
		return local / 3600
	case "day":
		return local / 86400
	case "week":
		return (local/86400 + 3) / 7 // tuần bắt đầu từ thứ Hai
	default:
		t := time.Unix(local, 0).UTC()
		return int64(t.Year()*100 + int(t.Month()))
	}
}
