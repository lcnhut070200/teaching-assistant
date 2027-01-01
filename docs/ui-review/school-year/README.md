# Nghiệm thu quản lý năm học

Kiểm tra ngày 01/01/2027 trên máy phát triển bằng Chrome và Playwright với giáo viên, lớp và tài liệu thử nghiệm. Cơ sở dữ liệu kiểm thử độc lập với dữ liệu thật.

## Điều hướng Năm học

Sau khi chuyển Năm học vào menu chính, đã chạy lại hai nhóm Playwright years và sidebar cùng luồng đăng ký trên máy tính. Bộ chọn phía trên chỉ còn các năm và nút thêm nhanh. Đã kiểm tra nhãn khi thu gọn menu, trạng thái đang chọn của cả hai tab, mở từ menu điện thoại và hai lựa chọn khi chuyển tab với lịch chưa lưu. Các kết quả toàn ứng dụng bên dưới thuộc lượt kiểm tra trước thay đổi điều hướng.

## Các luồng đã kiểm tra

| Trang | Thao tác và kết quả | Ảnh |
| --- | --- | --- |
| Thanh điều hướng | Danh sách dùng chung cho Trang chủ và Lớp học. Năm gợi ý chưa lưu không được thêm vĩnh viễn. Kiểm tra ở chiều rộng 320, 375, 768, 1024 và 1366 px. | [Bộ chọn năm](year-dropdown-320.png) |
| Thêm năm học | Nhập 2035 ngoài danh sách gợi ý. Chặn năm trùng, năm có chữ, 1999 và 2101. | [Điện thoại](year-create-375.png) |
| Thiết lập năm học | Lưu trước khi tạo lớp. Khai giảng và ngày học đầu tiên chỉnh riêng. Kiểm tra 35 tuần, bỏ qua hai tuần nghỉ Tết, dời tuần 24 sang 10/03/2036 và tải lại trang. | [Máy tính](school-year-1366.png) · [Điện thoại](school-year-375.png) |
| Quản lý năm học | Lưu trữ, xác nhận, khôi phục, chọn lại đúng năm và tạo lớp. Năm lưu trữ được ẩn khỏi bộ chọn. | [Điện thoại](year-list-375.png) |
| Trang chủ và lớp học | Kiểm tra tiến độ thiết lập, soạn đề độc lập, tạo lớp 4A và 3B, lọc, hủy tạo lớp, sửa và khôi phục lớp. Đã sửa lỗi thông báo kiểm tra tên lớp làm lệch nút Hủy trên điện thoại. | [Trang chủ](../../user-guide/screenshots/31-welcome.png) · [Lớp học](../../user-guide/screenshots/33-class.png) |

Luồng đăng ký tới quản lý lớp và đổi năm đã qua 13 điểm kiểm tra axe ở mỗi chiều rộng 375, 768 và 1180 px. Đây là mô phỏng trình duyệt, chưa kiểm tra trên thiết bị vật lý.

## Đối chiếu lịch

- Với tuần 1 bắt đầu 07/09/2026 và nghỉ từ 01/02 đến 14/02/2027, tuần 22 bắt đầu 15/02/2027. Ngày nghỉ lẻ 16/02 chỉ đánh dấu tiết thứ Ba. Đã đối chiếu TKB, tuần gợi ý, Trợ lý, nhắc việc, PPCT tiết 43 và dữ liệu đầu vào xuất Word.
- Đã kiểm tra ngày sai, tuần trùng, thiếu chỗ cho 35 tuần, báo giảng đã lưu, khôi phục lịch mặc định, phân quyền giữa giáo viên và yêu cầu lưu từ phiên có lịch cũ.
- Đã xuất thử bốn tệp Word qua trình duyệt, gồm hai lần xuất mặc định, mẫu tải lên và bản có phụ lục hoạt động.

## Kiểm thử kỹ thuật

| Bộ kiểm thử | Kết quả |
| --- | --- |
| Django với PostgreSQL | 246 đạt, 8 bỏ qua, 0 lỗi |
| Django với SQLite | 245 đạt, 9 bỏ qua, 0 lỗi |
| Kiểm tra migration của plans | Không thiếu migration |
| Playwright check-ui-sections.mjs | Đạt cả 21 nhóm, gồm giáo viên, học sinh, quản trị và tài khoản |
| TypeScript, quy chuẩn UI, build Vite | Đạt |
| [Hướng dẫn tiếng Việt](../../USER-GUIDE-VI.pdf) | 57 trang, 55 ảnh, 49 liên kết. Không thấy khối văn bản vượt biên trang. |

Các ca bỏ qua cần học liệu riêng hoặc chạy đo hiệu năng. SQLite bỏ qua thêm ca kiểm tra khóa dòng của PostgreSQL. Chưa chạy check-workflow.mjs với học liệu thật.

## Lưu ý trước khi phát hành

Áp dụng migration 0038_school_calendar sau 0037_administration. Lịch cũ giữ cách tính hiện có cho tới khi giáo viên cập nhật. Báo giảng đã lưu giữ ngày và tiết nghỉ riêng. Khi muốn cập nhật, kiểm tra từng tuần trước khi chọn **Khôi phục lịch mặc định**. Các mốc trước 18/01 và 31/05 là gợi ý. Lưu trữ năm học không tự đóng các liên kết công khai của học sinh.

Xem [hướng dẫn thiết lập năm học](../../USER-GUIDE-VI.md#2-thiết-lập-năm-học).
