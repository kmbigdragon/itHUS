// Máy chủ đếm lượt xem cho itHUS: nhận lượt đọc qua WebSocket, lưu vào SQLite,
// trả số liệu cho trang /stats. Cách build và chạy xem README.md.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime/debug"
	"sync"
	"time"

	"github.com/kardianos/service"
)

const usage = `Cách dùng: ithus-server [-dir <thư mục>] [lệnh]

Lệnh:
  run                  chạy máy chủ (mặc định)
  install              cài thành dịch vụ Windows, tự chạy khi bật máy
  uninstall            gỡ dịch vụ, dữ liệu vẫn giữ nguyên
  start, stop, restart điều khiển dịch vụ
  status               xem dịch vụ có đang chạy không
  backup               sao lưu cơ sở dữ liệu ngay
  move <cũ> <mới>      chuyển lượt xem sang đường dẫn mới khi đổi tên bài
  version              xem phiên bản

install, uninstall, start, stop, restart cần mở PowerShell bằng quyền Administrator.
`

func main() {
	dir := flag.String("dir", "", "thư mục chứa config.env, data và logs (mặc định là thư mục của file exe)")
	flag.Usage = func() { fmt.Fprint(os.Stderr, usage) }
	flag.Parse()

	if err := execute(*dir, flag.Args()); err != nil {
		fmt.Fprintln(os.Stderr, "Lỗi:", err)
		os.Exit(1)
	}
}

func execute(dir string, args []string) error {
	command := "run"
	if len(args) > 0 {
		command, args = args[0], args[1:]
	}

	if dir == "" {
		exe, err := os.Executable()
		if err != nil {
			return err
		}
		dir = filepath.Dir(exe)
	}
	dir, err := filepath.Abs(dir)
	if err != nil {
		return err
	}

	switch command {
	case "version":
		fmt.Println(version())
		return nil
	case "help":
		fmt.Print(usage)
		return nil
	}

	config, err := LoadConfig(dir)
	if err != nil {
		return fmt.Errorf("cấu hình chưa đúng:\n%w", err)
	}

	switch command {
	case "run":
		return run(config)
	case "install", "uninstall", "start", "stop", "restart", "status":
		return control(config, command)
	case "backup":
		return withStore(config, func(s *Store) error {
			path, err := s.Backup(context.Background(), time.Now().In(config.Zone()).Format(dateOnly), config.BackupKeep)
			if err == nil {
				fmt.Println("Đã sao lưu vào", path)
			}
			return err
		})
	case "move":
		if len(args) != 2 {
			return errors.New("cần đúng hai đường dẫn: move <cũ> <mới>")
		}
		return withStore(config, func(s *Store) error {
			n, err := s.MovePage(context.Background(), args[0], args[1])
			if err == nil {
				fmt.Printf("Đã chuyển %d lượt xem. Khởi động lại máy chủ để số trên trang cập nhật.\n", n)
			}
			return err
		})
	default:
		fmt.Fprint(os.Stderr, usage)
		return fmt.Errorf("không có lệnh %q", command)
	}
}

func withStore(c Config, fn func(*Store) error) error {
	s, err := OpenStore(c)
	if err != nil {
		return err
	}
	return errors.Join(fn(s), s.Close())
}

func version() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "không rõ"
	}
	revision, dirty := "", ""
	for _, s := range info.Settings {
		switch {
		case s.Key == "vcs.revision":
			revision = s.Value[:min(7, len(s.Value))]
		case s.Key == "vcs.modified" && s.Value == "true":
			dirty = "+"
		}
	}
	if revision == "" {
		revision = "dev"
	}
	return revision + dirty + " " + info.GoVersion
}

/* =========================
   MÁY CHỦ
========================= */

// Server gom mọi phần lại và lo việc bật, tắt theo đúng thứ tự.
type Server struct {
	config Config
	log    *slog.Logger
	file   *dailyFile
	store  *Store
	hub    *Hub
	http   *http.Server
	cancel context.CancelFunc
	tasks  sync.WaitGroup
	failed chan error
}

// Launch mở cổng xong mới trả về, nên lỗi như trùng cổng được báo ngay.
func Launch(c Config, echo bool) (*Server, error) {
	log, file, err := newLogger(c, echo)
	if err != nil {
		return nil, fmt.Errorf("không mở được thư mục log: %w", err)
	}
	s := &Server{config: c, log: log, file: file, failed: make(chan error, 1)}
	if err := s.launch(); err != nil {
		log.Error("không khởi động được", "err", err)
		if s.store != nil {
			_ = s.store.Close()
		}
		_ = file.Close()
		return nil, err
	}
	return s, nil
}

func (s *Server) launch() (err error) {
	ctx, cancel := context.WithCancel(context.Background())
	defer func() {
		if err != nil {
			cancel()
		}
	}()
	s.cancel = cancel

	if s.store, err = OpenStore(s.config); err != nil {
		return err
	}
	catalog, err := NewCatalog(ctx, s.store, s.log, s.config.CatalogURL)
	if err != nil {
		return err
	}
	if s.hub, err = NewHub(ctx, s.config, s.store, catalog, s.log); err != nil {
		return err
	}
	listener, err := net.Listen("tcp", s.config.Addr)
	if err != nil {
		return err
	}

	s.http = &http.Server{
		Handler:           NewAPI(s.config, s.store, catalog, s.hub, s.log).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    32 << 10,
		ErrorLog:          slog.NewLogLogger(s.log.Handler(), slog.LevelWarn),
	}
	s.tasks.Go(func() { catalog.Run(ctx, s.config.CatalogEvery) })
	s.tasks.Go(func() { s.hub.Run(ctx) })
	s.tasks.Go(func() { s.housekeeping(ctx) })
	s.tasks.Go(func() {
		if err := s.http.Serve(listener); !errors.Is(err, http.ErrServerClosed) {
			s.failed <- err
		}
	})

	s.log.Info("máy chủ đã chạy", "dia_chi", "http://"+listener.Addr().String(), "phien_ban", version(),
		"du_lieu", s.config.DataDir, "log", s.config.LogDir, "trang", s.config.AllowedOrigins)
	return nil
}

// Shutdown ghi nốt số liệu rồi mới đóng cơ sở dữ liệu.
func (s *Server) Shutdown() error {
	s.log.Info("đang dừng máy chủ")
	s.hub.Stop()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	err := s.http.Shutdown(ctx)
	s.cancel()
	s.tasks.Wait()
	err = errors.Join(err, s.store.Close())
	s.log.Info("đã dừng máy chủ")
	return errors.Join(err, s.file.Close())
}

// housekeeping sao lưu mỗi ngày một lần và ghi dòng tóm tắt định kỳ.
func (s *Server) housekeeping(ctx context.Context) {
	tick := time.NewTicker(15 * time.Minute)
	defer tick.Stop()
	var saved, summary string
	for {
		if day := time.Now().In(s.config.Zone()).Format(dateOnly); s.config.BackupKeep > 0 && day != saved {
			if path, err := s.store.Backup(ctx, day, s.config.BackupKeep); err == nil {
				saved = day
				s.log.Info("đã sao lưu", "file", path)
			} else if ctx.Err() == nil {
				s.log.Error("sao lưu thất bại", "err", err)
			}
		}

		connections, reading, today := s.hub.Counts()
		if line := fmt.Sprint(connections, reading, today); line != summary {
			summary = line
			s.log.Info("tóm tắt", "ket_noi", connections, "dang_doc", reading, "luot_xem_hom_nay", today)
		}

		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

func run(c Config) error {
	if service.Interactive() {
		return runConsole(c)
	}
	return runService(c)
}
