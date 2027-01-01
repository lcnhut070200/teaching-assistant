# Kiểm tra trước phát hành Lên Lớp v1.8.2

Ngày 02/01/2027. Phiên bản đề xuất. Đã kiểm tra tại máy phát triển, chưa công bố bản phát hành hoặc thay đổi production.

## Kết luận

Các luồng đã kiểm tra tại máy phát triển đều đạt. **Chưa nên công bố GitHub Release** đến khi xác minh bản đang chạy, CI trên đúng commit, sao lưu và cấu hình trang quản trị. Nếu thiếu `ADMIN_PROXY_SECRET`, ứng dụng Cloud Run mới sẽ dừng khi khởi động. Nếu Worker chưa sẵn sàng, quản trị viên có thể không đăng nhập được.

## Phạm vi kiểm tra

| Hạng mục | Kết quả tại máy phát triển |
| --- | --- |
| Django và PostgreSQL | Lượt đầy đủ có 295 ca đạt, 1 ca bỏ qua do thiếu mẫu riêng tuần 15 khối 4. Sau đó thêm ca thứ Sáu trên mẫu thật tuần 14 và chạy lại nhóm lịch, 2 đạt và 1 bỏ qua. Tổng cộng 296 ca khác nhau đạt. |
| Bản dựng từ tag | Dựng bản sao tạm từ tag local `v1.8.1` và các tệp thay đổi. Không kèm kho học liệu. 287/297 ca đạt, 10 ca đòi dữ liệu riêng hoặc bật đo hiệu năng được bỏ qua. Đã kiểm tra đủ ảnh trợ giúp. |
| Cơ sở dữ liệu | Đã thử 0039 → 0040 trên PostgreSQL tạm. Học sinh cũ giữ nguyên và có giá trị giới tính rỗng, ngày sinh NULL. Mã theo model cũ vẫn thêm được học sinh. Đã thử pg_dump và pg_restore vào hai DB tách biệt trước và sau chuyển đổi. Không thiếu migration. |
| Frontend | Kiểm tra UI, TypeScript, Vite và Storybook đều build được. Playwright kiểm tra 80 story, biểu mẫu, màu sắc và khả năng truy cập. |
| Trình duyệt | 11 kịch bản theo danh sách CI và 29 nhóm giao diện, gồm ca đặt số tiết về 0 chạy riêng. Kiểm tra làm bài bằng cảm ứng ở 375 và 768 px. Kiểm tra cả ba tab lớp ở 6 độ rộng từ 320 đến 1440 px. Kiểm tra trạng thái trang và điều hướng ở 390 và 1440 px. |
| Luồng có dữ liệu | Chrome và PostgreSQL tạm chạy đăng ký, năm học, lớp, nhập Excel, lưu trữ và khôi phục, tải tài liệu trước khi thiết lập, báo giảng nhiều khối, tải Word và ZIP, đánh dấu nộp và đổi tuần. |
| Trợ lý | Kiểm tra mở chat nhanh ở 390 và 1280 px, lịch sử, liên kết khi thiếu dữ liệu, xuất báo giảng, lịch sự kiện, thông báo lớp, so sánh bản xuất, phiếu ôn tập và 4 lựa chọn giao diện. Dùng dữ liệu thử cục bộ. |
| Quản trị | 5/5 kiểm thử Worker qua mô phỏng. Đã kiểm tra phiên giáo viên và quản trị độc lập, mã mời, kích hoạt, TOTP, đặt lại mật khẩu và giới hạn truy cập API. |
| Tài liệu | PDF hướng dẫn tiếng Việt 59 trang. Đã xem các trang liên quan và đối chiếu 7 trang chỉ có hình. Các đường dẫn ảnh trong hai bản Markdown đều có tệp. |

Các kịch bản được sửa để dùng tài khoản riêng sau khi đặt lại mật khẩu, chọn tuần 14 của bộ dữ liệu, theo đúng trạng thái thiết lập năm học, chờ trình duyệt chuyển tiêu điểm và kiểm tra cả tab thời khóa biểu. Không thay đổi cách chọn tuần của giáo viên.

## Báo giảng

- Đã đọc bộ 131 tệp và kiểm tra 35 tuần × 5 khối. Xuất 35 bản gộp mặc định và 35 bản theo mẫu trường, kiểm tra cấu trúc Word, viền bảng, chữ ký và trình tự 9 tiết Starter cùng 76 tiết Review, Fun time và hoạt động mở rộng.
- Đã dùng Playwright tải lại 7 tệp từ các tuần 1, 4, 8, 9, 10 và 14. Cả 7 tệp đều mở được, phần nội dung XML khớp với lần kiểm tra viền bảng trước. Bản tuần 14 có 51 bảng như mẫu trường. Hai tiết lớp 5C2 và 5C1 dùng Lesson 3 theo tiết 54 của PPCT, khác nội dung lặp lại trong mẫu.
- Kiểm tra hồi quy lịch 33 hàng xác nhận không có đoạn rỗng trước tiêu đề khối. Kiểm tra cấu trúc DOCX không xác nhận được cách Microsoft Word phân trang. Khi nghiệm thu bản in, mở Print Layout và xem trang sau lịch, các bảng nhiều trang và chữ ký cuối.
- Starter khối 5 trong bộ gốc trùng Unit 1. Hệ thống từ chối đúng tệp sai. Kiểm tra đủ năm khối dùng Starter thử cho khối 5 và dùng Phụ lục 2 khối 4 do PPCT chính trùng tiết 15. Giáo viên cần dùng tài liệu đúng khi nộp. Xem [phạm vi hỗ trợ và các điểm khác nhau trong học liệu](REVIEW-FUN-TIME-VI.md).
- Đo riêng xuất 5 khối tuần 14 với học liệu PDF trên máy phát triển. Mặc định 9,09 giây và theo mẫu 8,96 giây, đỉnh bộ nhớ tiến trình 187,5 MiB. Không dùng các số này làm cam kết hiệu năng trên Cloud Run.

## Cảnh báo và việc cần làm trước khi phát hành

1. Đối chiếu revision đang phục vụ với tag local `v1.8.1` tại `751003e`. Nhánh `feature/chatbot-ai` tại `e7b8c29` có lịch sử cũ và nhiều tệp chưa được theo dõi. Bản kiểm tra giữ nguyên 7 tệp mẫu danh sách lớp của tag và loại trạng thái đăng nhập, tài liệu thật, kết quả thử và bản sao lưu. Không dùng trực tiếp HEAD hoặc bản vá cũ. Dùng [worktree riêng cho bản phát hành](RELEASE-CHECKS.md).
2. Chạy [CI](../.github/workflows/checks.yml) trên commit cuối, gồm Docker Linux và `deploy/check-cloud-run`. Lần này chỉ chạy kiểm tra cấu hình production với giá trị giả. Chưa chạy Docker hoặc xác minh dịch vụ thật. Django cảnh báo W005 và W021 do HSTS hiện chỉ áp dụng cho host cụ thể, chưa bật preload. Giữ chính sách này đến khi kiểm tra HTTPS toàn bộ tên miền con.
3. Storybook cảnh báo TypeScript 7.0.2 thiếu API đọc kiểu props cho Controls và Docs, một số gói vượt 500 kB và có vòng phụ thuộc trong Base UI. Kiểm tra accessibility ghi nhận 4 phần tử giữ tiêu điểm của Base UI Select ở mỗi độ rộng 320 và 1280 px theo ngoại lệ có sẵn. Các cảnh báo vẫn còn.
4. Kiểm tra [bản sao lưu thực tế](BACKUP-RESTORE.md) của DB và kho tệp, quyền migration, bí mật chung trên Worker và Cloud Run, giới hạn đăng nhập, DNS và TLS cho `admin.lenlop.dpdns.org`. Thực hiện theo [trình tự chuyển tên miền quản trị](ADMIN-HOST-VI.md). [Workflow](../.github/workflows/release.yml) chỉ cập nhật Cloud Run và chạy migration. Worker phải triển khai riêng trong cùng đợt.
5. Xác minh đăng nhập lại sau đổi cookie, chuyển hướng /admin, phiên TOTP, liên kết riêng của học sinh và xuất Word với dữ liệu kiểm thử. Theo dõi lỗi đăng nhập, 5xx và tải tệp. Nếu phải quay lui, khôi phục đồng bộ Worker và revision Cloud Run cũ. Giữ hai cột mới để bảo toàn dữ liệu học sinh.
