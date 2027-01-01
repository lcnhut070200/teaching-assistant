# Chuẩn bị phát hành Lên Lớp v1.8.0

Phiên bản đề xuất ngày 01/01/2027, đối chiếu với tag local v1.7.1 tại cf08c48. Chưa xác nhận phiên bản đang phục vụ người dùng. Chưa tạo tag hoặc phát hành.

## Phạm vi

- [Quản trị](ADMIN-VI.md) với xác thực hai bước, mã mời nhiều lượt, quản lý tài khoản, hỗ trợ và nhật ký. Điều khoản đăng ký phiên bản 2027-01-01.
- [Năm học](ui-review/school-year/README.md) trong menu chính, lịch nghỉ, điều chỉnh 35 tuần, lưu trữ và khôi phục.
- Kiểm tra [báo cáo quản trị](ui-review/admin/README.md) và [hướng dẫn giáo viên](USER-GUIDE-VI.md).

## Kết quả tại máy phát triển

| Kiểm tra | Kết quả |
| --- | --- |
| PostgreSQL | 253 đạt, 8 bỏ qua. Cả 17 ca quản trị và 6 ca năm học đạt |
| SQLite | 252 đạt, 9 bỏ qua |
| Migration | Không thiếu migration. Đã chạy từ 0036 lên 0038, chạy lại và kiểm tra dữ liệu cũ. pg_dump và pg_restore thành công trên dữ liệu giả lập |
| Playwright | 21 nhóm giao diện, 11 kịch bản trong danh sách CI chạy trên máy chủ thử nghiệm cục bộ, thao tác cảm ứng làm bài 375 và 768 px, 4 lần xuất Word đều đạt |
| Frontend | TypeScript, kiểm tra UI, Vite, Storybook đạt. Storybook cảnh báo TypeScript 7.0 hạn chế suy luận kiểu cho Controls và Docs |
| Cổng tên miền | Hai ca kiểm tra Worker với kết nối giả lập đạt |
| Django check --deploy | Không lỗi với cấu hình mô phỏng. W005 và W021 do chưa bật HSTS cho mọi tên miền con và preload. Chỉ bật sau khi xác minh HTTPS toàn bộ tên miền con và phạm vi cam kết |

Ca bỏ qua cần học liệu riêng hoặc đo hiệu năng. SQLite bỏ qua thêm ca khóa dòng. Chưa kiểm thử thiết bị vật lý, tải lớn, Docker Cloud Run, kho tệp thật hoặc phiên quản trị thật. Lượt kiểm tra giao diện dùng Chrome cục bộ, dữ liệu giả và kết nối loopback.

## Điều kiện phát hành

1. Xác nhận commit đang chạy, revision, image digest và migration gần nhất. So sánh ứng viên trên nền v1.7.1 với phiên bản thực tế trước khi hợp nhất. Nhánh feature/chatbot-ai có lịch sử khác. Không phát hành trực tiếp HEAD hoặc đưa bộ nhớ đệm, dữ liệu cá nhân, thay đổi xóa tệp mẫu vào gói.
2. Chạy [CI](../.github/workflows/checks.yml) trên đúng commit, bao gồm ảnh Docker. Kiểm tra tải lại /admin, /settings, /years, /edit-classes và /api/session/. Xác nhận tài khoản ứng dụng có quyền trên bảng và sequence mới. Chuẩn bị thiết bị cá nhân để quét mã QR khi đăng nhập quản trị lần đầu.
3. Trước khi công bố release, đưa hệ thống vào thời gian bảo trì, tạm ngừng ghi, đặc biệt đăng ký trên cả tên miền và URL dịch vụ gốc. Xác minh thao tác bị chặn. Workflow hiện chưa tự động làm bước này. Giữ đường kiểm tra chỉ đọc của workflow khả dụng. Nếu không bảo đảm được, hoãn phát hành.
4. Tạo và kiểm tra [bản sao lưu](BACKUP-RESTORE.md) PostgreSQL và kho tệp. Xác nhận khôi phục vào môi trường riêng. Ghi thời điểm cùng số lượng tài khoản, mã đã dùng, lớp, năm học và báo giảng. Không ghi mã mời, khóa hay hồ sơ cá nhân vào báo cáo.
5. Công bố GitHub Release phiên bản v1.8.0 trên đúng commit sẽ kích hoạt [workflow](../.github/workflows/release.yml). Migration chạy trước khi chuyển traffic. Xác minh 0037, 0038 và 100% traffic ở bản mới. Đối chiếu mã cũ giữ giới hạn một lượt, lịch sử chấp thuận, lớp và ngày học. Không cấp mã mới khi bản cũ còn nhận yêu cầu.
6. Trong thời gian bảo trì, dùng lối truy cập giới hạn cho người vận hành. Kiểm tra /admin bằng tài khoản riêng và TOTP, giáo viên bị từ chối, mã thử giới hạn hai lượt, nhật ký và trả lời hỗ trợ. Chỉ dùng tài khoản kiểm thử cho các thao tác thay đổi dữ liệu. Kiểm tra đổi năm, TKB, liên kết học sinh, tải tệp và xuất Word. Mở lại đăng ký sau khi các bước đạt. Theo dõi lỗi đăng nhập, quyền DB, lỗi 5xx và báo giảng.

## Nếu có sự cố

Giữ trạng thái bảo trì và bảo toàn dữ liệu phát sinh. Nếu migration đã chạy nhưng deploy thất bại, kiểm tra trạng thái DB trước khi chạy lại. 0037 có bước chuyển dữ liệu không thể đảo tự động. Không chạy migrate ngược hoặc chỉ chuyển traffic về bản cũ khi có mã nhiều lượt. Ưu tiên sửa tiến trên schema mới. Nếu buộc phải khôi phục, phục hồi bản sao đã kiểm chứng vào DB riêng, đối soát dữ liệu mới và kho tệp rồi chuyển đồng bộ phiên bản ứng dụng và DB sau khi được phê duyệt.
