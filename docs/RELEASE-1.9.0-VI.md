# V1.9.0 · Thông báo trong Lên Lớp

**Nghiệm thu local ngày 02/01/2027.** Nhánh `release/v1.9.0` trong `.worktrees/v1.9.0` xuất phát từ v1.8.3 tại `bb88c1c`. Các thử nghiệm sử dụng tài khoản và tin nhắn giả. Chưa triển khai production, chưa liên hệ giáo viên. Không cần dịch vụ email hoặc SMS.

## Luồng đã kiểm tra

| Trang | Hành vi và kết quả |
| --- | --- |
| Quản trị → Mã mời và Tài khoản | Tìm nhóm và chọn nhóm có sẵn, tạo nhóm khi lưu, phân loại bằng nhãn. Cùng tên chỉ khác chữ hoa hoặc khoảng trắng dùng chung mã nhóm. Tên trường trong hồ sơ độc lập với nhóm. |
| Quản trị → Thông báo | Chỉ quản trị cấp cao đã xác thực hai bước được truy cập. Chặn gửi thiếu thông tin. Tìm tên không dấu, lọc nhóm và nhãn, chọn nhiều lần, bỏ từng người, lưu nháp và tải lại. |
| Xem trước và xác nhận | Hiển thị danh sách người nhận, yêu cầu xem lại nếu bản nháp, nhóm hoặc quyền thay đổi. Bản xem trước có hiệu lực 10 phút. Tài khoản mới vào nhóm sau khi chốt danh sách không nhận tin cũ. Mô phỏng mất mạng và thử gửi lại. Hai yêu cầu đồng thời tạo một lần gửi và một sự kiện nhật ký. |
| Tài khoản giáo viên → Thông báo | Kiểm tra số tin chưa đọc, mở tin, lọc, đồng bộ số đã đọc, trạng thái trống sau thu hồi và cách ly người nhận. Kiểm tra riêng góp ý, phản hồi và ghi chú nội bộ. |
| Lịch sử gửi và nhật ký | Xác minh số người đọc trước và sau khi mở tin, hủy thao tác thu hồi và xác nhận thu hồi. Nhật ký không ghi nội dung. |
| Trợ giúp | Đã cập nhật hướng dẫn trong ứng dụng, [quản trị](ADMIN-VI.md), [Markdown tiếng Việt](USER-GUIDE-VI.md), [tiếng Anh](USER-GUIDE.md), [PDF](USER-GUIDE-VI.pdf) và thông tin quyền riêng tư. Kiểm tra bản in 59 trang, 49 liên kết, chỉ thay đổi trang 5. |

## Kết quả kỹ thuật

- Django và PostgreSQL tạm chạy 308 ca với học liệu riêng, đạt 307 và bỏ qua đúng mẫu tuần 15 khối 4 bị thiếu. Sau đó bổ sung hai ca về người nhận mới và gửi đồng thời. Lượt kiểm tra cuối không kèm học liệu riêng đạt 301/310, chín ca cần mẫu hoặc bật đo thời gian đã bỏ qua. Nhóm kiểm thử quản trị và thông báo đạt 27/27.
- Hai lượt nâng cấp 0040 → 0041 và quay về 0040 với tên nhóm trùng và địa phương khác nhau, giữ nguyên giá trị nhóm cũ, mã mời và nhãn. Kiểm tra Django không còn thay đổi model thiếu migration.
- TypeScript, quy tắc giao diện, Vite và 5 kiểm thử Worker mô phỏng đều đạt. Playwright chạy Chrome với hai hostname loopback, kiểm tra quản trị, phiên song song, kích hoạt, bảo mật và tài khoản. Các màn hình thông báo được kiểm tra ở 320, 375, 768 và 1366 px, gồm tràn ngang, đóng mở từng mục và hộp thoại toàn màn hình trên điện thoại.
- Có thể lặp lại kiểm tra bằng `node check-ui-sections.mjs admin parallelSessions activation security account` trong frontend và `.venv/bin/python backend/manage.py test plans.test_notices plans.test_administration plans.test_admin_site` trên cơ sở dữ liệu thử riêng.

## Giới hạn và phát hành

1. Mỗi quản trị cấp cao có một bản nháp lưu thủ công. Xem trước cũng lưu nháp. Bộ đếm tin kiểm tra định kỳ 60 giây, hộp thư đang mở kiểm tra mỗi 30 giây khi tab hoạt động. Tin đã bị thu hồi biến mất khi tải lại hoặc đồng bộ thành công. Không thể xóa nội dung người nhận đã sao chép.
2. Trước khi phát hành, sao lưu và chạy CI đúng commit. Migration 0041 thêm nhóm, thông báo và trạng thái từng người nhận. Giữ các trường chữ cũ. Nếu có tên khác cách viết hoặc khác địa phương, kiểm tra danh sách **Cần xác nhận nhóm** trước khi gửi. Kiểm tra thêm mã mời cũ dùng các nhóm đó.
3. Phải cập nhật [Worker quản trị](ADMIN-HOST-VI.md) cho đường dẫn `/notifications` trong cùng đợt với ứng dụng. Kiểm tra tải lại trực tiếp trên tên miền quản trị. Chỉ nghiệm thu với giáo viên giả. Chưa kiểm tra dịch vụ thật, tải lớn hoặc độ trễ production.
4. Khi cần quay lui, dùng revision ứng dụng và Worker v1.8.3 cùng cơ sở dữ liệu đã nâng cấp. Đảo migration 0041 sẽ xóa lịch sử thông báo và bản nháp. Không đảo migration trên dữ liệu thật nếu chưa có phương án bảo toàn dữ liệu.
