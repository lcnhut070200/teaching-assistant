# Quản trị Lên Lớp

## Đăng nhập

- Từ v1.8.2, mở [trang quản trị](https://admin.lenlop.dpdns.org/). Đường dẫn cũ `/admin` chuyển tiếp tới địa chỉ mới sau khi triển khai. Tên đăng nhập, mật khẩu và ứng dụng xác thực vẫn giữ nguyên.
- Khi chạy `./dev`, mở [trang quản trị local](http://admin.localhost:5188/).
- Có thể đánh dấu trang Tài khoản, Mã mời, Hỗ trợ và Nhật ký để mở lại trực tiếp. Sau khi đăng nhập và xác thực, hệ thống mở đúng trang đã chọn.

## Khởi tạo

Trang quản trị dùng chung cơ sở dữ liệu với ứng dụng. Chỉ chạy các lệnh sau trong môi trường đã xác nhận đúng cơ sở dữ liệu và có quyền quản trị. Không ghi khóa vào log, kho mã hoặc tin nhắn nhóm.

1. Sao lưu trước khi chuyển phiên bản. Tạm ngừng đăng ký trong lúc chạy migration 0037 và thay toàn bộ phiên bản ứng dụng cũ. Migration giữ mã cũ ở mức một lượt, giữ hạn, trạng thái và thông tin chấp thuận đã có. Nếu cần quay về trước 0037, dùng bản sao lưu đã kiểm tra. Không chạy song song bản cũ với mã nhiều lượt.
2. Tạo tài khoản quản trị riêng bằng lệnh tương tác. Nhấn Enter ở ô tên đăng nhập để dùng `admin` hoặc nhập tên khác. Nếu `admin` đã tồn tại, hãy chọn tên khác. Không dùng tài khoản giáo viên đầu tiên để tự động phân quyền.

```sh
.venv/bin/python backend/manage.py migrate
.venv/bin/python backend/manage.py createsuperuser
```

3. Đăng nhập tại trang quản trị. Nếu đang dùng phiên cũ chưa có khóa, hãy đăng xuất rồi đăng nhập lại. Mở Google Authenticator trên điện thoại, nhấn **+ → Quét mã QR**. Mã QR được tạo ngay trên trình duyệt và có hiệu lực trong 10 phút kể từ lúc đăng nhập.
4. Nếu dùng cùng một điện thoại, chọn **Không quét được mã QR?** rồi nhập khóa vào ứng dụng xác thực theo thời gian. Dùng TOTP SHA-1, 6 chữ số, chu kỳ 30 giây. Không chia sẻ hoặc chụp lại QR, khóa hay mã xác thực.
5. Nhập mã 6 số rồi chọn **Bật xác thực hai bước**. Khóa chỉ có hiệu lực sau khi xác nhận thành công. Nếu hết hạn hoặc nhập sai 5 lần khi thiết lập, đăng xuất, đăng nhập lại và quét QR mới.
6. Các lần sau chỉ cần nhập mã hiện thời sau khi đăng nhập. Phiên quản trị kéo dài 30 phút. Một mã chỉ dùng một lần. Nếu đăng nhập lại ngay, chờ ứng dụng đổi mã. Sau 5 lần sai khi đã bật xác thực, chờ 5 phút. Đăng xuất khi hoàn tất.

### Kích hoạt lần đầu trên production

Mở tệp kích hoạt riêng trong cửa sổ riêng tư. Kiểm tra tên miền, tự đặt mật khẩu cho `admin`, sau đó quét QR và xác nhận như trên. Liên kết chỉ dùng một lần trong 24 giờ. Xóa tệp sau khi dùng. Nếu đã đặt mật khẩu nhưng chưa quét QR, đăng nhập lại ở trang quản trị.

Giáo viên có thể tự đặt lại bằng ứng dụng đã liên kết. Khi dùng mã dự phòng do quản trị viên cấp thành công, liên kết thiết bị cũ bị gỡ.

### Nếu chỉ thấy ô nhập mã

Trên localhost ở chế độ phát triển, nếu đã cấp khóa bằng lệnh nhưng chưa từng xác thực thành công, chọn **Đăng nhập lại để quét QR** rồi đăng nhập lại. QR dùng khóa hiện có. Với tài khoản đã từng xác thực hoặc đã cấp khóa thủ công trên production, nhập mã từ ứng dụng đã liên kết. Không cấp lại khóa chỉ để hiển thị QR.

### Khi mất thiết bị

Sau khi kiểm tra danh tính, người vận hành có thể cấp lại khóa bằng `operator_key` với đúng tên tài khoản. Thao tác này vô hiệu hóa khóa cũ và quyền quản trị của phiên trước. Lệnh chỉ dùng để khôi phục hoặc cấp khóa thủ công. Giữ khóa bí mật Django ổn định và riêng tư.

## Tài khoản quản trị

Từ v1.8.2, dùng hai tab trong cùng trình duyệt để mở trang giáo viên và trang quản trị. Hai phiên đăng nhập độc lập. Chỉ dùng tài khoản quản trị ở trang quản trị. Phiên quản trị hết hạn sau 30 phút.

Chọn biểu tượng tài khoản ở góc trên bên phải để xem vai trò, mở **Thiết lập tài khoản** hoặc **Đăng xuất**. Sau khi xác thực hai bước, có thể đổi tên hiển thị. Tên đăng nhập và quyền được giữ nguyên.

## Phân quyền

| Chức năng | Giáo viên | Quản trị viên | Quản trị cấp cao |
| --- | --- | --- | --- |
| Mở hộp thư cá nhân của giáo viên | Có | Không | Không |
| Gửi và thu hồi thông báo | Không | Không | Có |
| Trả lời yêu cầu hỗ trợ | Không | Có | Có |
| Xem số liệu, danh sách tài khoản và nhật ký | Không | Có | Có |
| Cấp mã mời, phân nhóm, ghi chú và hỗ trợ | Không | Có | Có |
| Khóa, mở khóa và buộc giáo viên đăng xuất | Không | Có | Có |
| Cấp mã đặt lại mật khẩu giáo viên, xóa giáo viên | Không | Không | Có |
| Cấp và thu hồi vai trò quản trị viên | Không | Không | Có |

Khi chọn **Cấp quyền quản trị**, nhập đúng tên đăng nhập của tài khoản nhận quyền. Ví dụ, để cấp quyền cho `demo`, nhập `demo`. Sau khi xác nhận, tài khoản này chỉ sử dụng trang quản trị. Dữ liệu lớp được giữ lại. Nếu giáo viên cần tiếp tục dạy học, hãy sử dụng một tài khoản riêng cho việc quản trị.

Không thể tự hạ quyền, xóa quản trị cấp cao hay cấp vai trò quản trị qua mã mời. Muốn thu hồi quyền của quản trị viên, chọn **Thu hồi quyền quản trị**. Thao tác này kết thúc phiên đăng nhập và xóa khóa TOTP của người đó. Khi được cấp quyền trở lại, người dùng đăng nhập tại trang quản trị để quét QR mới. Trang quản trị không hiển thị mật khẩu, danh sách từng học sinh, đề bài hay học liệu.

## Mã mời

Để tạo nhanh, mở **Mã mời** rồi chọn **Tạo mã**. Bạn có thể để trống cả bốn ô sau.

| Trường | Ví dụ | Cách dùng |
| --- | --- | --- |
| Tên mã | Giáo viên khối 4 | Nhận biết mã trong danh sách quản trị. |
| Đợt mời | Học kỳ I 2027 | Phân biệt các lần mời. Đợt mời không quyết định ngày hết hạn. |
| Nhóm trường | Tiểu học An Bình | Giáo viên đăng ký bằng mã này sẽ vào nhóm để dễ tìm kiếm. Tên nhóm dùng chung cho nhiều tài khoản. Tên nhóm độc lập với trường trong hồ sơ. |
| Mã mời tự đặt | Để trống | Hệ thống tạo mã ngẫu nhiên cho giáo viên nhập khi đăng ký. Nếu tự đặt, dùng 12–128 ký tự. |

- Mặc định cho phép 50 lượt trong 90 ngày. Nhập 1 cho mã cá nhân hoặc chọn **Không giới hạn lượt**. Nên để hệ thống tạo mã ngẫu nhiên. Mã tự đặt cần ít nhất 12 ký tự, khó đoán và không trùng mã cũ. Mã phân biệt chữ hoa, chữ thường.
- Mã gốc chỉ hiển thị khi tạo. Sao chép ngay và chia sẻ riêng. Nếu quên, tắt mã và tạo mã khác. Danh sách chỉ hiện mã tham chiếu, hạn, số lượt và các tài khoản còn tồn tại.
- Đăng ký thành công mới tính lượt. Xóa tài khoản không hoàn lượt. Gia hạn cộng ngày vào hạn hiện có hoặc tính từ hiện tại khi mã đã hết hạn. Tắt mã không khóa tài khoản đã đăng ký.
- Lệnh tương đương cho mã cá nhân là `.venv/bin/python backend/manage.py invite --uses 1 --days 90`. Tham số `--uses 0` cho phép đăng ký không giới hạn trong thời hạn.

## Theo dõi và hỗ trợ

- **Tổng quan** tính theo giờ Việt Nam, tuần bắt đầu vào thứ Hai. Biểu đồ thể hiện tài khoản giáo viên còn tồn tại theo ngày tạo trong 14 ngày. Số lớp và học sinh tính trên danh sách đang sử dụng ở các năm học chưa lưu trữ. Một em có thể xuất hiện ở nhiều lớp. Số đề bao gồm đề đã đóng. Trạng thái đang mở cho biết tài khoản được phép đăng nhập.
- **Tài khoản** cho phép tìm tên, trường, địa phương, nhóm hoặc nhãn và lọc theo tình trạng. Thiết lập cơ bản cần có năm học và lớp đang dùng. Trong chi tiết, dùng dấu phẩy để tách nhãn. Ghi chú nội bộ chỉ hiển thị cho người quản trị.
- **Hỗ trợ** nhận góp ý và báo lỗi. Giáo viên mở **Tài khoản giáo viên → Góp ý và hỗ trợ** để gửi và đọc trả lời. Mỗi yêu cầu có một câu trả lời. Nếu cần trao đổi tiếp, gửi phản hồi mới. Tránh ghi dữ liệu học sinh, mã mời hoặc mật khẩu vào nội dung.

- **Nhật ký** hiển thị 500 sự kiện gần nhất, gồm đăng nhập thành công, xác thực quản trị và các thao tác quản lý. Sau khi xóa tài khoản, nhật ký còn mã số tham chiếu.
- Khi giáo viên quên mật khẩu, xác minh danh tính qua kênh riêng trước khi cấp mã. Mã có hiệu lực 15 phút, dùng một lần và thay thế mã cũ. Giáo viên chọn **Quên mật khẩu → Dùng mã do quản trị viên cấp** ở màn hình đăng nhập và tự đặt mật khẩu mới. Không yêu cầu giáo viên gửi lại mật khẩu.
- Ưu tiên khóa tài khoản khi cần tạm dừng. Xóa cần nhập chính xác tên đăng nhập và sẽ xóa dữ liệu liên quan trong cơ sở dữ liệu. Hệ thống yêu cầu xóa các tệp hiện còn liên kết riêng sau khi giao dịch hoàn tất. Cần kiểm tra kho lưu trữ nếu thao tác xóa tệp thất bại. Bản cũ mất liên kết và bản sao lưu có thể vẫn còn theo chính sách lưu trữ.

## Gửi thông báo trong Lên Lớp từ v1.9.0

Chỉ quản trị cấp cao đã xác thực hai bước mới thấy mục **Thông báo**. Giáo viên nhận tin trong ứng dụng. Hệ thống không gửi email, SMS hay thông báo đến học sinh.

1. Vào **Tài khoản → Xem tài khoản → Nhóm và nhãn**. Tìm nhóm trường có sẵn hoặc nhập tên mới, sau đó chọn **Lưu phân loại**. Tên nhóm không phân biệt chữ hoa thường và khoảng trắng thừa. Với hai trường trùng tên, thêm xã hoặc phường vào tên nhóm. Việc phân nhóm không sửa tên trường trên báo giảng.
2. Khi bộ lọc **Cần xác nhận nhóm** xuất hiện, mở từng tài khoản trong danh sách, đối chiếu địa phương, chọn nhóm và lưu. Những tài khoản này chưa được tính vào bộ lọc theo nhóm khi gửi tin. Vẫn có thể chọn riêng từng người. Với mã mời, nhóm trường đã chọn sẽ áp dụng cho giáo viên mới khi đăng ký. Nhãn là từ khóa nội bộ, ví dụ “Khối 4, Chủ nhiệm”. Một người có thể có nhiều nhãn.
3. Mở **Thông báo**. Nhập tiêu đề tối đa 150 ký tự và nội dung tối đa 4.000 ký tự. Không viết mật khẩu, mã mời hoặc thông tin học sinh. Chọn **Lưu nháp** nếu muốn tiếp tục sau. Mỗi quản trị cấp cao có một bản nháp riêng.
4. Tìm giáo viên theo tên, tài khoản hoặc trường. Kết hợp nhóm và nhãn để thu hẹp danh sách. **Chọn tất cả** thêm những người đang khớp bộ lọc, giữ những người đã chọn trước đó. Bấm dấu × để bỏ một người hoặc **Bỏ chọn tất cả** để làm lại. Chỉ tài khoản giáo viên đang mở mới chọn được.
5. Chọn **Xem trước**, kiểm tra nội dung, tổng số và từng người nhận. Thao tác này cũng lưu nháp. Chọn **Chỉnh sửa** để thay đổi hoặc **Gửi thông báo** để xác nhận. Sau 10 phút hoặc khi phân loại và trạng thái người nhận thay đổi, kiểm tra lại rồi xem trước lần nữa. Nếu có xung đột giữa hai tab, giữ lại phần đang soạn trước khi chọn **Dùng bản mới nhất trên máy chủ**.
6. Trong **Lịch sử gửi**, xem số người đã mở tin trên tổng số người nhận. Tải lại trang để xem số mới nhất. Chọn **Thu hồi → Xác nhận thu hồi** để gỡ tin khỏi hộp thư. Người đã đọc có thể đã lưu lại nội dung. Nhật ký lưu thao tác gửi và thu hồi.

![Màn hình soạn và chọn giáo viên](ui-review/notices/notice-compose-1366.png)

![Kiểm tra danh sách cuối trước khi gửi](ui-review/notices/notice-preview-375.png)
