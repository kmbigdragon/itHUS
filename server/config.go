package main

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// configFile nằm cạnh file exe (hoặc trong thư mục truyền bằng -dir).
const configFile = "config.env"

// Config là toàn bộ cấu hình của máy chủ.
// Thứ tự ưu tiên: biến môi trường > config.env > giá trị mặc định.
type Config struct {
	Dir string // thư mục gốc, các đường dẫn tương đối tính từ đây

	Addr           string        // địa chỉ lắng nghe
	SiteURL        string        // địa chỉ trang itHUS
	AllowedOrigins []string      // các trang được phép kết nối
	CatalogURL     string        // nơi lấy danh sách bài học
	CatalogEvery   time.Duration // chu kỳ cập nhật danh sách bài học

	DataDir    string // chứa ithus.db và thư mục backups
	BackupKeep int    // số bản sao lưu giữ lại, 0 là tắt

	LogDir      string
	LogLevel    slog.Level
	LogKeepDays int
	LogFullIP   bool

	UTCOffset    time.Duration // múi giờ dùng để chia ngày, giờ
	ViewCooldown time.Duration // mở lại bài trong khoảng này không tính lượt mới
	MaxConnPerIP int
	ViewsPerHour int // số lượt xem mới tối đa mỗi giờ từ một IP
}

// LoadConfig đọc config.env trong dir rồi áp biến môi trường lên trên.
func LoadConfig(dir string) (Config, error) {
	file, err := readEnvFile(filepath.Join(dir, configFile))
	if err != nil {
		return Config{}, err
	}
	return parseConfig(dir, func(key string) string {
		if v, ok := os.LookupEnv(key); ok {
			return strings.TrimSpace(v)
		}
		return file[key]
	})
}

func parseConfig(dir string, get func(string) string) (Config, error) {
	var errs []error

	text := func(key, def string) string {
		if v := get(key); v != "" {
			return v
		}
		return def
	}
	number := func(key string, def, low, high int) int {
		v := get(key)
		if v == "" {
			return def
		}
		n, err := strconv.Atoi(v)
		if err != nil || n < low || n > high {
			errs = append(errs, fmt.Errorf("%s phải là số nguyên từ %d đến %d, đang là %q", key, low, high, v))
			return def
		}
		return n
	}
	boolean := func(key string, def bool) bool {
		v := get(key)
		if v == "" {
			return def
		}
		b, err := strconv.ParseBool(v)
		if err != nil {
			errs = append(errs, fmt.Errorf("%s phải là true hoặc false, đang là %q", key, v))
			return def
		}
		return b
	}
	origin := func(key, v string) string {
		u, err := url.Parse(v)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			errs = append(errs, fmt.Errorf("%s phải có dạng https://ten-mien, đang là %q", key, v))
			return ""
		}
		return strings.ToLower(u.Scheme + "://" + u.Host)
	}
	folder := func(key, def string) string {
		p := filepath.FromSlash(text(key, def))
		if !filepath.IsAbs(p) {
			p = filepath.Join(dir, p)
		}
		return p
	}

	c := Config{
		Dir:          dir,
		Addr:         text("ITHUS_ADDR", "127.0.0.1:8787"),
		SiteURL:      strings.TrimRight(text("ITHUS_SITE_URL", "https://ithus.bigdragon.info.vn"), "/"),
		CatalogEvery: time.Duration(number("ITHUS_CATALOG_MINUTES", 30, 1, 1440)) * time.Minute,
		DataDir:      folder("ITHUS_DATA_DIR", "data"),
		BackupKeep:   number("ITHUS_BACKUP_KEEP", 7, 0, 365),
		LogDir:       folder("ITHUS_LOG_DIR", "logs"),
		LogKeepDays:  number("ITHUS_LOG_KEEP_DAYS", 30, 1, 3650),
		LogFullIP:    boolean("ITHUS_LOG_FULL_IP", false),
		UTCOffset:    time.Duration(number("ITHUS_UTC_OFFSET", 7, -12, 14)) * time.Hour,
		ViewCooldown: time.Duration(number("ITHUS_VIEW_COOLDOWN_MINUTES", 30, 1, 1440)) * time.Minute,
		MaxConnPerIP: number("ITHUS_MAX_CONN_PER_IP", 200, 1, 100000),
		ViewsPerHour: number("ITHUS_VIEWS_PER_HOUR_PER_IP", 1000, 1, 1000000),
	}

	if err := c.LogLevel.UnmarshalText([]byte(text("ITHUS_LOG_LEVEL", "info"))); err != nil {
		errs = append(errs, errors.New("ITHUS_LOG_LEVEL phải là debug, info, warn hoặc error"))
	}

	site := origin("ITHUS_SITE_URL", c.SiteURL)
	c.CatalogURL = text("ITHUS_CATALOG_URL", c.SiteURL+"/api/search")
	c.AllowedOrigins = []string{site}
	for _, v := range strings.Split(get("ITHUS_ALLOWED_ORIGINS"), ",") {
		if v = strings.TrimSpace(v); v == "" {
			continue
		}
		if o := origin("ITHUS_ALLOWED_ORIGINS", v); o != "" && o != site {
			c.AllowedOrigins = append(c.AllowedOrigins, o)
		}
	}

	return c, errors.Join(errs...)
}

// readEnvFile đọc file dạng KEY=VALUE. Không có file thì trả về map rỗng.
func readEnvFile(path string) (map[string]string, error) {
	values := map[string]string{}
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return values, nil
	}
	if err != nil {
		return nil, err
	}

	// Notepad có thể lưu kèm BOM ở đầu file
	raw = bytes.TrimPrefix(raw, []byte("\ufeff"))
	scanner := bufio.NewScanner(bytes.NewReader(raw))
	for n := 1; scanner.Scan(); n++ {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			return nil, fmt.Errorf("%s dòng %d thiếu dấu =", configFile, n)
		}
		value = strings.TrimSpace(value)
		if len(value) >= 2 && (value[0] == '"' || value[0] == '\'') && value[len(value)-1] == value[0] {
			value = value[1 : len(value)-1]
		}
		values[strings.TrimSpace(key)] = value
	}
	return values, scanner.Err()
}
