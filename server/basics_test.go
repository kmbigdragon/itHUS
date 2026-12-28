package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestConfigDefaultsAndOverrides(t *testing.T) {
	dir := t.TempDir()
	content := "\ufeff# ghi chú\r\nITHUS_ADDR = 127.0.0.1:9000\r\nITHUS_ALLOWED_ORIGINS=\"http://localhost:3000, https://ITHUS.bigdragon.info.vn\"\r\n"
	if err := os.WriteFile(filepath.Join(dir, configFile), []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ITHUS_LOG_KEEP_DAYS", "5")

	c, err := LoadConfig(dir)
	if err != nil {
		t.Fatal(err)
	}
	if c.Addr != "127.0.0.1:9000" || c.LogKeepDays != 5 || c.UTCOffset != 7*time.Hour {
		t.Errorf("cấu hình đọc sai: %+v", c)
	}
	if want := []string{"https://ithus.bigdragon.info.vn", "http://localhost:3000"}; !slices.Equal(c.AllowedOrigins, want) {
		t.Errorf("AllowedOrigins = %v, cần %v", c.AllowedOrigins, want)
	}
	if c.CatalogURL != "https://ithus.bigdragon.info.vn/api/search" {
		t.Errorf("CatalogURL = %q", c.CatalogURL)
	}
	if c.DataDir != filepath.Join(dir, "data") {
		t.Errorf("DataDir = %q", c.DataDir)
	}
}

func TestConfigReportsEveryMistake(t *testing.T) {
	values := map[string]string{"ITHUS_LOG_LEVEL": "ồn ào", "ITHUS_BACKUP_KEEP": "-1", "ITHUS_SITE_URL": "ithus"}
	_, err := parseConfig(t.TempDir(), func(k string) string { return values[k] })
	if err == nil {
		t.Fatal("phải báo lỗi")
	}
	for key := range values {
		if !strings.Contains(err.Error(), key) {
			t.Errorf("lỗi không nhắc tới %s: %v", key, err)
		}
	}
}

func TestExampleConfigIsValid(t *testing.T) {
	values, err := readEnvFile("config.example.env")
	if err != nil {
		t.Fatal(err)
	}
	if len(values) == 0 {
		t.Fatal("config.example.env rỗng")
	}
	fromExample, err := parseConfig("x", func(k string) string { return values[k] })
	if err != nil {
		t.Fatal(err)
	}
	// File mẫu ghi đúng giá trị mặc định để người đọc không bị nhầm
	defaults, _ := parseConfig("x", func(string) string { return "" })
	if fromExample.Addr != defaults.Addr || fromExample.ViewCooldown != defaults.ViewCooldown ||
		fromExample.BackupKeep != defaults.BackupKeep || fromExample.LogKeepDays != defaults.LogKeepDays ||
		fromExample.MaxConnPerIP != defaults.MaxConnPerIP || fromExample.ViewsPerHour != defaults.ViewsPerHour ||
		!slices.Equal(fromExample.AllowedOrigins, defaults.AllowedOrigins) {
		t.Errorf("file mẫu khác mặc định:\n%+v\n%+v", fromExample, defaults)
	}
}

func TestLogRotatesAndPrunes(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"ithus-2026-01-01.log", "ithus-2026-01-09.log", "ghi-chu.log", "ithus-cu.log"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Date(2026, 1, 10, 16, 30, 0, 0, time.UTC) // 23:30 giờ Việt Nam
	d := &dailyFile{dir: dir, keep: 3, zone: time.FixedZone("vn", 7*3600), now: func() time.Time { return now }}
	defer d.Close()

	if _, err := d.Write([]byte("trước nửa đêm\n")); err != nil {
		t.Fatal(err)
	}
	now = now.Add(time.Hour)
	if _, err := d.Write([]byte("sau nửa đêm\n")); err != nil {
		t.Fatal(err)
	}

	entries, _ := os.ReadDir(dir)
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	want := []string{"ghi-chu.log", "ithus-2026-01-09.log", "ithus-2026-01-10.log", "ithus-2026-01-11.log", "ithus-cu.log"}
	if !slices.Equal(names, want) {
		t.Errorf("còn lại %v, cần %v", names, want)
	}
	raw, _ := os.ReadFile(filepath.Join(dir, "ithus-2026-01-11.log"))
	if string(raw) != "\ufeffsau nửa đêm\n" {
		t.Errorf("nội dung file mới: %q", raw)
	}
}

func TestLimiter(t *testing.T) {
	now := time.Unix(0, 0)
	l := newLimiter(1, 2)
	l.now = func() time.Time { return now }
	if !l.Allow("a") || !l.Allow("a") || l.Allow("a") {
		t.Error("phải cho đúng 2 lượt")
	}
	if !l.Allow("b") {
		t.Error("khóa khác không bị ảnh hưởng")
	}
	now = now.Add(time.Second)
	if !l.Allow("a") || l.Allow("a") {
		t.Error("sau 1 giây phải hồi đúng 1 lượt")
	}
	now = now.Add(time.Hour)
	l.Allow("c")
	if len(l.buckets) != 1 {
		t.Errorf("còn %d khóa, cần dọn hết trừ c", len(l.buckets))
	}
}

func TestIPHandling(t *testing.T) {
	for in, want := range map[string]string{
		"113.161.10.20":         "113.161.10.0/24",
		"2001:ee0:1234:5678::1": "2001:ee0:1234::/48",
		"rác":                   "?",
	} {
		if got := maskIP(in); got != want {
			t.Errorf("maskIP(%q) = %q, cần %q", in, got, want)
		}
	}

	r := httptest.NewRequest("GET", "/", nil)
	r.Header.Set("CF-Connecting-IP", "113.161.10.20")
	r.RemoteAddr = "127.0.0.1:5000"
	if got := realIP(r); got != "113.161.10.20" {
		t.Errorf("qua cloudflared phải lấy IP từ header, được %q", got)
	}
	r.RemoteAddr = "8.8.8.8:5000"
	if got := realIP(r); got != "8.8.8.8" {
		t.Errorf("kết nối thẳng không được tin header, được %q", got)
	}
	if a, b := limitKey("2001:ee0:1:2::1"), limitKey("2001:ee0:1:2:ffff::9"); a != b {
		t.Errorf("cùng dải /64 phải chung khóa: %q, %q", a, b)
	}
}

func TestBotPattern(t *testing.T) {
	for ua, bot := range map[string]bool{
		"Mozilla/5.0 (compatible; Googlebot/2.1)":                       true,
		"Mozilla/5.0 (Windows NT 10.0) HeadlessChrome/140.0 Safari":     true,
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari": false,
		"Mozilla/5.0 (Linux; Android 13; CUBOT NOTE 21) Chrome/140":     false,
	} {
		if got := botPattern.MatchString(ua); got != bot {
			t.Errorf("%q: %v, cần %v", ua, got, bot)
		}
	}
}

func TestParseCatalog(t *testing.T) {
	pages, subjects, err := parseCatalog(strings.NewReader(`[
		{"title":"MAT1 – A","href":"/subjects/mat1","kind":"folder","context":""},
		{"title":"Chương 1","href":"/subjects/mat1/c1","kind":"folder","context":"MAT1"},
		{"title":"Bài 1","href":"/subjects/mat1/c1/bai-1","kind":"lesson","context":"MAT1 › Chương 1"},
		{"title":"Đề thi","href":"/subjects/mat1/de-thi","kind":"pdf","context":"MAT1"},
		{"title":"Lạ","href":"/khac/x","kind":"lesson","context":""}
	]`))
	if err != nil {
		t.Fatal(err)
	}
	if len(pages) != 2 || pages[0].Subject != "mat1" || pages[1].Kind != kindPDF {
		t.Errorf("pages = %+v", pages)
	}
	if len(subjects) != 1 || subjects["mat1"] != "MAT1 – A" {
		t.Errorf("subjects = %v", subjects)
	}
	for _, bad := range []string{`[]`, `{}`, `<html>`} {
		if _, _, err := parseCatalog(strings.NewReader(bad)); err == nil {
			t.Errorf("%s phải báo lỗi", bad)
		}
	}
}
