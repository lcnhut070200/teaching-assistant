# Sao lưu, khôi phục và cảnh báo Lên Lớp

**Trạng thái ngày 02/01/2027** — Đã diễn tập cục bộ với dữ liệu giả. Chưa có lịch sao lưu, tài nguyên mới hoặc email nào được kích hoạt từ cấu hình này. Tiếp tục quy trình [sao lưu thủ công](BACKUP-RESTORE.md) cho đến khi nghiệm thu bản sao độc lập trên môi trường thật.

## Diễn tập an toàn ở máy phát triển

Chạy tại gốc worktree bằng tài khoản thường. Cần Python 3.11 trở lên, Node.js 22.19 trở lên và bộ công cụ PostgreSQL gồm cả máy chủ, initdb, pg_ctl, pg_dump, pg_restore và psql trong PATH. Phiên bản cục bộ đã thử là PostgreSQL 16.14. Dùng đường dẫn ngắn, không có khoảng trắng để socket Unix nằm trong giới hạn hệ điều hành.

```sh
umask 077
mkdir -p .release-local/ops
TMPDIR="$PWD/.release-local/ops" .venv/bin/python -B -m unittest discover -s deploy/ops -v
.venv/bin/python -I -B deploy/ops/plan.py > .release-local/ops/main.tf.json
```

Các kiểm thử tạo và dọn các cụm PostgreSQL riêng, tắt TCP, dùng tệp giả và mô phỏng R2 cùng Cloud Storage. Lệnh cuối chỉ sinh JSON. Không cần đăng nhập.

### Kiểm tra một bản sao mới

Chỉ dùng bản sao tin cậy. Quá trình khôi phục thực thi SQL trong cụm tạm dưới quyền người chạy. Dùng môi trường cô lập, ổ đĩa mã hóa và thư mục làm việc riêng. Không cho phép truy cập dịch vụ thật khi diễn tập.

- Để tạo bản sao từ dữ liệu giả, đặt PGHOST là thư mục socket riêng tuyệt đối, đặt PGUSER, PGPORT và PGDATABASE cho cơ sở dữ liệu thử đã migrate. Tạo khóa ngẫu nhiên 32 byte dạng nhị phân, quyền 0600. Giữ khóa tách khỏi thư mục đích và các thư mục nguồn.
- Đặt MEDIA là thư mục có sources/ và exports/ tương ứng. KEY là đường dẫn khóa. Không dùng dữ liệu giáo viên để thử. Sau khi tạo, đặt ARCHIVE bằng đường dẫn tệp .aes nhận được.
- Lệnh đầu tạo bản sao mới, lệnh thứ hai kiểm tra lại một bản có sẵn. Lệnh cuối chỉ dùng khi cần lấy tệp đã giải mã và yêu cầu thư mục đích chưa tồn tại.

```sh
umask 077
export TMPDIR="$PWD/.release-local/ops"
.venv/bin/python deploy/ops/daily.py --local-media "$MEDIA" --key-file "$KEY" --dest backups/daily
.venv/bin/python deploy/ops/daily.py --verify "$ARCHIVE" --key-file "$KEY"
.venv/bin/python deploy/ops/daily.py --verify "$ARCHIVE" --key-file "$KEY" --extract backups/rehearsal
```

Định dạng 1 chứa bản dump schema public, manifest và nội dung tệp lưu theo SHA-256, mã hóa toàn bộ bằng AES-256-GCM. Các tệp trùng nội dung dùng chung một bản. Định dạng này khác bản sao thủ công v1.8.2. Mỗi lần tạo đều giải mã, kiểm tra dung lượng và mã băm, khôi phục vào PostgreSQL tạm, đọc migration của plans và kiểm tra mọi đường dẫn trong Material.source, Export.result và Export.snapshot.paths. Nếu thiếu tệp, kiểm tra cả giáo án cũ từng dùng để xuất. Giữ bản tốt gần nhất trong khi xử lý. Quy trình không tạo ảnh chụp nguyên tử xuyên PostgreSQL và R2.

Khi kết quả là restore_verified, đối chiếu migration, số tệp và thời điểm. Với --extract, database.dump và các tệp mang tên mã băm là dữ liệu rõ. Tra manifest.json theo objects[tên gốc].sha256 để ánh xạ lại từng khóa trong kho thử. Chỉ dùng tiền tố sources/ và exports/. Không ghép tên khóa vào đường dẫn máy. Dùng cơ sở dữ liệu mới hoàn toàn, xử lý schema public do PostgreSQL tạo sẵn trước khi nạp dump có CREATE SCHEMA public. Không dùng tùy chọn xóa trên cơ sở dữ liệu đang phục vụ. Áp lại quyền, kiểm tra số dòng, tải về đối chiếu tệp và thử đăng nhập, phân quyền, tải Word và lịch sử nộp theo [quy trình phục hồi](BACKUP-RESTORE.md). Hủy bản rõ và môi trường thử sau khi kiểm tra. Nếu tiến trình bị ngắt, kiểm tra cả thư mục tạm trước khi rời máy.

## Cấu hình dự kiến sau khi được phép sử dụng dịch vụ

- Cloud Scheduler chạy lúc **02:00 giờ Việt Nam mỗi ngày**. Cloud Run Job lenlop-backup tại asia-southeast1 dùng 1 CPU, 2 GiB, giới hạn 60 phút và thử lại một lần. Dự kiến dùng PostgreSQL 18 tương thích với nguồn Neon. Xác nhận phiên bản trước khi chạy.
- Chỉ đọc Neon qua máy chủ trực tiếp với TLS kiểm tra chứng chỉ. Tạo riêng vai trò lenlop_backup có CONNECT, USAGE schema public và SELECT trên bảng, sequence hiện tại và tương lai. R2 dùng token chỉ đọc, giới hạn đúng bucket ta-baogiang. Dùng Secret Manager cho lenlop-backup-db, lenlop-backup-r2 và lenlop-backup-key. Khóa nhị phân ghim ở phiên bản 1, lưu bản khôi phục riêng an toàn. Khi xoay khóa phải giữ các phiên bản cũ cho đến khi hết bản sao tương ứng.
- Chỉ chế độ --remote kèm --publish-bucket mới đưa bản đã xác minh lên Cloud Storage. Quyền tạo và đọc đối tượng, cấm truy cập công khai. Yêu cầu tạo mới, tải lại đối chiếu SHA-256 và chỉ tính thành công khi có backup_verified cùng published=true. Lịch xóa áp dụng sau 30 ngày trong lenlop/. Kiểm tra cả chính sách xóa mềm và phí lưu trữ thực tế.
- Đo dung lượng và thời gian trước khi chạy. Bộ nhớ Cloud Run chứa đồng thời tệp tạm, bản mã hóa, bản giải mã, cơ sở dữ liệu khôi phục và chương trình. Giới hạn 2 GiB có thể không đủ khi kho lớn. Cần đo lại theo tăng trưởng và kiểm tra phí đọc dữ liệu, lưu trữ, lịch chạy, giám sát, nhật ký và tài nguyên tính toán.

### Tám cảnh báo vận hành

Chỉ một kênh email cho Gmail cá nhân quản lý dự án. Biến owner_gmail kiểm tra hậu tố Gmail. Phải đối chiếu chủ tài khoản trước khi kích hoạt. Không nhập địa chỉ, bí mật hoặc trạng thái Terraform vào Git. Không gửi đến giáo viên.

| Dấu hiệu | Xử lý đầu tiên |
| --- | --- |
| Lỗi lịch chạy hoặc lỗi tác vụ sao lưu, hai quy tắc riêng | Kiểm tra quyền gọi, mã thoát, dung lượng và thời điểm bản tốt gần nhất. |
| 26 giờ chưa có bản xác minh đã lưu | Kiểm tra số liệu, đối tượng mới nhất và diễn tập --verify. |
| Cloud Run trả 5xx | Đối chiếu thời điểm với revision, kiểm tra phụ thuộc. |
| Xuất Word lỗi hệ thống hoặc mất ít nhất 30 giây, hai quy tắc riêng | Xem scope, mode, grade_count, duration_ms và outcome. Dùng dữ liệu giả để tái hiện. |
| HTTPS giáo viên và quản trị, mỗi host một quy tắc | Kiểm tra DNS, TLS, Worker và /api/session/. |

Hai phép thử HTTPS chạy mỗi 5 phút, chờ tối đa 10 giây và yêu cầu phiên ẩn danh. Quy tắc đánh giá khi có ít nhất hai chuỗi kiểm tra thất bại trong 5 phút. Phiên ẩn danh không kiểm tra đầy đủ truy cập DB hay R2. Cảnh báo dựa trên nhật ký giới hạn một lần mỗi 30 phút cho từng quy tắc. Có thể bật EXPORT_METRICS=1 để thử ở local. Trên Cloud Run, ứng dụng tự ghi sự kiện word_export, phân biệt lỗi đầu vào và lỗi hệ thống.

### Trình tự nghiệm thu hạ tầng còn lại

1. Chỉ sau khi được phép truy cập tài khoản cá nhân và thống nhất chi phí, dựng ảnh Linux với Dockerfile trong deploy/ops và ngữ cảnh deploy. Kiểm tra PostgreSQL 18, cloudflare, gcloud, Node, kiểm thử khôi phục và ghim ảnh theo digest.
2. Dùng thư mục Terraform riêng, Terraform 1.6 trở lên và Google provider 7.x. Kiểm tra init, validate và plan với các biến project, neon_host, db_name, cloudflare_account_id, backup_image, owner_gmail. Xác nhận đúng dự án, API, quyền, kênh email, dung lượng và chi phí. Bảo vệ state. **enabled=false chỉ tạm dừng lịch và cảnh báo. Chạy apply vẫn tạo tài nguyên và có thể phát sinh phí.**
3. Sau phê duyệt, chạy thử một tác vụ, tải bản đã lưu về môi trường cách ly và kiểm tra đủ dữ liệu. Đối chiếu chỉ số nhật ký trước khi bật cảnh báo thiếu bản sao. Kiểm tra cảnh báo thử và phục hồi qua Gmail chủ dự án. Bật lịch, kiểm tra lượt 02:00 tiếp theo. Để tạm dừng, dừng lịch và vô hiệu cảnh báo, giữ kho cùng khóa để khôi phục.
4. Ghi lại thời gian khôi phục và tuổi bản sao. Mục tiêu mất tối đa 24 giờ dữ liệu và khôi phục trong 4 giờ vẫn cần xác nhận bằng diễn tập thực tế.
