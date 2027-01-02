# Triển khai tên miền quản trị từ v1.8.2

## Phạm vi

Giáo viên và học sinh dùng `lenlop.dpdns.org`. Quản trị viên dùng `admin.lenlop.dpdns.org`. Hai host dùng cùng Worker, Cloud Run và PostgreSQL. Trang cũ `/admin` chuyển hướng 302 tới gốc trang quản trị. Trình duyệt giữ fragment kích hoạt. Không chuyển tiếp tham số truy vấn.

| Trang quản trị | Đường dẫn |
| --- | --- |
| Tổng quan | `/` |
| Tài khoản | `/accounts` |
| Mã mời | `/invitations` |
| Thông báo (quản trị cấp cao, từ v1.9.0) | `/notifications` |
| Hỗ trợ | `/support` |
| Nhật ký | `/audit-logs` |

Worker chuyển các trang quản trị hợp lệ về HTML gốc. API quản trị chỉ có `/api/session/` và `/api/admin/`. Worker loại bỏ header xác minh do trình duyệt gửi, kiểm tra Origin hoặc Referer trước khi chuyển tiếp yêu cầu ghi. Django yêu cầu bằng chứng từ Worker cho đăng nhập và API quản trị. URL Cloud Run vẫn phục vụ ứng dụng giáo viên và kiểm tra tình trạng dịch vụ.

Cookie phiên và CSRF trên Cloud Run dùng tiền tố `__Host-`, đường dẫn gốc, Secure và không có Domain. Cookie phiên có HttpOnly. JavaScript đọc cookie CSRF để gửi token. Khi chuyển đổi, người dùng cần đăng nhập lại. Quản trị cần TOTP và phiên hết hạn sau 30 phút. Worker giới hạn 10 POST tới API phiên quản trị mỗi phút cho mỗi IP tại mỗi điểm hiện diện, gồm cả đăng xuất. Sau khi vượt ngưỡng, chờ một phút. Cloudflare Access chưa bật.

## Trước khi phát hành

1. Kiểm tra đúng tài khoản cá nhân, bản sao lưu, phiên bản Worker và revision Cloud Run đang phục vụ. Kiểm tra zone, DNS và khả năng cấp chứng chỉ TLS cho tên miền quản trị. Không dùng lại khóa Django hoặc token tài khoản.
2. Tạo một bí mật ngẫu nhiên riêng gồm 32 byte mã hóa hex. Lưu cùng giá trị dưới tên ADMIN_PROXY_SECRET ở Worker và Google Secret Manager. Gắn phiên bản bí mật vào biến môi trường Cloud Run cùng tên, cấp quyền đọc cho tài khoản chạy dịch vụ. Dùng kênh nhập bí mật, tránh log, Git và lịch sử lệnh. Không đưa giá trị vào frontend. Kiểm tra namespace giới hạn 18201 chưa được dùng chung.
3. Kiểm tra hai cấu hình đã sẵn sàng trước khi phát hành. GitHub Actions chỉ triển khai Cloud Run. Cấu hình Worker nằm ở deploy/lenlop/cloudflare.config.ts và dùng CLI cloudflare. Triển khai Cloud Run trước rồi Worker trong cùng cửa sổ bảo trì. Trong khoảng chuyển tiếp trang quản trị có thể tạm thời không truy cập được. Xác minh chứng chỉ TLS và Worker phục vụ cả hai host. Không bật chuyển hướng vĩnh viễn.
4. Kiểm tra đăng nhập hai tab, TOTP, tải lại từng đường dẫn, Back và đăng xuất độc lập. Kiểm tra API quản trị bị từ chối trên host giáo viên và URL Cloud Run trực tiếp. Kiểm tra cookie, phản hồi riêng tư và không có bí mật trong log. Chỉ thử giới hạn yêu cầu với dữ liệu thử ở môi trường kiểm thử.
5. Nếu cần quay lui, tạm chặn truy cập quản trị, khôi phục cả Worker và revision Cloud Run trước đó, rồi kiểm tra lại đường dẫn cũ. Việc tách tên miền không đổi schema. Bản v1.8.2 còn có migration 0040 thêm giới tính và ngày sinh cho học sinh. Giữ hai cột khi quay lui ứng dụng để tránh mất dữ liệu đã nhập. Kiểm tra và thu hồi các phiên cũ trước khi cho phép đăng nhập trở lại.

## Kiểm thử local

Dùng `./dev` với PostgreSQL cá nhân. Chạy `node --test deploy/lenlop/worker.test.mjs` ở thư mục gốc. Trong frontend, chạy `node check-ui-sections.mjs parallelSessions activation admin security account` với Chrome. Bộ kiểm thử tự tạo dữ liệu giả lập và máy chủ loopback. Các kiểm tra này không xác nhận DNS, TLS hoặc trạng thái production.
