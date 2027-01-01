# Lớp học

Tìm và lọc lớp có tiêu đề riêng, nền trong suốt cả khi mở. Các thẻ thống kê dùng chung nền. Đã đổi qua bốn lựa chọn giao diện và đo chiều cao tab cùng nút điều hướng. Trong Học sinh, tên lớp và sĩ số nằm cạnh tiêu đề Danh sách học sinh. Bài tập tách Đề đã giao và Liên kết làm bài. Thời khóa biểu vẫn hiển thị số tiết, hoạt động và tiết nghỉ khi thu gọn.

Tiêu đề tab trình duyệt cập nhật theo tên lớp và mục đang xem. Đã mở lớp đang hoạt động, danh sách lưu trữ trống, ba tab quản lý lớp, mở rồi hủy hộp thoại thêm học sinh. Đã kiểm tra các mục bằng Playwright ở bốn độ rộng với một học sinh và hai đề. Đã thử lọc không có kết quả, tạo lớp 2B, đổi thành 2C, lưu trữ, xem chi tiết rồi khôi phục và kiểm tra lớp trống không có ô tìm học sinh. Đã loại bỏ yêu cầu tải lại liên kết lớp cũ và bản lưu sau khôi phục, vốn gây lỗi 400 và 404. Đã kiểm tra mã QR chung không chứa mã cá nhân, liên kết riêng đúng học sinh và nút chia sẻ ở hai độ rộng 375 và 1280 px.

Thanh công cụ lịch dùng chung ở Trang chủ, Lớp học và Tiện ích. Playwright đã đo ở 320, 375, 768, 1024 và 1366 px. Các nút cao 40 px và cùng hàng ở 1024 và 1366 px. Kiểm tra chuyển tuần rồi quay lại ở hai lịch xem, đổi tuần 14 sang 15 trong Lịch dạy tại Tiện ích. Lịch mặc định vẫn áp dụng cho các tuần chưa lưu.

Tiêu đề trang có tên lớp. Danh sách chỉ ghi sĩ số. Lưu trữ dùng màu cảnh báo và có xác nhận. [Chia sẻ lớp](class-share.png) mở ngay tại thẻ lớp. Đã kiểm tra [điện thoại](class-share-mobile.png), tìm học sinh, sao chép chung và riêng, tải mã QR chung và mở lại hộp thoại.
