# Máy chủ thống kê của itHUS

Chương trình nhỏ viết bằng Go, đếm lượt xem từng bài và cấp số liệu cho trang [`/stats`](https://ithus.bigdragon.info.vn/stats).

- Lưu vào SQLite, chỉ có một file `data/ithus.db`, không phải cài thêm hệ quản trị cơ sở dữ liệu.
- Cập nhật tức thời qua WebSocket: số lượt xem, số người đang đọc.
- Ghi log theo ngày, tự xoá log cũ, tự sao lưu dữ liệu mỗi ngày.
- Cài được thành dịch vụ Windows, tự chạy khi bật máy và tự khởi động lại khi gặp lỗi.

```text
Trình duyệt ──► Cloudflare ──► cloudflared ──► ithus-server (127.0.0.1:8787) ──► data/ithus.db
                               └──────────── máy chủ Windows của bạn ────────────┘
```

Máy chủ tắt thì trang itHUS vẫn chạy bình thường, chỉ ẩn số lượt xem.

## 1. Build

Cần [Go](https://go.dev/dl/) 1.26 trở lên. Không cần gcc hay thư viện nào khác.

Mở PowerShell:

```powershell
cd server
go build -trimpath -ldflags "-s -w" -o dist\ithus-server.exe .
```

Lần đầu mất vài phút vì phải biên dịch SQLite, các lần sau chỉ vài giây. Kết quả là một file `dist\ithus-server.exe` chạy độc lập: máy chủ không cần cài Go, bạn có thể build ở máy mình rồi chép sang.

Muốn kiểm tra code trước khi build thì chạy `go test .`

## 2. Chạy thử

Trên máy chủ, tạo một thư mục riêng, ví dụ `C:\ithus-server`, rồi chép vào đó:

```text
C:\ithus-server\
├── ithus-server.exe
└── config.env          ← chép từ config.example.env, có thể bỏ qua nếu dùng mặc định
```

```powershell
cd C:\ithus-server
.\ithus-server.exe
```

Mở <http://127.0.0.1:8787/healthz>, thấy `"ok":true` là được. Trong cửa sổ PowerShell phải có dòng `đã cập nhật danh sách bài học`, nghĩa là máy chủ đã đọc được danh sách bài từ trang itHUS. Bấm Ctrl + C để dừng.

## 3. Cài thành dịch vụ Windows

Mở PowerShell bằng **Run as administrator**:

```powershell
cd C:\ithus-server
.\ithus-server.exe install
.\ithus-server.exe start
.\ithus-server.exe status
```

Dịch vụ tên `ithus-server`, tự chạy sau khi máy khởi động (chậm hơn các dịch vụ khác một chút) và tự chạy lại sau 10 giây nếu bị lỗi. Nó dùng tài khoản `LocalService` ít quyền có sẵn của Windows; lệnh `install` cấp cho tài khoản này quyền đọc thư mục chương trình và quyền ghi hai thư mục `data`, `logs`.

| Lệnh | Tác dụng |
| --- | --- |
| `run` | Chạy trong cửa sổ hiện tại (mặc định) |
| `install`, `uninstall` | Cài, gỡ dịch vụ. Gỡ không xoá dữ liệu |
| `start`, `stop`, `restart` | Điều khiển dịch vụ |
| `status` | Xem dịch vụ có đang chạy không |
| `backup` | Sao lưu ngay |
| `move <cũ> <mới>` | Chuyển lượt xem sang đường dẫn mới khi đổi tên bài |
| `version` | Xem phiên bản |

## 4. Đưa ra Internet bằng Cloudflare Tunnel

1. Cài `cloudflared` trên máy chủ:

   ```powershell
   winget install --id Cloudflare.cloudflared
   ```

2. Trên trang quản trị Cloudflare, tạo một tunnel, chọn Windows, rồi chép lệnh cài đặt được hiện ra. Chạy lệnh đó trong PowerShell quyền Administrator, nó có dạng:

   ```powershell
   cloudflared.exe service install <mã của tunnel>
   ```

   Mã này cho phép chạy tunnel của bạn, đừng gửi cho ai hay đưa lên GitHub.

3. Trong tunnel vừa tạo, mở tab **Routes**, chọn **Add route** rồi **Published application**:

   | Mục | Điền |
   | --- | --- |
   | Subdomain | `ithus-live` |
   | Domain | `bigdragon.info.vn` |
   | Service URL | `http://127.0.0.1:8787` |

4. Mở <https://ithus-live.bigdragon.info.vn/healthz> trên điện thoại, thấy `"ok":true` là xong.

Vài lưu ý:

- Dùng `ithus-live.bigdragon.info.vn`, đừng dùng `live.ithus.bigdragon.info.vn`: chứng chỉ miễn phí của Cloudflare chỉ có hiệu lực cho một cấp tên miền con.
- Điền `127.0.0.1` thay vì `localhost`, vì `localhost` có thể được hiểu là địa chỉ IPv6 mà máy chủ không lắng nghe.
- Không cần mở cổng trên router hay tường lửa.
- `cloudflared` trên Windows không tự cập nhật. Thỉnh thoảng chạy `winget upgrade --id Cloudflare.cloudflared`, rồi khởi động lại dịch vụ `cloudflared`.

## 5. Nối với trang web

Trên Netlify, thêm biến môi trường cho dự án rồi deploy lại:

```text
NEXT_PUBLIC_STATS_URL=https://ithus-live.bigdragon.info.vn
```

Sau khi deploy, xoá cache trên Cloudflare (Purge Everything) để người đọc nhận trang mới. Dưới tiêu đề mỗi bài sẽ có số lượt xem, thanh menu có thêm mục **Thống kê**. Muốn tắt thì xoá biến này và deploy lại.

## Chạy thử cả hai ở máy

Cho phép trang chạy ở máy kết nối bằng cách tạo `server/config.env`:

```text
ITHUS_ALLOWED_ORIGINS=http://localhost:3000
```

Tạo `.env.local` ở thư mục gốc của dự án:

```text
NEXT_PUBLIC_STATS_URL=http://127.0.0.1:8787
```

Rồi chạy hai cửa sổ:

```powershell
cd server; go run . -dir .
pnpm dev
```

Danh sách bài vẫn lấy từ trang chính thức. Nếu đang viết bài mới chưa đăng, thêm `ITHUS_CATALOG_URL=http://localhost:3000/api/search` để máy chủ nhận ra bài đó.

## Cấu hình

Ghi vào `config.env` cạnh file exe, hoặc đặt biến môi trường cùng tên (biến môi trường được ưu tiên). Đổi xong phải khởi động lại. Có sẵn mẫu ở [`config.example.env`](config.example.env).

| Tên | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `ITHUS_ADDR` | `127.0.0.1:8787` | Địa chỉ lắng nghe. Giữ `127.0.0.1` để chỉ `cloudflared` gọi được |
| `ITHUS_SITE_URL` | `https://ithus.bigdragon.info.vn` | Địa chỉ trang itHUS |
| `ITHUS_ALLOWED_ORIGINS` | trống | Các trang khác được phép kết nối, cách nhau bằng dấu phẩy |
| `ITHUS_CATALOG_URL` | `<trang>/api/search` | Nơi lấy danh sách bài |
| `ITHUS_CATALOG_MINUTES` | `30` | Bao lâu tải lại danh sách bài |
| `ITHUS_DATA_DIR` | `data` | Thư mục dữ liệu |
| `ITHUS_BACKUP_KEEP` | `7` | Số bản sao lưu giữ lại, `0` là tắt |
| `ITHUS_LOG_DIR` | `logs` | Thư mục log |
| `ITHUS_LOG_LEVEL` | `info` | `debug`, `info`, `warn` hoặc `error` |
| `ITHUS_LOG_KEEP_DAYS` | `30` | Số ngày giữ log |
| `ITHUS_LOG_FULL_IP` | `false` | `true` thì log ghi IP đầy đủ |
| `ITHUS_UTC_OFFSET` | `7` | Múi giờ để chia ngày |
| `ITHUS_VIEW_COOLDOWN_MINUTES` | `30` | Mở lại bài trong khoảng này không tính lượt mới |
| `ITHUS_MAX_CONN_PER_IP` | `200` | Số kết nối cùng lúc tối đa từ một IP |
| `ITHUS_VIEWS_PER_HOUR_PER_IP` | `1000` | Số lượt xem mới tối đa mỗi giờ từ một IP |

Hai giới hạn cuối để khá rộng vì mọi người trong trường có thể chung một IP.

## Log

Mỗi ngày một file `logs\ithus-<năm-tháng-ngày>.log`. Xem trực tiếp:

```powershell
Get-Content -Wait -Tail 30 -Encoding utf8 "logs\ithus-$(Get-Date -Format yyyy-MM-dd).log"
```

```text
time="2026-12-28 16:55:01.010" level=INFO msg="máy chủ đã chạy" dia_chi=http://127.0.0.1:8787 …
time="2026-12-28 16:58:39.791" level=INFO msg="lượt xem mới" bai=/subjects/… tong=880 thiet_bi=desktop ip=113.161.10.0/24
time="2026-12-28 16:58:49.491" level=INFO msg="ngắt kết nối" ip=113.161.10.0/24 giay=29 luot_moi=1 ma=1001
time="2026-12-28 17:00:16.339" level=INFO msg="yêu cầu" method=GET path=/api/stats query="range=30d" status=200 ms=2 …
```

- Chỉ xem lỗi: `Select-String -Path logs\*.log -Pattern "level=(WARN|ERROR)"`.
- Có dòng `tóm tắt` mỗi 15 phút khi có thay đổi: số kết nối, số người đang đọc, lượt xem trong ngày.
- Dịch vụ không chạy được mà không có log nào thì xem Event Viewer, mục Windows Logs › Application.

## Dữ liệu và sao lưu

Mọi thứ nằm trong `data\ithus.db`. Mỗi ngày máy chủ chép một bản vào `data\backups\` và giữ 7 bản gần nhất. Các bản này nằm cùng ổ đĩa, nên thỉnh thoảng hãy chép thư mục `backups` sang máy khác hoặc lên đám mây.

Khôi phục từ một bản sao lưu:

```powershell
.\ithus-server.exe stop
Remove-Item data\ithus.db, data\ithus.db-wal, data\ithus.db-shm -ErrorAction SilentlyContinue
Copy-Item data\backups\ithus-2026-12-27.db data\ithus.db
.\ithus-server.exe start
```

Đừng chép thẳng `ithus.db` khi máy chủ đang chạy, vì phần mới ghi còn nằm trong file `-wal`. Dùng lệnh `backup`.

**Đổi tên bài** làm đổi đường dẫn, nên bài sẽ đếm lại từ 0. Muốn giữ lượt xem cũ, đợi trang mới deploy xong rồi chạy:

```powershell
.\ithus-server.exe restart
.\ithus-server.exe stop
.\ithus-server.exe move /subjects/mat3533-hoc-may/ten-cu /subjects/mat3533-hoc-may/ten-moi
.\ithus-server.exe start
```

Khởi động lại một lần trước để máy chủ đọc được đường dẫn mới.

## Cập nhật phiên bản mới

```powershell
.\ithus-server.exe stop
Copy-Item <nơi build>\ithus-server.exe C:\ithus-server\ -Force
.\ithus-server.exe start
```

Dữ liệu và cấu hình giữ nguyên.

## Đếm như thế nào

- **Lượt xem**: một trình duyệt mở một bài. Mở lại cùng bài trong vòng 30 phút kể từ lần hoạt động cuối vẫn là lượt cũ.
- **Người đọc**: mỗi trình duyệt có một mã ngẫu nhiên, máy chủ băm mã đó rồi mới lưu. Cơ sở dữ liệu không có tên, email hay IP. Một người dùng hai máy được tính là hai.
- **Thời gian đọc**: máy chủ tự đo khi tab đang mở. Ẩn tab, hoặc để yên 5 phút (30 phút với PDF) thì ngừng tính.
- **Lượt bấm**: chép code, mở PDF, tải PDF, bấm liên kết ra ngoài.
- Chỉ đường dẫn có thật trên trang mới được đếm, và chỉ nhận kết nối từ trang itHUS. Trình thu thập như Googlebot bị bỏ qua.

Những chặn này đủ cho dùng bình thường, nhưng không chống được người cố tình viết chương trình để tăng lượt xem.

## API

| Đường dẫn | Trả về |
| --- | --- |
| `GET /healthz` | Tình trạng máy chủ |
| `GET /api/stats` | Toàn bộ số liệu của trang thống kê, dạng JSON |
| `GET /ws` | WebSocket, các loại tin xem đầu file [`hub.go`](hub.go) |

`/api/stats` nhận các tham số: `range` (`today`, `7d`, `30d`, `90d`, `365d`, `all`), `subject` (ví dụ `mat3533-hoc-may`), `kind` (`lesson` hoặc `pdf`), `path` (một bài cụ thể).

## Gặp lỗi

| Hiện tượng | Cách xử lý |
| --- | --- |
| `bind: Only one usage of each socket address` | Cổng 8787 đang bị dùng, thường là do dịch vụ đang chạy. Dừng dịch vụ hoặc đổi `ITHUS_ADDR` |
| Log báo `không tải được danh sách bài học` | Máy chủ không vào được trang itHUS. Mở `ITHUS_CATALOG_URL` trên máy đó để kiểm tra |
| Log báo `từ chối kết nối từ trang lạ` | Địa chỉ trang chưa có trong `ITHUS_SITE_URL` hoặc `ITHUS_ALLOWED_ORIGINS` |
| Trang không hiện lượt xem, log không có gì | Kiểm tra `NEXT_PUBLIC_STATS_URL`, đã deploy lại và xoá cache Cloudflare chưa |
| Cloudflare báo lỗi 502 hoặc 1033 | 502: `ithus-server` đang tắt. 1033: `cloudflared` đang tắt |
| `install` báo `Access is denied` | Mở PowerShell bằng quyền Administrator |

## Code

| File | Nội dung |
| --- | --- |
| `main.go` | Các lệnh, bật và tắt máy chủ, sao lưu định kỳ |
| `service.go` | Dịch vụ Windows |
| `config.go`, `logging.go` | Cấu hình, log theo ngày |
| `store.go`, `stats.go` | SQLite, tính số liệu |
| `catalog.go` | Danh sách bài lấy từ trang itHUS |
| `hub.go` | Kết nối WebSocket, người đang đọc |
| `http.go`, `limit.go` | API, giới hạn theo IP |
