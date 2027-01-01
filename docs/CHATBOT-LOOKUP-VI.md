# Tra cứu trong Trợ lý giáo viên

Có thể nhập câu hỏi trong chat nhanh hoặc trang Trợ lý. Các câu hỏi được xử lý theo mẫu tiếng Việt, có hoặc không dấu. Liên kết chi tiết mở tab mới để giữ hội thoại. Truy vấn không tự sửa hồ sơ, giao bài hoặc gửi thông báo.

| Muốn xem | Ví dụ | Trang đích |
|---|---|---|
| Lớp trong năm học | Tôi đang quản lý mấy lớp học? | Danh sách lớp và từng lớp, kể cả lớp chưa xếp tiết |
| Lớp chủ nhiệm | Tôi chủ nhiệm lớp nào? | Chủ nhiệm của lớp đã cấu hình |
| Sĩ số | Sĩ số lớp 4A | Danh sách lớp 4A |
| Học sinh | Tìm học sinh Nguyễn Minh Anh, Tìm học sinh HS01 | Dòng học sinh trong lớp tương ứng. Chọn **Xem cả lớp** để bỏ lọc |
| Lịch dạy | TKB hôm nay, Thời khóa biểu tuần này, Lịch sáng mai | Lịch tuần theo khối. Ngày hỏi được lọc trong chat |
| Đề thi | Đề thi đang mở lớp 4A, Đề thi nháp, Tìm đề thi “Giữa kỳ” | Từng đề và thư viện đề thi |
| Hoạt động ngoài PPCT | Khi nào lớp 4A tập kèn trống? | Thời khóa biểu của lớp theo ngày |
| Tiết trống | Chiều nay tôi có tiết trống không? | Lịch giáo viên, có tính hoạt động ngoài PPCT và ngày nghỉ chung đã xác nhận |
| Mốc thi | Lịch thi tuần này, Bài thi hôm nay | Lịch và nhắc việc hoặc từng đề mở hay đến hạn trong khoảng hỏi |
| Nộp bài | Ai chưa nộp bài lớp 4A? | Kết quả và từng bài liên quan |
| Báo giảng | Báo giảng tuần 8 khối 4 | Lịch tuần, hướng dẫn bổ sung tài liệu và tệp Word nếu đã xuất |

Mỗi câu trong bảng là một ví dụ riêng. Với tên có từ dễ nhầm với lệnh hoặc mã lớp, hãy đặt tên trong dấu ngoặc kép. Khi có nhiều kết quả trùng tên, xem mã và lớp trước khi mở.

## Phạm vi và giới hạn

- Dữ liệu lớp, học sinh đang hoạt động và đề đã giao thuộc năm học đang chọn của giáo viên đăng nhập. Đề nháp trong thư viện riêng được dùng chung giữa các năm theo thiết kế của hệ thống.
- Số học sinh được tính theo hồ sơ đang hoạt động trong từng lớp. Nếu lớp chưa nhập danh sách, kết quả chỉ tính những lớp có dữ liệu và báo lớp cần bổ sung.
- Mỗi lượt hiển thị tối đa 10 học sinh hoặc đề thi. Dùng thêm mã lớp, tên hoặc trạng thái để thu hẹp. Câu hỏi theo ngày dùng múi giờ Việt Nam và mốc tuần đã lưu.
- Khi chưa thiết lập năm học, sai mã lớp hoặc thiếu dữ liệu, mở trang được gợi ý để kiểm tra. Câu hỏi ngoài phạm vi có thể cần diễn đạt lại theo ví dụ.
- Lịch sử đã lưu là bản chụp câu trả lời. Hỏi lại để cập nhật khi dữ liệu thay đổi. Liên kết trong bản lưu cũ có thể chưa có.

## Kiểm tra nghiệm thu

Các ca trong backend/plans/test_chat_features.py dùng giáo viên, học sinh, đề thi, PDF và DOCX giả. Kiểm tra việc tách dữ liệu giữa hai tài khoản và hai năm học, hồ sơ ngừng hoạt động, tên trùng, đổi chủ đề, tuần đã chọn khác tuần hiện tại, hạn thi theo giờ Việt Nam, đường dẫn khi mở lại và dữ liệu thiếu. Kiểm tra thêm trên trình duyệt ở môi trường cá nhân trước khi phát hành.
