package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

var vietnam = time.FixedZone("vn", 7*3600)

// newStore tạo cơ sở dữ liệu tạm trong thư mục có dấu cách và tiếng Việt.
func newStore(t *testing.T) *Store {
	t.Helper()
	c := Config{DataDir: filepath.Join(t.TempDir(), "dữ liệu 100%"), UTCOffset: 7 * time.Hour, ViewCooldown: 30 * time.Minute}
	s, err := OpenStore(c)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	err = s.SaveCatalog(t.Context(), []Page{
		{Path: "/subjects/a/1", Title: "A1", Subject: "a", Kind: kindLesson},
		{Path: "/subjects/a/2", Title: "A2", Subject: "a", Kind: kindPDF},
		{Path: "/subjects/b/1", Title: "B1", Subject: "b", Kind: kindLesson},
	}, map[string]string{"a": "Môn A", "b": "Môn B"})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func pageID(t *testing.T, s *Store, path string) int64 {
	t.Helper()
	pages, err := s.Pages(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range pages {
		if p.Path == path {
			return p.ID
		}
	}
	t.Fatalf("không có %s", path)
	return 0
}

func yes() bool { return true }

func visit(t *testing.T, s *Store, path string, visitor int64, device string, at time.Time, seconds int64) {
	t.Helper()
	id, counted, err := s.StartVisit(t.Context(), pageID(t, s, path), visitor, device, at, yes)
	if err != nil || !counted {
		t.Fatalf("lượt xem %s lúc %v: counted=%v err=%v", path, at, counted, err)
	}
	if err := s.AddReadTime(t.Context(), readTime{visit: id, seconds: seconds, at: at.Unix() + seconds}); err != nil {
		t.Fatal(err)
	}
}

func TestReopeningWithinCooldownIsTheSameView(t *testing.T) {
	s := newStore(t)
	id := pageID(t, s, "/subjects/a/1")
	start := time.Date(2026, 3, 1, 8, 0, 0, 0, vietnam)

	first, counted, err := s.StartVisit(t.Context(), id, 1, "desktop", start, yes)
	if err != nil || !counted {
		t.Fatal(counted, err)
	}
	again, counted, _ := s.StartVisit(t.Context(), id, 1, "desktop", start.Add(29*time.Minute), yes)
	if counted || again != first {
		t.Error("mở lại sau 29 phút phải là lượt cũ")
	}
	// Mốc 30 phút tính từ lần hoạt động cuối, không phải từ lúc bắt đầu
	again, counted, _ = s.StartVisit(t.Context(), id, 1, "desktop", start.Add(58*time.Minute), yes)
	if counted || again != first {
		t.Error("còn hoạt động thì vẫn là lượt cũ")
	}
	_, counted, _ = s.StartVisit(t.Context(), id, 1, "desktop", start.Add(89*time.Minute), yes)
	if !counted {
		t.Error("sau hơn 30 phút không hoạt động phải là lượt mới")
	}
	_, counted, _ = s.StartVisit(t.Context(), id, 2, "desktop", start, yes)
	if !counted {
		t.Error("người khác phải được tính lượt riêng")
	}
	if id, counted, _ := s.StartVisit(t.Context(), id, 3, "", start, func() bool { return false }); id != 0 || counted {
		t.Error("vượt giới hạn thì không được ghi")
	}

	pages, _ := s.Pages(t.Context())
	for _, p := range pages {
		if p.ID == id && p.Views != 3 {
			t.Errorf("tổng lượt xem = %d, cần 3", p.Views)
		}
	}
}

func TestReadTimeIsCapped(t *testing.T) {
	s := newStore(t)
	at := time.Date(2026, 3, 1, 8, 0, 0, 0, vietnam)
	visit(t, s, "/subjects/a/1", 1, "", at, 10*maxVisitSeconds)
	out, err := s.Stats(t.Context(), Filter{Range: "today"}, at.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if out.Totals.Seconds != maxVisitSeconds {
		t.Errorf("Seconds = %d", out.Totals.Seconds)
	}
}

func TestStats(t *testing.T) {
	s := newStore(t)
	// Thứ Ba 10/3/2026, 10 giờ sáng
	now := time.Date(2026, 3, 10, 10, 0, 0, 0, vietnam)
	at := func(day, hour, minute int) time.Time { return time.Date(2026, 3, day, hour, minute, 0, 0, vietnam) }

	// Kỳ trước (25/2 đến 3/3, 10 giờ)
	visit(t, s, "/subjects/a/1", 1, "desktop", time.Date(2026, 2, 25, 0, 30, 0, 0, vietnam), 60)
	visit(t, s, "/subjects/b/1", 1, "desktop", at(3, 9, 0), 60)
	visit(t, s, "/subjects/b/1", 2, "desktop", at(3, 11, 0), 60) // sau 10 giờ: không thuộc kỳ nào
	// Kỳ này (4/3 đến 10/3)
	visit(t, s, "/subjects/a/1", 1, "desktop", at(4, 0, 0), 10)
	visit(t, s, "/subjects/a/1", 3, "mobile", at(9, 23, 59), 200)
	visit(t, s, "/subjects/a/2", 3, "mobile", at(10, 0, 0), 1000)
	visit(t, s, "/subjects/b/1", 4, "", at(10, 9, 0), 40)
	if err := s.AddClick(t.Context(), pageID(t, s, "/subjects/a/2"), "download", at(10, 0, 5)); err != nil {
		t.Fatal(err)
	}
	for _, n := range []int{2, 5, 3} {
		if err := s.SavePeak(t.Context(), n, at(9, 20, n)); err != nil {
			t.Fatal(err)
		}
	}

	out, err := s.Stats(t.Context(), Filter{Range: "7d"}, now)
	if err != nil {
		t.Fatal(err)
	}
	if want := (Totals{Views: 4, Visitors: 3, New: 2, Seconds: 1250, Clicks: 1, Pages: 3}); out.Totals != want {
		t.Errorf("Totals = %+v, cần %+v", out.Totals, want)
	}
	if out.Previous == nil || out.Previous.Views != 2 || out.Previous.Visitors != 1 {
		t.Errorf("Previous = %+v", out.Previous)
	}
	if out.Bucket != "day" || len(out.Series) != 7 {
		t.Fatalf("Series có %d mốc %s, cần 7 ngày", len(out.Series), out.Bucket)
	}
	if out.Series[0].At != at(4, 0, 0).Unix() || out.Series[0].Views != 1 || out.Series[1].Views != 0 || out.Series[5].Views != 1 || out.Series[6].Views != 2 {
		t.Errorf("Series = %+v", out.Series)
	}
	// Thứ Tư 4/3 lúc 0 giờ, thứ Hai 9/3 lúc 23 giờ, thứ Ba 10/3 lúc 0 và 9 giờ
	if out.Heatmap[2][0] != 1 || out.Heatmap[0][23] != 1 || out.Heatmap[1][0] != 1 || out.Heatmap[1][9] != 1 {
		t.Errorf("Heatmap = %v", out.Heatmap)
	}
	if len(out.Pages) != 3 {
		t.Fatalf("Pages = %+v", out.Pages)
	}
	for _, p := range out.Pages {
		if p.Path == "/subjects/a/1" && (p.Views != 2 || p.Total != 3 || p.Previous.Views != 1 || p.LastAt != at(9, 23, 59).Unix()) {
			t.Errorf("A1 = %+v, kỳ trước %+v", p, p.Previous)
		}
		if p.Path == "/subjects/a/2" && p.Clicks != 1 {
			t.Errorf("A2 = %+v", p)
		}
	}
	if len(out.Subjects) != 2 || out.Subjects[0].Views != 3 || out.Subjects[0].Visitors != 2 || out.Subjects[0].Viewed != 2 || out.Subjects[0].Pages != 2 {
		t.Errorf("Subjects = %+v", out.Subjects)
	}
	var total int64
	for _, d := range out.Durations {
		total += d.Count
	}
	if total != 4 || out.Durations[0].Count != 1 || out.Durations[1].Count != 1 || out.Durations[2].Count != 1 || out.Durations[4].Count != 1 {
		t.Errorf("Durations = %+v", out.Durations)
	}
	if out.Peak == nil || out.Peak.Count != 5 {
		t.Errorf("Peak = %+v", out.Peak)
	}
	if out.BestDay == nil || out.BestDay.Count != 2 {
		t.Errorf("BestDay = %+v", out.BestDay)
	}
	if out.Catalog.Lessons != 2 || out.Catalog.PDFs != 1 {
		t.Errorf("Catalog = %+v", out.Catalog)
	}

	filtered, err := s.Stats(t.Context(), Filter{Range: "7d", Subject: "a", Kind: kindPDF}, now)
	if err != nil {
		t.Fatal(err)
	}
	if filtered.Totals.Views != 1 || len(filtered.Pages) != 1 || len(filtered.Subjects) != 1 || filtered.Peak != nil || filtered.Subjects[0].Pages != 1 {
		t.Errorf("lọc theo môn a, PDF: %+v", filtered)
	}

	// Tháng trước chưa có số liệu nên không được đưa ra so sánh
	month, err := s.Stats(t.Context(), Filter{Range: "30d"}, now)
	if err != nil {
		t.Fatal(err)
	}
	if month.Previous != nil {
		t.Errorf("30 ngày: Previous = %+v, cần nil", month.Previous)
	}
}

// Tổng các cột phải bằng tổng chung ở mọi khoảng thời gian và mọi cách chia.
func TestSeriesAlwaysAddUp(t *testing.T) {
	s := newStore(t)
	now := time.Date(2026, 3, 10, 10, 0, 0, 0, vietnam)
	for i := range int64(300) {
		visit(t, s, "/subjects/a/1", 100+i, "", now.Add(-time.Duration(i)*83*time.Hour), 5)
	}
	for name := range rangeDays {
		out, err := s.Stats(t.Context(), Filter{Range: name}, now)
		if err != nil {
			t.Fatal(err)
		}
		var series, heat int64
		for i, p := range out.Series {
			series += p.Views
			if i > 0 && p.At <= out.Series[i-1].At {
				t.Errorf("%s: mốc %d không tăng dần", name, i)
			}
		}
		for _, row := range out.Heatmap {
			for _, n := range row {
				heat += n
			}
		}
		if series != out.Totals.Views || heat != out.Totals.Views || out.Totals.Views == 0 {
			t.Errorf("%s (%s): biểu đồ %d, bản đồ nhiệt %d, tổng %d", name, out.Bucket, series, heat, out.Totals.Views)
		}
	}
}

func TestStatsOnEmptyDatabase(t *testing.T) {
	s := newStore(t)
	for name := range rangeDays {
		out, err := s.Stats(t.Context(), Filter{Range: name}, time.Now())
		if err != nil {
			t.Fatal(name, err)
		}
		if out.Totals != (Totals{}) || len(out.Series) == 0 || out.BestDay != nil || out.Previous != nil {
			t.Errorf("%s: %+v", name, out)
		}
	}
}

func TestCatalogChangesKeepHistory(t *testing.T) {
	s := newStore(t)
	now := time.Date(2026, 3, 10, 10, 0, 0, 0, vietnam)
	visit(t, s, "/subjects/a/1", 1, "", now.Add(-time.Hour), 5)
	visit(t, s, "/subjects/b/1", 1, "", now.Add(-time.Hour), 5)

	err := s.SaveCatalog(t.Context(), []Page{
		{Path: "/subjects/a/moi", Title: "A mới", Subject: "a", Kind: kindLesson},
		{Path: "/subjects/b/1", Title: "B1 sửa", Subject: "b", Kind: kindLesson},
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	out, _ := s.Stats(t.Context(), Filter{Range: "today"}, now)
	if len(out.Pages) != 2 || out.Totals.Views != 2 {
		t.Fatalf("mất số liệu của bài đã gỡ: %+v", out.Pages)
	}
	for _, p := range out.Pages {
		if p.Removed != (p.Path == "/subjects/a/1") {
			t.Errorf("%s: Removed = %v", p.Path, p.Removed)
		}
	}

	if n, err := s.MovePage(t.Context(), "/subjects/a/1", "/subjects/a/moi"); err != nil || n != 1 {
		t.Fatal(n, err)
	}
	out, _ = s.Stats(t.Context(), Filter{Range: "today"}, now)
	for _, p := range out.Pages {
		if p.Removed {
			t.Errorf("sau khi chuyển vẫn còn bài cũ: %+v", p)
		}
		if p.Path == "/subjects/a/moi" && p.Total != 1 {
			t.Errorf("bài mới: %+v", p)
		}
	}
	if _, err := s.MovePage(t.Context(), "/subjects/khong-co", "/subjects/a/moi"); err == nil {
		t.Error("đường dẫn không có phải báo lỗi")
	}
}

func TestBackupCanBeRestored(t *testing.T) {
	s := newStore(t)
	now := time.Date(2026, 3, 10, 10, 0, 0, 0, vietnam)
	visit(t, s, "/subjects/a/1", 1, "", now, 5)

	var path string
	for _, day := range []string{"2026-03-08", "2026-03-09", "2026-03-10", "2026-03-10"} {
		var err error
		if path, err = s.Backup(context.Background(), day, 2); err != nil {
			t.Fatal(err)
		}
	}
	entries, _ := os.ReadDir(filepath.Dir(path))
	if len(entries) != 2 {
		t.Errorf("còn %d bản sao, cần 2", len(entries))
	}

	restored := Config{DataDir: t.TempDir(), UTCOffset: 7 * time.Hour}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(restored.DataDir, dbName), raw, 0o600); err != nil {
		t.Fatal(err)
	}
	r, err := OpenStore(restored)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	out, err := r.Stats(t.Context(), Filter{Range: "today"}, now)
	if err != nil || out.Totals.Views != 1 {
		t.Errorf("khôi phục: %+v, %v", out, err)
	}
	if r.VisitorID("abc") != s.VisitorID("abc") {
		t.Error("khôi phục xong người cũ phải giữ nguyên mã")
	}
}
