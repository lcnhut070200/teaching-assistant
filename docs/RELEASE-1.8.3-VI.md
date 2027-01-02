# Kiểm thử cục bộ Lên Lớp v1.8.3

Ngày 02/01/2027. Nhánh `release/v1.8.3` trong worktree `.worktrees/v1.8.3`, tạo từ v1.8.2 tại `2f4e4a3`. Chưa phát hành, chưa tạo tài nguyên đám mây, chưa gửi email. Chức năng thông báo cho giáo viên nằm ngoài đợt này.

## Kết quả

| Hạng mục | Kiểm tra |
| --- | --- |
| Django và PostgreSQL | 302 ca đạt trong 303 ca. Một ca kiểm tra lịch thứ Sáu bị bỏ qua vì thiếu mẫu riêng tuần 15 khối 4. Ca tương ứng dùng mẫu thật tuần 14 đạt. Thử migration 0039 → 0040, không có migration mới. |
| Sao lưu | 12/12 kiểm thử vận hành đạt. Bao gồm khóa sai, tệp bị sửa, phân trang, dữ liệu tải thiếu, kiểm tra hai lần cho tệp nhiều phần, tham chiếu cũ bị thiếu, chặn xuất ra ngoài ở chế độ local và kiểm tra cấu hình giám sát. Các kết nối đám mây được mô phỏng. |
| Khôi phục | Dùng CLI tạo, giải mã và kiểm tra bản sao trên dữ liệu giả với schema 0040. Khôi phục lần nữa vào PostgreSQL riêng, đối chiếu mã có số 0 đầu, tên, giới tính, ngày sinh 29/02 và nội dung tệp theo khóa trong cơ sở dữ liệu. Các cụm thử đã dừng. |
| Báo giảng | 35 tuần × 5 khối, 35 bản mặc định và 35 bản dùng mẫu trường. Bộ 131 tài liệu gồm 8 PPCT, 92 Unit, 28 Review và Fun time, 3 Starter. Tệp Starter gốc khối 5 trùng Unit 1 được từ chối đúng. Dùng tệp thử thay thế và Phụ lục 2 của khối 4 theo [ghi chú học liệu](REVIEW-FUN-TIME-VI.md). |
| Playwright | Xuất mặc định, theo mẫu và có phụ lục. Tải lại sáu tệp ở các tuần 1, 4, 8, 9, 10, 14. ZIP hợp lệ và word/document.xml khớp từng byte với trước khi tối ưu. Bản tuần 14 có 51 bảng. |
| Giao diện | TypeScript, bản dựng ứng dụng và Storybook đạt. Chạy 80 story ở 375 và 1280 px, kiểm tra thêm biểu mẫu, màu sắc và khả năng truy cập ở 320–1280 px. Worker quản trị đạt 5/5 ca mô phỏng. |

## Hiệu năng xuất báo giảng

Trong một lần xuất, từng khối dùng lại kết quả đọc giáo án Word và chỉ mục PDF nếu nhiều tiết dùng chung tài liệu. PDF khối 4 vẫn dùng bộ tách riêng. Không lưu bộ nhớ đệm qua các lần xuất. Thử riêng hai tài liệu khác nội dung có cùng số Unit để kiểm tra cách ly.

| Tuần 14, xuất một tệp gộp 5 khối từ giáo án PDF | Trước | Sau |
| --- | ---: | ---: |
| Mặc định | 8,69 giây | 7,61 giây |
| Mẫu giáo viên | 8,41 giây | 7,60 giây |

Mỗi cột là một lượt trong bộ kiểm thử tại máy phát triển. Số liệu có thể dao động theo tải máy. Chưa đo thời gian trên Cloud Run. Sự kiện word_export ghi thời gian, số khối, phạm vi, kiểu mẫu và kết quả. Không đưa tên người dùng hoặc đường dẫn tài liệu vào sự kiện này.

## Kiểm tra bản in

Kiểm tra cấu trúc đảm bảo sau bảng lịch là tiêu đề khối nếu có bài, không dư đoạn ngắt trang. Bảng duyệt ở cuối tài liệu. Chưa xem được bản phân trang bằng Microsoft Word. Trình đọc DOCX của PyMuPDF tự dàn lại văn bản nên không dùng để kết luận về bản in.

Để đối chiếu trực quan, in **mẫu gốc của giáo viên** và bản xuất cùng tuần ra PDF bằng cùng phiên bản Word, phông chữ, khổ giấy và thiết lập máy in. Đặt hai PDF riêng trong samples/testing và chạy từ gốc worktree.

```sh
.venv/bin/python backend/check_word_print.py \
  samples/testing/mau-giao-vien.pdf samples/testing/bao-giang.pdf \
  samples/testing/doi-chieu-tuan-14
```

Mỗi ảnh PNG có mẫu bên trái, bản xuất bên phải. Cột trống thể hiện trang chỉ có ở một bản. Công cụ báo lỗi khi phần thân không có chữ hoặc nhãn “Duyệt của Tổ trưởng” không nằm duy nhất trên trang cuối. short_body đánh dấu phần thân dưới 12 từ để xem lại. PDF quét ảnh hoặc mẫu có nhãn khác cần kiểm tra thủ công. Đã thử bằng PDF giả gồm trang 2 chỉ có chân trang, chữ ký sai vị trí và số trang khác nhau. Khi nghiệm thu, xem từng cặp ảnh để kiểm tra ngắt trang sau lịch, viền bảng, dấu tiếng Việt, hàng bị cắt và khối chữ ký.

## Trước khi đưa lên môi trường thật

- Đã tách gói xem trước Storybook từ khoảng 1.136 kB xuống tối đa khoảng 325 kB. Còn cảnh báo TypeScript 7.0.2 về việc đọc thuộc tính cho Docs và Controls, vòng phụ thuộc Base UI và bốn phần tử giữ tiêu điểm của Select tại mỗi độ rộng 320 và 1280 px. Django W005 và W021 liên quan HSTS. Cần kiểm tra HTTPS các tên miền con trước khi mở rộng HSTS hoặc đăng ký preload.
- Làm theo [hướng dẫn vận hành](OPERATIONS-1.8.3-VI.md). Cấu hình mặc định tắt lịch và cảnh báo. Chưa dựng ảnh Docker, chưa xác minh Terraform với Google provider, chưa thử quyền thực tế, chỉ số giám sát, R2, Neon, Cloud Storage hoặc chuyển phát Gmail. Chưa xác nhận chi phí và thời gian khôi phục thực tế.
- Chạy CI trên commit cuối và [quy trình phát hành](RELEASE-CHECKS.md) sau khi được phép. Phát hành ứng dụng và kích hoạt giám sát là hai thao tác riêng.
