package main

import (
	"log/slog"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	logPrefix = "ithus-"
	logSuffix = ".log"
	dateOnly  = time.DateOnly
)

// dailyFile ghi log vào file theo ngày (ithus-2026-01-31.log) và xóa file quá hạn.
// Mọi dòng cũng được in ra màn hình khi chạy bằng tay.
type dailyFile struct {
	mu   sync.Mutex
	dir  string
	keep int
	zone *time.Location
	now  func() time.Time
	echo bool

	day  string
	file *os.File
}

func (d *dailyFile) Write(p []byte) (int, error) {
	d.mu.Lock()
	defer d.mu.Unlock()

	if d.echo {
		// Chạy dạng dịch vụ thì không có màn hình, lỗi ở đây bỏ qua được
		_, _ = os.Stderr.Write(p)
	}

	if day := d.now().In(d.zone).Format(dateOnly); d.file == nil || day != d.day {
		if err := d.open(day); err != nil {
			return 0, err
		}
	}
	return d.file.Write(p)
}

func (d *dailyFile) open(day string) error {
	if err := os.MkdirAll(d.dir, 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(filepath.Join(d.dir, logPrefix+day+logSuffix), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	// BOM để Notepad và PowerShell 5.1 đọc đúng tiếng Việt
	if info, err := f.Stat(); err == nil && info.Size() == 0 {
		_, _ = f.WriteString("\ufeff")
	}
	if d.file != nil {
		_ = d.file.Close()
	}
	d.file, d.day = f, day
	d.prune()
	return nil
}

func (d *dailyFile) prune() {
	oldest := d.now().In(d.zone).AddDate(0, 0, -d.keep).Format(dateOnly)
	entries, err := os.ReadDir(d.dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		day, ok := datedName(e.Name(), logPrefix, logSuffix)
		if ok && day < oldest {
			_ = os.Remove(filepath.Join(d.dir, e.Name()))
		}
	}
}

func (d *dailyFile) Close() error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.file == nil {
		return nil
	}
	err := d.file.Close()
	d.file = nil
	return err
}

// datedName tách ngày khỏi tên file prefix + YYYY-MM-DD + suffix.
// Tên khác dạng này trả về ok = false, nhờ vậy không bao giờ xóa nhầm file lạ.
func datedName(name, prefix, suffix string) (day string, ok bool) {
	rest, ok := strings.CutPrefix(name, prefix)
	if !ok {
		return "", false
	}
	if day, ok = strings.CutSuffix(rest, suffix); !ok {
		return "", false
	}
	_, err := time.Parse(dateOnly, day)
	return day, err == nil
}

// newLogger mở file log ngay để báo lỗi sớm nếu thư mục không ghi được.
func newLogger(c Config, echo bool) (*slog.Logger, *dailyFile, error) {
	out := &dailyFile{
		dir:  c.LogDir,
		keep: c.LogKeepDays,
		zone: c.Zone(),
		now:  time.Now,
		echo: echo,
	}
	out.mu.Lock()
	err := out.open(time.Now().In(out.zone).Format(dateOnly))
	out.mu.Unlock()
	if err != nil {
		return nil, nil, err
	}

	handler := slog.NewTextHandler(out, &slog.HandlerOptions{
		Level: c.LogLevel,
		ReplaceAttr: func(groups []string, a slog.Attr) slog.Attr {
			if a.Key == slog.TimeKey && len(groups) == 0 {
				return slog.String(a.Key, a.Value.Time().In(out.zone).Format("2006-01-02 15:04:05.000"))
			}
			return a
		},
	})
	return slog.New(handler), out, nil
}

// Zone là múi giờ dùng cho log và để chia ngày trong thống kê.
func (c Config) Zone() *time.Location {
	return time.FixedZone("local", int(c.UTCOffset/time.Second))
}

// maskIP che phần cuối của địa chỉ để log không lưu IP đầy đủ của người đọc.
func maskIP(ip string) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return "?"
	}
	bits := 48
	if addr = addr.Unmap(); addr.Is4() {
		bits = 24
	}
	prefix, err := addr.Prefix(bits)
	if err != nil {
		return "?"
	}
	return prefix.String()
}
