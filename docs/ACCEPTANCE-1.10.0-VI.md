# Nghiệm thu nội bộ · Trả bài miệng, điểm cộng và môn dạy bổ sung

Nghiệm thu cục bộ ngày 02/01/2027 trên nhánh `release/v1.10.0` trong `.worktrees/v1.10.0`, tách từ v1.9.0 tại `8f6cc0b`. Chưa phát hành. Hạ tầng sao lưu và cảnh báo mới vẫn được hoãn.

## Luồng sử dụng

| Trang | Hành vi đã kiểm tra |
| --- | --- |
| Lớp học → Sổ theo dõi | Mở sổ của lớp bộ môn hoặc chủ nhiệm. Chọn ngày trong năm học hoặc mở đúng ngày từ tiết dạy. Lớp trống có nút quay lại nhập học sinh. |
| Điểm danh nhanh | Chọn có mặt, muộn, vắng, có phép hoặc xóa trạng thái. Đánh dấu có mặt hàng loạt chỉ áp dụng cho các em chưa ghi. Lưu vào cùng bảng điểm danh với Chủ nhiệm, giữ ghi chú riêng. |
| Trả bài miệng | Gọi ngẫu nhiên hoặc theo tên. Loại các em vắng và có phép. Mỗi em một lượt trong vòng, mở vòng tiếp theo khi đã hết lượt. Tải lại vẫn giữ lượt chưa kết thúc. |
| Trình chiếu tên | Hiện tên, lớp và vòng gọi trên toàn màn hình. Mở chế độ này trước khi chia sẻ. Dừng chia sẻ trước khi thoát hay tải lại trang để tránh chiếu sổ riêng. |
| Lịch sử | Chọn Thuộc bài, Chưa thuộc, Vắng hoặc Bỏ qua. Hai kết quả đầu cho phép điểm từ 0 đến 10, tối đa một chữ số thập phân. Ghi chú tối đa 250 ký tự. Chặn ghi đè khi một thiết bị khác vừa sửa. |
| Sổ theo dõi cả năm | Tìm tên, mã, lọc chưa trả bài hoặc chưa thuộc ở lần gần nhất. Mở từng em để xem lịch sử, điểm cộng theo bài và lượt thi gần nhất. Tệp Excel của toàn lớp có năm trang tính, trong đó điểm danh chỉ lấy ngày đã chọn. |
| Ôn tập | Bật thưởng khi giao đề hoặc trong chi tiết đề. Tắt thưởng sẽ loại đề khỏi tổng. Bật lại tính cả các lượt đã nộp. Đóng đề vẫn giữ điểm. Thống kê có bốn nhóm lọc kèm số lượng, màn hình hẹp hiển thị từng học sinh. Xuất Excel luôn gồm cả lớp. |
| Trang học sinh | Liên kết riêng hiển thị phần thưởng của em sau khi nộp bài. Liên kết chung không có điểm cá nhân. Học sinh không xem được nhận xét trong sổ. |
| Đề thi và Ôn tập | Tìm theo năm học nguồn, lớp, tên đề và nội dung trong Ngân hàng câu hỏi. Câu trùng chỉ hiện một lần và tìm được theo từng lớp nguồn. Sao chép câu đã công bố hoặc đóng. Ôn tập loại câu tự luận. |

## Cách tính thưởng

Mặc định mỗi bộ đề tắt thưởng. Với đề đã bật, tính theo tỉ lệ điểm đạt được trên tổng điểm trước khi làm tròn. Lấy lượt nộp tốt nhất của từng em trong từng bộ đề. Với thang mặc định, dưới 5 được 0, từ 5 đến dưới 8 được 1, từ 8 được 2 trên thang 10. Dãy điểm 4 → 6 → 7,9 → 8 → 10 → 2 cho tổng thưởng lần lượt 0 → 1 → 1 → 2 → 2 → 2. Gửi lại cùng mã lượt làm bài không tạo lượt mới.

Điểm thưởng được tính lại từ kết quả đã lưu. Không có giao dịch cộng lặp, không thay đổi điểm thi. Bài ôn có thể hiển thị đáp án và cho làm lại nên phần thưởng dùng để khuyến khích luyện tập. Điểm trả bài tùy chọn cũng được ghi riêng.

## Thang điểm theo bài

- Mỗi lớp nhận bản riêng. Mẫu gắn với tài khoản giáo viên và dùng được qua nhiều năm học. Xóa mẫu không đổi bài đã giao. Mốc 0 chỉ thưởng sau khi nộp. Kiểm tra ngưỡng 6,67 với kết quả 2/3 trước khi làm tròn.
- Kiểm tra giao từ Kho đề, công bố nhiều lớp, thang sai thứ tự, quyền giáo viên khác, lượt tốt nhất, tổng điểm thập phân, hai bản Excel và liên kết riêng. Với lượt nộp mới làm đổi danh sách, hệ thống yêu cầu xác nhận lại. Chặn lưu đè khi thang điểm đã đổi trên thiết bị khác.
- Playwright Chrome trên 320, 375, 768, 1366 px. Thử lưu mẫu, chọn lại và xóa, hủy và xác nhận thay đổi từ +2 thành +1,25. Đối chiếu trang thống kê, trang học sinh và thiết lập thưởng +0,5 khi nộp. Nhóm kiểm thử Django Ôn tập và Sổ theo dõi đạt 27/27.

## Kiểm tra trước phát hành

- Django với học liệu nội bộ và PostgreSQL tạm đạt 340/341. Ca thứ sáu của mẫu tuần 15 khối 4 thiếu tệp. Đo riêng năm khối cho tuần 14, xuất gộp mặc định mất 7,58 giây và theo mẫu mất 7,83 giây trên máy thử.
- Bản sao mã hóa gồm 54 bảng và 17 tệp đã được kiểm tra khôi phục. Nâng thử cơ sở dữ liệu cô lập từ 0041 lên 0045 và đối chiếu số dòng trong từng bảng ứng dụng.

## Nghiệm thu

- Django với PostgreSQL tạm và học liệu trong dự án chạy 321 ca. Đạt 320, bỏ qua một ca kiểm tra ô thứ sáu trong mẫu Word tuần 15 khối 4 vì thiếu tệp. Đã chạy kiểm tra học liệu năm khối, 35 tuần và đo thời gian xuất Word. Sau cập nhật tìm câu trùng theo nhiều lớp, nhóm sổ theo dõi, trợ giúp, ôn tập và nháp đạt 30/30.
- Playwright trên Chrome chạy các nhóm `notebook bank classes practice help` và `learn exam` trên cơ sở dữ liệu thử. Kiểm tra các chiều rộng 320, 375, 768, 1366 px, thao tác chạm khi làm bài ở 375 và 768 px, bốn tab lớp ở sáu kích thước từ 320 đến 1440 px. Kiểm tra trình chiếu toàn màn hình, gọi và tải lại, sửa sai, tải Excel, điều hướng từ tiết học và trợ giúp. Sau hai lần nộp 10 rồi 0, học sinh và giáo viên đều thấy +2.
- Kiểm tra TypeScript, quy tắc UI, bản dựng Vite và migration thành công. Nâng cơ sở dữ liệu thử từ 0041 lên 0042 với bộ đề có sẵn. Kiểm tra ứng dụng cũ vẫn có thể tạo bộ đề trên schema mới với thưởng mặc định tắt.
- [Hướng dẫn trong bản in](USER-GUIDE-VI.pdf), [tiếng Việt](USER-GUIDE-VI.md), [tiếng Anh](USER-GUIDE.md) và trợ giúp theo trang đã được cập nhật. Ảnh minh họa dùng dữ liệu giả.

## Giới hạn và bước tiếp theo

- Các vòng gọi và điểm danh tách theo lớp và ngày. Hai tiết cùng lớp trong một ngày dùng chung các vòng gọi. Kết quả Vắng trong phần trả bài loại em khỏi các vòng còn lại của ngày đó. Điểm danh chính thức cần cập nhật riêng. Công cụ cũ trong Chủ nhiệm chỉ gọi tạm.
- Sổ dành cho giáo viên theo dõi. Chưa có hệ số hoặc quy đổi sang điểm chính thức.
- Trước khi phát hành, sao lưu, chạy CI trên commit được duyệt và áp dụng migration 0042 đến 0045. Không chạy mã cũ chỉ hỗ trợ một bài trên dữ liệu có nhiều bài cùng tuần và khối. Đảo migration sẽ mất lượt trả bài và cài đặt thưởng. Chưa thử trên production.

## Môn dạy bổ sung

- Đối chiếu 17 tuần, 5 khối, 85 giáo án Thư viện. Thử xuất 34 báo giảng chỉ dạy Thư viện và 34 báo giảng ghép với Tiếng Anh cho 7 lớp bằng cả hai mẫu. Đã mở lại DOCX và kiểm tra bảng lịch, tên bài, số bản giáo án và vùng ký cuối tệp. Chưa xác nhận phân trang bằng Microsoft Word.
- Playwright trên Chrome kiểm tra nhập hai tệp, xem bài, xếp lịch ở 320, 375, 768 và 1366 px. Kiểm tra trùng lịch, dạy bù, tải Word gộp và ZIP hai khối, từ thời khóa biểu về đúng lớp trong môn bổ sung. Tài liệu mẫu cá nhân nằm ngoài Git.
- PostgreSQL chạy 333 ca với kiểm tra hiệu năng 5 khối, 332 đạt và 1 bỏ qua. Thiếu mẫu tuần 15 khối 4 để chạy ca còn lại. Các ca mới kiểm tra cô lập giáo viên, lịch sau lưu trữ lớp, ngày nghỉ, lịch lặp, báo giảng đã lưu và thay giáo án.
- Nội dung phát hành bằng tiếng Anh tại [Release notes](RELEASE-1.10.0.md). Đảo migration 0043 làm mất môn bổ sung, nội dung bài và lịch của môn.


### Nhập tài liệu theo khối và thứ tự bài

- Nâng dữ liệu thử từ 0043 lên 0044. Cả 85 bài cũ nhận thứ tự 1. Giữ lịch của hai lớp và kiểm tra đổi tiết, dạy bù, xuất gộp. Nếu đã có nhiều bài cùng tuần cho một khối, cần phục hồi bản sao trước nâng cấp để quay về ràng buộc duy nhất cũ.
- Thử PPCT trước, giáo án trước, PPCT chung với giáo án riêng, giáo án chung với PPCT riêng, nhiều tệp và hai bài cùng tuần, thứ tự đảo ngược, cột tự chọn và gán một bài. Chặn dữ liệu trùng, thiếu khối, thay tài liệu chưa xác nhận và cập nhật từ phiên cũ. Giữ khóa bài và lịch cũ. Chạy lại 15 ca môn bổ sung và trợ giúp sau chỉnh sửa cuối, đạt 15/15.
- Ngưỡng mỗi tệp khớp với PPCT chính. Thử DOCX đúng 25 MB và vượt 1 byte cho cả PPCT và giáo án bằng API. Thử trên Chrome với tệp đúng ngưỡng, tệp vượt ngưỡng và tổng vượt 30 MB. Giới hạn mỗi lượt 10 tệp, tối đa 1 PPCT. Có thể chia thành nhiều lần lưu. Giữ kiểm tra an toàn đối với XML, tệp sau giải nén và macro.
- Playwright kiểm tra ở 320, 375, 768 và 1366 px. Không tràn ngang khi tải lên, xem trước, xếp lịch và gán một bài. Thử thay riêng bài 2 sau khi xếp lịch, kiểm tra tuần thực dạy và cảnh báo lớp thiếu giáo án. Kiểm tra lại 85 bài thật ở chế độ xem trước trên máy chủ demo. Không lưu dữ liệu cá nhân vào bản demo.
- Cập nhật trợ giúp, hướng dẫn tiếng Việt và tiếng Anh, ảnh minh họa dữ liệu giả cùng PDF 61 trang. Kiểm tra trang 19, 58 ảnh và không có trang trắng.

### Rà soát thao tác và cảnh báo môn dạy bổ sung

| Tình huống | Kết quả kiểm tra |
| --- | --- |
| Giáo viên đã xếp 34 tiết cho hai lớp, trong đó lớp 1B có 17 tiết khác ngày dự kiến | Hiện tổng toàn môn và lịch đã lưu theo lớp. Hiển thị ngày thực tế, ngày dự kiến và hướng dẫn giữ nguyên hoặc Chỉnh lịch. Chỉ hiện nút bỏ lịch khi chỉnh sửa. |
| Xếp mới, xếp bù, đổi một hoặc nhiều tuần | Gợi ý giờ trống trên các tuần đã chọn. Xếp tiết còn thiếu giữ nguyên lịch cũ. Đổi giờ nhiều tuần giữ tuần dạy bù. Nếu hai bài dạy chung một tuần, hướng dẫn sửa từng bài. Thử hủy, xác nhận và tải lại. |
| Trùng môn chính, hoạt động, môn bổ sung, ngày nghỉ riêng | Khóa nút lưu, nêu ngày và lý do, gợi ý giờ khả dụng khi có. Máy chủ kiểm tra lại khi lưu. Lịch lệch ngày dự kiến của PPCT vẫn cho lưu. |
| PPCT thiếu khối, cột trùng, số cột và tuần ngoài phạm vi, tệp hỏng, quá dung lượng, môn trùng tên | Có hướng dẫn sửa. Khi trùng tên có thể chuyển sang cập nhật môn đã có và giữ các tệp đang chọn để phân tích lại. |
| Thiếu một loại tài liệu, ghi đè, xóa môn | Nêu khối và tuần thiếu. Chỉ xếp bài đủ tài liệu. Thử cả hủy và xác nhận. Môn có lịch cần bỏ lịch trước. |
| Chưa có lớp, chưa cấu hình năm học, danh sách môn trống, dữ liệu đã thay đổi | Giả lập phản hồi API trong Playwright, kiểm tra thông báo và thao tác tải lại. Máy chủ kiểm tra phiên bản khi cập nhật. |

- Playwright trên Chrome ở 320, 375, 768, 1366 px với dữ liệu giả. Không tràn ngang. Axe không báo vi phạm ở sáu trạng thái đã quét gồm lịch đã lưu, chỉnh lịch, ngày nghỉ, tải tệp ban đầu, tùy chỉnh cột và môn trùng tên. Đây là kiểm tra tự động trên Chrome, chưa kiểm tra Safari và thiết bị thật.
- PostgreSQL chạy 336 ca, 335 đạt và một ca bỏ qua vì thiếu mẫu Word tuần 15 khối 4. Chạy lại 30 ca môn bổ sung, thời khóa biểu và trợ giúp đạt 30/30. Kiểm tra TypeScript, Vite, Ruff và quy tắc UI đạt. Chạy thêm `node frontend/check-supplement-schedule.mjs` để kiểm tra ngày, gợi ý giờ trống, ngày nghỉ và trùng lịch.
- Kiểm tra lại bản xem thử trên cổng 5190 bằng thao tác chỉ đọc dữ liệu môn học. Hướng dẫn trong ứng dụng, hai bản Markdown, ảnh minh họa và trang 19 của PDF đã cập nhật. Chưa triển khai production.
