# Nghiệm thu giao diện Sổ dạy học

Ngày 01/01/2027 · Nhánh `feature/chatbot-ai` · Chỉ chạy cục bộ.

## Bổ sung v1.10.0

Xem [báo cáo sổ theo dõi và điểm cộng](../ACCEPTANCE-1.10.0-VI.md). Trong thư mục frontend, chạy riêng `node check-ui-sections.mjs notebook bank`. Hai nhóm này tạo lượt ôn và công bố bộ đề trên dữ liệu thử, nên cần chạy tách khỏi luồng học sinh chưa làm bài.

## Kết quả

Playwright trên Chrome kiểm tra các màn hình trong danh sách bên dưới, bao gồm các lần quay lại cùng màn hình. Mỗi lượt đo ở 320, 375, 768 và 1366 px. Không thấy tràn ngang toàn trang quá 1 px. Bảng dài vẫn có thể cuộn trong khung. Ở 320 px, kiểm tra lần lượt các nút thu gọn đang hiện trong vùng chính hoặc hộp thoại, trạng thái mở và chiều cao nội dung khi ẩn. Kiểm tra riêng thao tác chạm trên màn hình mô phỏng 375 và 768 px.

- Giáo viên có thể bấm vào cả hàng tiêu đề để thu gọn. Các mục mặc định mở, trừ nội dung tùy tình huống như xem lại bài chưa công bố đáp án. Biểu tượng luôn đi kèm tên. Số câu, sĩ số hoặc số lượt nộp nằm ngay trong tiêu đề khi có dữ liệu.
- Giữ thẻ tổng quan, điều hướng, thông báo lỗi, câu đang làm và nút chính dễ thấy. Các trang ngắn như đăng nhập và điều khoản không cần thêm thao tác mở mục.
- Khi thu gọn, biểu mẫu vẫn giữ dữ liệu trong trang. Cần lưu trước khi rời trang. Trên điện thoại, nút chat ở thanh đầu trang để tránh che nội dung.
- Khi đổi tên, lưu trữ hoặc khôi phục lớp, đã loại bỏ yêu cầu tải lại liên kết cũ và bản lưu vừa khôi phục. Kiểm tra lại không còn phản hồi lỗi ở các API năm học trong luồng mẫu.
- Kiểm tra riêng việc nhập hai câu hỏi, sắp xếp, chỉnh sửa, lưu và xóa ở 390 và 1440 px. Đã thử lưu, tải lại và nộp bài có câu tự luận. Kiểm tra điều hướng, lỗi mạng, trạng thái tải và quyền truy cập ở 390 và 1440 px.
- Đã kiểm tra bốn lần tải Word, TypeScript, quy tắc giao diện, bản dựng Vite và khoảng trắng trong Git. Django chạy 237 kiểm thử, 229 đạt và 8 bỏ qua trên môi trường kiểm thử cô lập.
- Đã cập nhật hướng dẫn trong ứng dụng, [bản tiếng Việt](../USER-GUIDE-VI.md), [bản tiếng Anh](../USER-GUIDE.md) và [PDF tiếng Việt](../USER-GUIDE-VI.pdf). PDF có 57 trang và 55 hình. Môi trường dự án thiếu gói Python Markdown nên đã dùng bộ chuyển đổi tạm cho các định dạng trong tài liệu và in bằng Chrome. Đã kiểm tra ảnh thu nhỏ các trang, số ảnh và giới hạn trang.

## Màu và kích thước

- [Vàng năng động](gold.png) là mặc định. Sáng, [Tối](dark.png) và Theo hệ thống được giữ nếu đã chọn. Hai lựa chọn Amber Hearth cũ chuyển sang Vàng năng động.
- Banner Trang chủ dùng nền vàng nhạt, chữ nâu đậm, nút Hỏi trợ lý màu chủ đạo và ba nút trắng. Kiểm tra cả hai mép thanh công cụ lịch tại 1024 và 1366 px.
- Nút chuyển trang, tab chọn khối, tab trong lớp, quản lý thi, chủ nhiệm và tab học sinh cao 44 px. Mỗi hàng chia đều các lựa chọn. Nút thường và nút biểu tượng cùng cỡ cao 40 px, cỡ nhỏ 32 px và cỡ lớn 44 px. Vùng bấm trên trang làm bài tối thiểu 44 px.
- Trên máy tính, nút ở đáy thanh bên chuyển giữa [mở rộng 240 px](sidebar-expanded.png) và [thu gọn 64 px](sidebar-collapsed.png). Nút vẫn ở đáy khi cuộn danh sách trên màn hình cao 320 px. Bộ chọn năm học nằm bên phải thanh đầu trang. Mỗi mục cao 44 px, cách nhau 4 px, biểu tượng 20 px. Công cụ 21st kiểm tra một ví dụ độc lập với cùng kích thước. Playwright đo trực tiếp trên ứng dụng. Kiểm tra màu bằng axe-core trên bảy màn hình mẫu với bốn lựa chọn giao diện.
- [Thanh chọn khối](grades.png) · [Trang học sinh](../user-guide/screenshots/student-categories.png)

## Báo cáo từng nhóm

| Trang và phạm vi đã thử | Minh họa |
| --- | --- |
| [Đề thi](01-de-thi.md) | [Xem ảnh](../user-guide/screenshots/43-exam-detail.png) |
| [Ôn tập](02-on-tap.md) | [Xem ảnh](../user-guide/screenshots/practice-detail.png) |
| [Lớp học](03-lop-hoc.md) | [Xem ảnh](../user-guide/screenshots/03-students.png) |
| [Trang chủ](04-trang-chu.md) | [Xem ảnh](../user-guide/screenshots/27-home.png) |
| [Kết quả](05-ket-qua.md) | [Xem ảnh](../user-guide/screenshots/30-results.png) |
| [Tiện ích](07-tien-ich.md) | [Xem ảnh](../user-guide/screenshots/39-utilities.png) |
| [Thư viện tài liệu](08-tai-lieu.md) | [Xem ảnh](../user-guide/screenshots/05-materials.png) |
| [Thời khóa biểu](09-thoi-khoa-bieu.md) | [Xem ảnh](../user-guide/screenshots/35-schedule.png) |
| [Xem trước báo giảng](10-xem-truoc.md) | [Xem ảnh](../user-guide/screenshots/06-weekly-preview.png) |
| [Xuất Word](11-xuat-word.md) | [Xem ảnh](../user-guide/screenshots/08-export.png) |
| [Thiết lập năm học và chọn công việc](12-thiet-lap.md) | [Xem ảnh](../user-guide/screenshots/year-edit.png) |
| [Chủ nhiệm](13-chu-nhiem.md) | [Xem ảnh](../user-guide/screenshots/17-attendance.png) |
| [Trợ lý](14-tro-ly.md) | [Xem ảnh](../user-guide/screenshots/quick-chat.png) |
| [Hướng dẫn sử dụng](15-huong-dan.md) | [Bài hướng dẫn](../USER-GUIDE-VI.md) |
| [Đăng nhập, đăng ký và các trang thông tin](16-tai-khoan.md) | [Xem ảnh](../user-guide/screenshots/01-login.png) |
| [Học sinh](17-hoc-sinh.md) | [Xem ảnh](../user-guide/screenshots/student-released.png) |

## Chạy lại

Cần các thư viện của dự án trong `.venv` và `frontend/node_modules`, cùng Chrome. Chạy trong thư mục frontend. Các lệnh tạo máy chủ thử nghiệm nội bộ, tài khoản và SQLite tạm. Không cần chạy dịch vụ phát triển. Không gửi tin nhắn hay dùng bộ nhớ tạm thật.

```sh
node check-ui-sections.mjs
UI_TOUCH_WIDTH=375 node check-ui-sections.mjs
UI_TOUCH_WIDTH=768 node check-ui-sections.mjs
node check-page-states.mjs
node check-word-export.mjs
```

Có thể chạy riêng từng nhóm bằng cách thêm tên sau `node check-ui-sections.mjs`. Các nhóm gồm `appearance grades exam practice classes sharing extras utils room help learn res archive account`. Chạy `learn res` cùng nhau để xem kết quả đã chấm. Đặt `account` cuối vì luồng này xóa phiên đăng nhập mẫu. Ảnh đầy đủ nằm trong `frontend/.calendar-review/audit` và được loại khỏi Git.

## Giới hạn

Dùng dữ liệu mẫu, Chrome và mô phỏng kích thước màn hình. Chưa kiểm tra Safari, Firefox, thiết bị thật, bàn phím ảo, lớp đông, mọi tổ hợp quyền, tệp nhập và tình huống mạng. Kiểm tra chia sẻ dùng bộ nhớ tạm và API chia sẻ giả lập, không gửi đến ứng dụng khác. Thu chi lớp mới có thông báo sắp ra mắt. Chưa triển khai production.
