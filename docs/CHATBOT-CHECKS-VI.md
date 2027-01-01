# Kiểm thử Trợ lý giáo viên

Chạy từ thư mục gốc trên môi trường phát triển. Bộ Chrome tạo cơ sở dữ liệu PostgreSQL riêng qua socket /tmp cổng 5432, dùng thư mục tệp tạm và xóa dữ liệu thử sau khi kết thúc. Cần quyền tạo cơ sở dữ liệu, Chrome, Node, unzip và tài liệu mẫu trong data/hoclieu và samples. Không dùng tài khoản giáo viên thật.

```sh
BENCHMARK_GRADES=5 .venv/bin/python backend/manage.py test plans
.venv/bin/python backend/check_chat.py
npm run build --prefix frontend
```

## Cách hỏi báo giảng

Trợ lý nhận diện các mẫu câu tiếng Việt có dấu và không dấu. Trên cả chat nhanh và trang Trợ lý, thử lần lượt các câu sau.

| Câu hỏi | Kết quả mong đợi |
|---|---|
| “báo cáo bài giảng” khi đang ở tuần 8 | Mở công cụ báo giảng tuần 8 ngay trong chat. |
| “Làm giúp tôi báo cáo giảng dạy tuần 8 khối 4” | Chọn tuần 8 và khối 4. |
| “Còn tuần 9 thì sao?” ngay sau câu trên | Giữ khối 4, chuyển báo giảng sang tuần 9. |
| “Lịch tuần 9” | Chuyển sang xem lịch. |
| “Báo cáo kết quả lớp 4A” | Tra cứu kết quả hoặc hướng dẫn bổ sung dữ liệu lớp. |
| “Cho tôi báo cáo tuần 8” | Hỏi lại để phân biệt lịch, báo giảng và kết quả. |

Câu hỏi tiếp nối chỉ dùng thông tin từ câu trả lời báo giảng ngay trước đó. Thao tác lưu tài liệu hoặc xuất Word vẫn cần người dùng xác nhận.

## Dữ liệu thiếu và cách xử lý

| Tình huống | Kết quả cần kiểm tra |
|---|---|
| Chưa có năm học, lớp, ngày bắt đầu hoặc mã lớp sai | Mở thiết lập năm học. Không trả dữ liệu của lớp khác khi mã không hợp lệ. |
| Chưa xếp tiết | Mở thời khóa biểu. |
| Lịch đã lưu lệch ngày, tuần hoặc nghỉ toàn bộ | Mở đúng tuần, kiểm tra tiết và ngày nghỉ. |
| Chưa có danh sách học sinh | Mở trang quản lý đúng lớp. |
| Chưa giao bài | Mở đề thi với lớp đã chọn. |
| Thiếu PPCT, giáo án, mẫu Word | Mở đúng khối và loại tài liệu hoặc bổ sung trong hội thoại báo giảng. |
| Không đủ hai bản Word để so sánh | Mở lịch sử xuất đúng tuần. |

## Phạm vi tự động

- Django kiểm tra lịch tương đối, ngày cụ thể, thứ trong tuần, giờ Việt Nam, lịch từng khối, quyền sở hữu, lớp không hợp lệ, trạng thái nộp, sự kiện, tệp lỗi, tìm kiếm và ôn tập. Bài đo hiệu năng tạo Word cho năm khối với hai mẫu.
- Chrome kiểm tra 10 tình huống điều hướng ở mỗi giao diện, chat nhanh ở 390 và 1280 px, đóng và mở lại, chuyển hội thoại, tải và xác nhận tài liệu, xuất Word, tạo lịch thi, thông báo lớp, ZIP hai khối, đánh dấu nộp và hoàn tác, so sánh bản xuất và tải phiếu ôn tập.
- Mỗi câu hỏi dùng dữ liệu tại thời điểm hỏi. Sau khi sửa trên trang chi tiết, hỏi lại để lấy kết quả mới. Bộ kiểm thử dùng các câu tiếng Việt đại diện và không bao phủ mọi cách diễn đạt.
