# Nghiệm thu quản trị Lên Lớp · 01/01/2027

Dùng dữ liệu giả trong cơ sở dữ liệu tạm. Trình duyệt Chrome chạy qua Playwright trên máy cục bộ, chỉ kết nối với máy chủ thử nghiệm. Không gửi thông báo đến người dùng thật.

| Trang | Nội dung đã kiểm tra | Kết quả |
| --- | --- | --- |
| Đăng nhập | Giáo viên bị từ chối tại /admin. Quản trị viên thiết lập bằng QR hoặc khóa thủ công, tải lại, xác nhận TOTP, đăng nhập lại chỉ yêu cầu OTP. Quản trị cấp cao quét QR cho khóa cấp trước chưa từng xác nhận trên localhost. Sau khi xác nhận, không hiển thị lại khóa | Đạt |
| [Tổng quan](admin-1366.png) | Biểu đồ, thống kê và tiêu đề. Thu gọn nút giao diện để tách khỏi nút menu trên [điện thoại](admin-375.png) | Đạt |
| [Menu quản trị](admin-menu-375.png) | Từ v1.8.2, kiểm tra đường dẫn /admin chuyển đến host riêng và giáo viên vẫn đăng nhập được ở tab khác. Đổi tên trên điện thoại và đăng xuất qua menu. Kiểm tra cả hai vai trò bị từ chối tại API giáo viên | Đạt |
| [Cấp quyền](admin-promote.png) | Nhập tên người cấp thì báo sai và nút bị vô hiệu. Nhập đúng tài khoản nhận quyền thì nút hoạt động. Đóng hộp thoại sẽ xóa nội dung xác nhận trước khi thực hiện thao tác khác | Đạt |
| [Tài khoản](admin-profile-375.png) | Tìm kiếm, chi tiết, phân quyền nút xóa, lưu nhóm, cấp và sử dụng mã đặt lại | Đạt |
| [Mã mời](admin-codes-1366.png) | Kiểm tra căn hàng, bật và tắt [không giới hạn lượt](admin-unlimited.png), giữ giá trị khi đổi lại. Tạo mã, xem một lần, đăng ký hai người bằng cùng mã | Đạt |
| [Hộp thư](inbox-375.png) và Hỗ trợ | Giáo viên báo lỗi, quản trị trả lời, giáo viên đọc lại | Đạt |
| Thông báo quản trị | Đã hoãn. Kiểm tra không có nút gửi và API từ chối gửi hàng loạt | Đạt |
| Nhật ký | Hiển thị các thao tác, kiểm tra đóng mở mục | Đạt |

Chạy lại từ thư mục frontend bằng `node check-ui-sections.mjs parallelSessions activation admin security account`. Phần kiểm tra bố cục dùng độ rộng 320, 375, 768 và 1366 px. Tương tác chính chạy ở kích thước máy tính. Đã kiểm tra QR được vẽ trên trình duyệt và xác nhận mã TOTP tính từ khóa nhập tay. Chưa quét bằng điện thoại vật lý.

## Kiểm thử bổ sung

- PostgreSQL tạm chạy 261 ca, đạt 253, bỏ qua 8 ca cần học liệu riêng hoặc đo hiệu năng. Thử hai yêu cầu cạnh tranh lượt cuối, một thành công và một bị từ chối.
- SQLite tạm chạy 261 ca, đạt 252, bỏ qua thêm ca khóa dòng chỉ dành cho PostgreSQL.
- Kiểm thử API bao gồm quyền, CSRF, chặn dùng lại TOTP, hết phiên, giới hạn mã mời, đăng ký thất bại, xóa và bảo toàn tệp dùng chung, khóa, đăng xuất, đặt lại mật khẩu, lọc người nhận, quyền riêng tư của ghi chú và dữ liệu học sinh.
- Thử nâng cấp từ 0036 lên 0038 và phục hồi bản sao lưu thử nghiệm vào PostgreSQL riêng. Kiểm tra mã chưa dùng, mã đã dùng và mã đã mất tài khoản liên kết. Cả ba giữ hạn, trạng thái và giới hạn một lượt. Django không phát hiện thay đổi mô hình chưa có migration.
- TypeScript, kiểm tra thành phần UI, Vite, Playwright đăng nhập và kiểm tra khoảng trắng Git đều đạt. Hướng dẫn PDF có 57 trang, 55 hình, không phát hiện khối nội dung vượt trang.

## Giới hạn

Trang quản trị tải danh sách tài khoản và trao đổi trong một lần. Cần đo với quy mô lớn trước khi mở rộng. Xóa tệp dùng kho lưu trữ giả lập trong kiểm thử. Chưa kiểm tra kho đối tượng thật hoặc tài khoản quản trị production.
