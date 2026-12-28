package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"syscall"

	"github.com/kardianos/service"
)

const serviceName = "ithus-server"

// runConsole chạy trong cửa sổ dòng lệnh, Ctrl+C để dừng.
func runConsole(c Config) error {
	s, err := Launch(c, true)
	if err != nil {
		return err
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	select {
	case <-stop:
		return s.Shutdown()
	case err := <-s.failed:
		return errors.Join(err, s.Shutdown())
	}
}

// program là máy chủ khi chạy dưới dạng dịch vụ.
type program struct {
	config Config
	server *Server
}

func (p *program) Start(service.Service) (err error) {
	p.server, err = Launch(p.config, false)
	if err != nil {
		return err
	}
	go func() {
		// Thoát với mã lỗi để Windows tự khởi động lại dịch vụ
		if err := <-p.server.failed; err != nil {
			p.server.log.Error("máy chủ dừng đột ngột", "err", err)
			_ = p.server.Shutdown()
			os.Exit(1)
		}
	}()
	return nil
}

func (p *program) Stop(service.Service) error { return p.server.Shutdown() }

func newService(c Config) (service.Service, error) {
	config := &service.Config{
		Name:        serviceName,
		DisplayName: "itHUS - máy chủ thống kê",
		Description: "Đếm lượt xem bài học và phục vụ trang thống kê của itHUS.",
		Arguments:   []string{"-dir", c.Dir, "run"},
		Option: service.KeyValue{
			"DelayedAutoStart":       true,
			"OnFailure":              "restart",
			"OnFailureDelayDuration": "10s",
			"OnFailureResetPeriod":   86400,
		},
	}
	if runtime.GOOS == "windows" {
		// Tài khoản ít quyền có sẵn của Windows, không cần mật khẩu
		config.UserName = `NT AUTHORITY\LocalService`
	}
	return service.New(&program{config: c}, config)
}

func runService(c Config) error {
	svc, err := newService(c)
	if err != nil {
		return err
	}
	if err := svc.Run(); err != nil {
		// Lỗi trước khi mở được file log thì chỉ còn Event Viewer để xem
		if l, lerr := svc.Logger(nil); lerr == nil {
			_ = l.Error(err)
		}
		return err
	}
	return nil
}

func control(c Config, command string) error {
	svc, err := newService(c)
	if err != nil {
		return err
	}

	if command == "status" {
		status, err := svc.Status()
		switch {
		case errors.Is(err, service.ErrNotInstalled):
			fmt.Println("Chưa cài dịch vụ.")
			return nil
		case err != nil:
			return err
		case status == service.StatusRunning:
			fmt.Println("Dịch vụ đang chạy.")
		default:
			fmt.Println("Dịch vụ đang dừng.")
		}
		return nil
	}

	if command == "install" {
		if err := prepareFolders(c); err != nil {
			return err
		}
	}
	if err := service.Control(svc, command); err != nil {
		return fmt.Errorf("%w\n(cần chạy trong PowerShell mở bằng quyền Administrator)", err)
	}
	switch command {
	case "install":
		fmt.Println("Đã cài dịch vụ. Chạy tiếp: ithus-server start")
	case "uninstall":
		fmt.Println("Đã gỡ dịch vụ. Dữ liệu vẫn còn ở", c.DataDir)
	default:
		fmt.Println("Xong.")
	}
	return nil
}

// prepareFolders tạo data, logs và cho tài khoản LocalService quyền cần thiết:
// đọc thư mục chương trình, ghi hai thư mục dữ liệu.
func prepareFolders(c Config) error {
	for _, dir := range []string{c.DataDir, c.LogDir} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	if runtime.GOOS != "windows" {
		return nil
	}
	const localService = "*S-1-5-19" // SID cố định, không phụ thuộc ngôn ngữ Windows
	grants := []struct{ dir, right string }{
		{c.Dir, "RX"},
		{c.DataDir, "M"},
		{c.LogDir, "M"},
	}
	for _, g := range grants {
		out, err := exec.Command("icacls", g.dir, "/grant", localService+":(OI)(CI)"+g.right).CombinedOutput()
		if err != nil {
			return fmt.Errorf("không cấp được quyền cho %s: %s", g.dir, out)
		}
	}
	return nil
}
