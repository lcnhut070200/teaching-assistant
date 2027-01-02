"""One teacher guide for the help center, in-page panels and chat."""

import re
from pathlib import Path

from django.http import FileResponse, Http404, JsonResponse
from django.views.decorators.http import require_GET

from .chat_lookup import detail, fold
from .models import Homeroom
from .views import private

IMAGES = Path(__file__).resolve().parents[2] / "docs/user-guide/screenshots"


def guide(title, group, image, keywords, action, *steps):
    return dict(title=title, group=group, image=image, keywords=keywords.split("|"),
                action=action, steps=steps)


START = "Bắt đầu"
CLASS = "Lớp và học sinh"
TEACH = "Kế hoạch giảng dạy"
TEST = "Kiểm tra và ôn tập"
SUPPORT = "Hỗ trợ"

GUIDES = {
    "home": guide(
        "Bắt đầu với Lên Lớp", START, "27-home", "bắt đầu|trang chủ|lần đầu|giao diện", "Mở trang chủ",
        "Chọn năm học ở bên phải thanh trên cùng. Trên máy tính, nhấn nút dưới cùng của thanh bên để thu gọn hoặc mở rộng. Rê chuột lên biểu tượng để xem tên mục. Vàng năng động là giao diện mặc định. Mở Giao diện để chọn Sáng, Tối hoặc Theo hệ thống.",
        "Trên điện thoại, nhấn Mở menu để xem các mục và dấu × để đóng. Chọn liên kết có mũi tên ở cuối thẻ để mở danh sách. Chọn Bắt đầu thiết lập để lưu lịch năm học. Trang chủ hiển thị bốn bước chuẩn bị. Nếu chỉ cần soạn đề, thầy cô có thể lưu nháp trước khi tạo lớp.",
        "Thời khóa biểu của tôi mở tuần hiện tại theo giờ Việt Nam, độc lập với tuần báo giảng. Chọn Hôm nay để quay lại hoặc In / PDF để lưu lịch.",
        "Chọn tiêu đề có mũi tên để thu gọn hoặc mở lại. Khi đang soạn, hãy lưu trước khi rời trang.",
        "Mở Lớp học để quản lý học sinh hoặc Tiện ích để chuẩn bị báo giảng.",
        "Mở Tài khoản giáo viên → Thông báo để xem tin từ quản trị viên. Chọn một tin để đọc hoặc lọc Chưa đọc. Muốn liên hệ quản trị viên, chọn Góp ý và hỗ trợ.",
    ),
    "settings": guide(
        "Thiết lập năm học", START, "32-school", "năm học|tuần 1|ngày bắt đầu|sai tuần|đổi năm", "Thiết lập năm học",
        "Thanh điều hướng hiển thị năm đang chọn và các năm đã lưu. Chọn + Thêm năm học, nhập năm bắt đầu từ 2000 đến 2100 và nhấn Tiếp tục thiết lập hoặc chọn nhanh một năm gợi ý.",
        "Trong menu chính, mở Năm học → Thiết lập. Nhập ngày bắt đầu tuần 1 theo lịch trường. Kiểm tra lại thứ và ngày trước khi lưu.",
        "Chọn số tuần học kỳ I. Học kỳ II nhận số tuần còn lại trong 35 tuần. Kiểm tra các mốc tham khảo theo kế hoạch trường.",
        "Trong Lịch nghỉ, thêm tên và khoảng ngày. Nghỉ từ thứ Hai đến hết thứ Bảy sẽ bỏ qua tuần. Nghỉ lẻ chỉ đánh dấu các tiết tương ứng chưa lưu.",
        "Mở Điều chỉnh tuần học để dời thứ Hai của tuần cụ thể. Kiểm tra Xem trước 35 tuần rồi nhấn Lưu năm học. Báo giảng đã lưu giữ nguyên.",
        "Mở Lớp học để tạo lớp sau. Chọn Năm học → Quản lý trong menu chính để lưu trữ hoặc khôi phục.",
    ),
    "classes": guide(
        "Tạo và quản lý lớp học", CLASS, "38-create-class", "tạo lớp|thêm lớp|lớp học|quản lý lớp|mã lớp|xóa lớp|lưu trữ lớp|khôi phục lớp|lớp đã lưu trữ|tạo lớp trùng tên", "Mở lớp học",
        "Chọn Tạo lớp học hoặc Tạo lớp mới. Nếu chưa có năm học, hãy chọn ngày bắt đầu tuần 1 trước.",
        "Chọn khối và nhập mã lớp, chẳng hạn 4A. Kiểm tra để không trùng mã trong năm học rồi lưu.",
        "Mở lớp vừa tạo để thêm học sinh. Có thể quản lý lớp trước khi xếp thời khóa biểu.",
        "Trong lớp, mở Thời khóa biểu để xem các tiết và hoạt động của mình với lớp này. Trên điện thoại, chọn thứ để đổi ngày.",
        "Chọn Lưu trữ lớp để gỡ lớp khỏi lịch và ngừng liên kết học sinh. Danh sách, bài đã giao và kết quả vẫn được giữ.",
        "Ở tab Đã lưu trữ, chọn Xem chi tiết để đối chiếu mã, họ tên và kết quả. Nếu có lớp đang hoạt động trùng tên, hãy đổi tên lớp đó trước.",
        "Chọn Khôi phục lớp để dùng lại dữ liệu, xếp lại lịch và gửi liên kết mới. Muốn có lớp trống, tạo lớp cùng tên ở tab Đang hoạt động rồi chọn Tạo lớp mới.",
    ),
    "students": guide(
        "Thêm học sinh và nhập Excel", CLASS, "03-students", "học sinh|sĩ số|danh sách lớp|nhập excel|xlsx|thêm học sinh|nhập danh sách|danh sách học sinh", "Quản lý học sinh",
        "Mở Lớp học, chọn đúng lớp và vào tab Học sinh.",
        "Chọn Thêm học sinh để nhập từng em hoặc Nhập từ Excel để tải tệp .xlsx. Tải mẫu Excel và thay toàn bộ dòng ví dụ chữ xám nghiêng hoặc nhập tiếp bên dưới. Dòng ví dụ còn nguyên sẽ được bỏ qua. Nếu tệp có nhiều trang, nhấn Xem trước, chọn trang đúng lớp rồi nhấn Xem trước lần nữa. Cần cột Họ và tên trong 20 dòng đầu. Mã học sinh và Nhóm là tùy chọn. Muốn nhập thêm giới tính và ngày sinh, hãy chọn ô tương ứng khi được phép. Ngày sinh cần đủ ngày/tháng/năm. Với cột Nữ, X là Nữ. Chỉ chọn ô trống là Nam nếu đúng quy ước của lớp. Danh sách lớp hiển thị cả hai trường. Nếu thấy Chưa cập nhật, chọn Sửa hoặc tải danh sách Excel, điền bổ sung và nhập lại với mã học sinh cũ.",
        "Xem trước các dòng thêm, sửa và loại khỏi lớp. Sửa lỗi, xác nhận quyền quản lý dữ liệu rồi chọn Xác nhận nhập.",
        "Tìm theo tên hoặc mã để kiểm tra lại. Nếu nhập nhầm, xem Thao tác khác để hoàn tác lần thay đổi gần nhất.",
    ),
    "assign": guide(
        "Giao bài và gửi liên kết cho học sinh", CLASS, "practice-class-assignments", "giao bài|bài tập|liên kết|mã qr|gửi link|nộp bài|chia sẻ", "Mở bài tập",
        "Mở lớp và kiểm tra danh sách học sinh trước khi giao bài.",
        "Nhấn Chia sẻ trên thẻ lớp rồi mở Lấy liên kết riêng cho học sinh. Tìm theo tên hoặc mã và sao chép cho từng em. Trong Bài tập, mở Đề đã giao để xem tiến độ. Mở Liên kết làm bài để tìm liên kết riêng của từng học sinh.",
        "Chỉ gửi liên kết riêng cho đúng học sinh. Nhắc các em kiểm tra tên và lớp ở đầu trang trước khi làm bài. Liên kết lớp và mã QR chung không hiển thị tên học sinh.",
    ),
    "notebook": guide(
        "Trả bài miệng và điểm cộng", CLASS, "42-notebook",
        "trả bài|điểm cộng|sổ theo dõi|gọi học sinh|điểm danh nhanh|gọi ngẫu nhiên", "Mở sổ theo dõi",
        "Chọn Lớp học, mở lớp và chọn Sổ theo dõi. Kiểm tra ngày hoặc mở tiết học trên thời khóa biểu rồi chọn Gọi trả bài.",
        "Mở Điểm danh nhanh để ghi các em vắng hoặc có phép. Chọn Gọi ngẫu nhiên hoặc mở tên một em để gọi đích danh. Mỗi em được gọi một lần mỗi vòng. Mở Trình chiếu tên trước khi chia sẻ màn hình và dừng chia sẻ trước khi quay lại sổ.",
        "Nhập điểm và ghi chú nếu cần. Chọn Thuộc bài hoặc Chưa thuộc để lưu. Mở tên học sinh để xem lịch sử hoặc sửa lượt đã ghi.",
        "Trong Ôn tập, mở bộ đề và chọn Bật điểm cộng. Mặc định, lượt tốt nhất từ 5 đến dưới 8 được +1, từ 8 đến 10 được +2. Chọn Chỉnh thang điểm để đổi mốc riêng cho lớp. Nếu đã có bài nộp, xem mức tăng hoặc giảm của từng em rồi chọn Áp dụng và tính lại. Tắt điểm cộng để loại bài khỏi tổng.",
        "Chọn Xuất Excel để tải sổ cả lớp. Tệp chứa ghi chú riêng của giáo viên, chỉ chia sẻ với người được phép.",
    ),
    "homeroom": guide(
        "Chủ nhiệm và điểm danh", CLASS, "17-attendance", "chủ nhiệm|điểm danh|chuyên cần", "Mở chủ nhiệm",
        "Mở Lớp học, chọn Chỉnh sửa danh sách lớp rồi lưu lớp chủ nhiệm. Bổ sung danh sách học sinh của lớp.",
        "Mở Chủ nhiệm, chọn ngày điểm danh và kiểm tra đúng lớp.",
        "Cập nhật trạng thái từng em rồi kiểm tra lại trong lịch sử điểm danh.",
    ),
    "files": guide(
        "Tải PPCT và giáo án", TEACH, "05-materials", "ppct|phân phối chương trình|giáo án|tài liệu|mẫu word|thư viện|môn dạy bổ sung|unit|starter|review|fun time", "Mở thư viện tài liệu",
        "Trong Tiện ích, mở PPCT và giáo án rồi chọn đúng khối.",
        "Trong Môn dạy bổ sung, tải PPCT hoặc giáo án chung hay riêng theo khối (DOCX, 25 MB/tệp, tối đa 10 tệp và 30 MB/lần). Nếu thiếu khối, chọn khối dưới từng ô. Dùng Tùy chỉnh cột PPCT hoặc Gán một bài nếu mẫu khác.",
        "Chọn Phân tích tài liệu, soát khối, tuần và thứ tự bài rồi Lưu môn học. Dùng Cập nhật tài liệu để thêm bài hoặc xác nhận thay phần trùng. Chỉ xếp bài đủ PPCT và giáo án. Chọn lớp, Bài trong tuần nếu có, khoảng tuần, thứ, buổi và tiết.",
        "Nếu ngày dự kiến khác PPCT, bạn vẫn có thể lưu lịch thực dạy. Khi trùng giờ hoặc ngày nghỉ, chọn Dùng giờ này nếu có gợi ý, hoặc chọn Một tuần và đổi Tuần thực dạy.",
        "Mở Chỉnh lịch để đổi giờ hoặc Bỏ lịch. Để dạy bù, mở Lịch đã xếp của lớp, chọn bài, đổi Tuần thực dạy và xác nhận. Xếp tiết còn thiếu sẽ giữ lịch đã lưu. Word kèm giáo án của các tiết đã xếp.",
        "Chọn Phân phối chương trình để tải PPCT. Mở Giáo án để xem bài còn thiếu theo tuần và cả năm. Unit nhận Word hoặc PDF có lớp chữ. Với Starter, Review và Fun time, tải tệp Word (.docx) đủ các tiết của một bài. Starter khối 3–5 cần đủ A, B, C khớp tên bài trong PPCT. Tiết làm quen đầu năm chỉ hiện trên lịch.",
        "Khối 1–2 tải riêng Fun time (2 tiết) và Review (3 tiết). Khối 3 tải một tệp gộp Review và Fun time. Khối 4–5 tải Review gồm cả tiết mở rộng. Kiểm tra tên bài và số tiết trước khi xuất. Các lớp cùng khối dùng chung tài liệu. Mẫu Word của trường là tùy chọn.",
    ),
    "timetable": guide(
        "Xếp thời khóa biểu", TEACH, "35-schedule", "tkb|thời khóa biểu|lịch dạy|xếp lịch|xếp tiết|thừa tiết|thiếu tiết|hoạt động ngoài PPCT|tập huấn|ngoại khóa|lao động|tập kèn trống", "Xếp lịch dạy",
        "Tạo lớp và kiểm tra số tiết mỗi tuần theo PPCT của khối. Trong mục Lịch dạy, chọn tuần báo giảng cạnh Thêm tiết và Thêm hoạt động. Lưới dùng để sửa lịch mặc định.",
        "Để bỏ lịch chung của cả khối, chọn Sửa lớp, nhập 0 vào Số tiết mỗi tuần, chọn Áp dụng rồi lưu thời khóa biểu. Các tuần đã lưu và danh sách học sinh vẫn được giữ.",
        "Chọn ô theo thứ, buổi và tiết. Chọn lớp rồi nhấn Áp dụng.",
        "Chọn Thêm hoạt động tại Trang chủ, Thời khóa biểu của lớp hoặc Tiện ích → Thời khóa biểu. Trong Tiện ích, lưu các thay đổi lịch dạy trước. Nhập ngày, buổi và khoảng tiết. Chọn một hoặc nhiều lớp, hoặc bỏ trống cho lịch riêng.",
        "Để lặp hằng tuần, chọn ngày kết thúc trong năm học. Sửa hoặc xóa áp dụng cho cả chuỗi. Nếu trùng lịch, đổi tiết hoặc ngày. Hoạt động không làm thay đổi thứ tự bài trong PPCT.",
        "Đối chiếu số tiết từng lớp, sửa các ô thiếu hoặc thừa rồi lưu. Mở xem trước để kiểm tra tuần dạy.",
    ),
    "week": guide(
        "Chuẩn bị báo giảng tuần", TEACH, "06-weekly-preview", "báo giảng|lịch tuần|xem trước|ngày nghỉ|báo cáo bài giảng", "Xem trước báo giảng",
        "Tải PPCT và giáo án của khối, xếp thời khóa biểu rồi chọn tuần trong Tiện ích.",
        "Nếu một khối nghỉ cả tuần, chọn đúng tuần rồi chọn Đặt 0 tiết cho khối đó trong Không dạy tuần này. Khối nghỉ không cần PPCT hay giáo án và được bỏ qua khi xuất. Khôi phục lịch năm sẽ lấy lại lịch chung của khối.",
        "Kiểm tra ngày dạy, lớp, tên bài và số tiết. Nếu bài kéo dài qua hai tuần, mỗi báo giảng chỉ kèm các tiết dạy trong tuần đã chọn. Cập nhật ngày nghỉ hoặc ghi chú nếu cần.",
        "Chờ lưu xong, xử lý cảnh báo tài liệu rồi chọn thẻ Xuất Word.",
    ),
    "export": guide(
        "Xuất báo giảng ra Word", TEACH, "08-export", "xuất báo giảng|xuất word|tải báo giảng|xuất file|tải word|docx|xuất báo cáo", "Mở xuất Word",
        "Kiểm tra tuần, khối và các tiết trong bản xem trước đã lưu.",
        "Trong Xuất file, chọn các khối và xuất theo mẫu mặc định hoặc mẫu đã tải lên. Khi xuất xong, vào Tải file để tải tất cả trong một file Word, tải các file riêng (ZIP) hoặc chọn Tải Word ở từng khối.",
        "Muốn in thêm lịch hoạt động, bật phụ lục ngoài PPCT trước khi tạo Word. Phụ lục gồm hoạt động của khối và hoạt động không gắn lớp, không kèm ghi chú riêng.",
        "Kiểm tra ngày, lớp và ngắt trang trước khi gửi tệp cho trường. Mỗi khối có lịch sử xuất và nút đánh dấu đã nộp.",
    ),
    "assessments": guide(
        "Tạo và mở đề thi", TEST, "40-exam-create", "đề thi|bài kiểm tra|bài thi|tạo đề|soạn đề|mở thi|nhập đề|tạo bài kiểm tra|tạo đề thi", "Tạo đề thi",
        "Trong Đề thi, chọn Soạn đề thủ công hoặc nhập đề từ tệp. Đặt tên và kiểm tra lịch thi.",
        "Soạn câu hỏi hoặc chọn Ngân hàng câu hỏi để dùng lại câu đã giao. Kiểm tra đáp án và điểm rồi cập nhật bản nháp. Có thể lưu nháp khi chưa tạo lớp.",
        "Nhấn tên đề để xem chi tiết. Chọn Báo cáo để xem thống kê và tải CSV. Mở Công bố kết quả để chọn thời điểm hiện điểm và đáp án. Muốn học sinh xem đáp án trước khi đề đóng, bật Hiện đáp án ngay khi chấm xong và lưu cài đặt.",
        "Chọn đúng lớp đã có học sinh, kiểm tra thời gian và quyền xem kết quả rồi chọn Mở cho học sinh. Không thể sửa nội dung đề đã mở.",
    ),
    "practice": guide(
        "Tạo bộ đề ôn tập", TEST, "practice-editor", "ôn tập|luyện tập|đề ôn|bài ôn|bộ đề ôn tập", "Mở ôn tập",
        "Mở Ôn tập, tạo bộ đề mới và đặt tên.",
        "Nhập từ tệp, soạn trực tiếp hoặc chọn Ngân hàng câu hỏi để dùng lại câu trắc nghiệm. Kiểm tra từng đáp án và lưu nháp.",
        "Chọn lớp, kiểm tra hạn làm bài và chọn Cộng điểm ôn tập vào sổ theo dõi nếu cần rồi giao. Nhấn tên bộ đề. Trong Tiến độ ôn tập, chọn Thống kê để xem kết quả và những câu cần ôn lại.",
        "Để tự đặt mức thưởng, chọn Thang điểm cộng → Tùy chỉnh. Nhập mốc và điểm cộng tăng dần. Mốc 0 thưởng cho mọi em đã nộp. Chọn Lưu làm mẫu, đặt tên rồi Lưu mẫu để dùng lại. Xóa mẫu không ảnh hưởng các bài đã giao.",
        "Lọc theo Cần hỗ trợ, Chưa nộp hoặc Tiến bộ. Chọn Tất cả để xem lại cả lớp. Xuất Excel cả lớp luôn tải đủ kết quả và thống kê câu hỏi.",
    ),
    "results": guide(
        "Xem kết quả và xuất điểm", TEST, "30-results", "kết quả|xem điểm|xuất điểm|xuất excel|chấm bài|chưa nộp|tiến độ", "Mở kết quả",
        "Mở Kết quả, chọn năm học và lọc theo lớp, học sinh, đề thi hoặc ngày. Kết quả tự cập nhật. Nếu không có lượt nộp phù hợp, chọn Xóa bộ lọc để xem lại tất cả lớp.",
        "Mở bài cần xem để đối chiếu từng lượt nộp. Với câu trả lời ngắn, kiểm tra các bài cần chấm trước khi tổng hợp.",
        "Chọn xuất Excel để lưu bảng kết quả. Để xem ai chưa nộp, mở chi tiết đề và chọn Tiến độ nộp bài.",
    ),
    "assistant": guide(
        "Tra cứu và nhắc việc trong Trợ lý", SUPPORT, "quick-chat", "chatbot|trợ lý|hỏi đáp|nhắc việc|lịch thi|chat nhanh", "Mở trợ lý",
        "Chọn năm học rồi mở Trợ lý hoặc biểu tượng chat ở thanh đầu trang hoặc góc dưới bên phải. Trên điện thoại, chat mở toàn màn hình. Nhấn dấu × để quay lại hoặc chọn Mở trang Trợ lý để chuyển sang trang riêng.",
        "Thử hỏi “TKB hôm nay”, “Sĩ số lớp 4A” hoặc “Đề thi tuần này”. Nhấn liên kết trong câu trả lời để xem chi tiết.",
        "Hỏi “Khi nào lớp 4A tập kèn trống?” hoặc “Chiều nay tôi có tiết trống không?” để tra lịch hoạt động đã lưu.",
        "Để tạo nhắc việc, nhập nội dung kèm ngày, kiểm tra biểu mẫu rồi xác nhận lưu. Câu hỏi tra cứu không tự sửa dữ liệu.",
    ),
    "issues": guide(
        "Xử lý lỗi thường gặp", SUPPORT, "39-utilities", "lỗi|khắc phục|sự cố|không được|thường gặp|góp ý|thông báo|mật khẩu", "Mở tiện ích",
        "Để xem tin từ quản trị viên, mở Tài khoản giáo viên → Thông báo. Nếu không thấy tin, chuyển từ Chưa đọc sang Tất cả. Tin đã thu hồi sẽ không còn trong danh sách.",
        "Mở Tài khoản giáo viên → Góp ý và hỗ trợ để báo lỗi, gửi góp ý và xem trả lời. Không gửi dữ liệu học sinh, mật khẩu hay mã mời.",
        "Mở Tài khoản giáo viên → Mật khẩu và bảo mật để đổi mật khẩu hoặc liên kết ứng dụng xác thực. Khi quên, chọn Quên mật khẩu rồi nhập mã 6 số. Nếu mất điện thoại hoặc chưa liên kết, chọn Dùng mã do quản trị viên cấp và nhập mã trong 15 phút.",
        "Sai tuần hoặc sai ngày dạy. Kiểm tra năm học, ngày bắt đầu tuần 1 và tuần đã lưu.",
        "Không xuất được Word. Kiểm tra số tiết, PPCT, giáo án Unit, Starter, Review, Fun time và thử mẫu mặc định.",
        "Không nhập được danh sách. Kiểm tra cột họ tên và trang tính trong tệp .xlsx. Hệ thống bỏ qua cột thừa. Nếu bản xem trước hết hạn, tải lại tệp.",
    ),
}


def destination(topic, start, year, week=None, code=""):
    page = {"notebook": "students", "assign": "students", "issues": "utilities", "assessments": "assessments/new"}.get(topic, topic)
    label = GUIDES[topic]["action"]
    params = {}
    if page in ("students", "homeroom", "results", "timetable", "week", "export") and (not year or not year.targets):
        if year and year.first_monday:
            return detail(start, "classes", "Tạo lớp học")
        return detail(start, "settings", "Thiết lập năm học")
    if topic == "homeroom":
        room = Homeroom.objects.filter(
            teacher_id=year.teacher_id, roster__year=year,
            roster__class_code__in=year.targets, enabled=True,
        ).values_list("roster__class_code", flat=True).first()
        if not room:
            return detail(start, "classes", "Chọn lớp chủ nhiệm")
        return detail(start, page, label, room)
    if topic in ("assign", "notebook"):
        params["section"] = topic
        if topic == "notebook" and not code:
            code = next(iter(year.targets))
    if page in ("week", "export") and week:
        params["week"] = week
    return detail(start, page, label, code if page in ("students", "results") else "", **params)


@private
@require_GET
def catalog(request, year, start):
    return JsonResponse({
        "items": [
            dict(item, id=topic, image=f"/api/years/{start}/help/{topic}/image/",
                 target=destination(topic, start, year))
            for topic, item in GUIDES.items()
        ]
    })


@private
@require_GET
def illustration(request, year, start, topic):
    if topic not in GUIDES:
        raise Http404
    path = IMAGES / (GUIDES[topic]["image"] + ".png")
    if not path.is_file():
        raise Http404
    return FileResponse(path.open("rb"), content_type="image/png")


def help_topic(q):
    if not re.search(
        r"\b(?:huong dan|chi cach|cach (?:de |lam )?|lam (?:the )?sao|the nao|nhu nao|ra sao|o dau|"
        r"khong biet|khong (?:the )?(?:nhap|tai|xuat|tao|mo|luu) duoc|loi (?:thuong gap|xuat|nhap|tai)|khac phuc|"
        r"bat dau tu dau|tro giup|help|ban (?:co the )?lam duoc gi|sai tuan)\b", q
    ):
        return None
    if re.search(r"\b(?:khong (?:the )?xuat|loi xuat|xuat .+ khong duoc|sai tuan)\b", q):
        return "issues"
    if re.search(r"\b(?:xuat|tai) (?:file |tep )?bao giang\b", q):
        return "export"
    if re.search(r"\b(?:tra bai|diem cong|cong diem|so theo doi|goi hoc sinh|goi ngau nhien|diem danh nhanh)\b", q):
        return "notebook"
    if re.search(r"\b(?:giao bai|gui (?:link|lien ket)|lien ket rieng)\b", q):
        return "assign"
    if re.search(r"\b(?:de on tap|bo de on|de on)\b", q):
        return "practice"
    if re.search(r"\b(?:nhap|them) (?:danh sach )?hoc sinh\b", q):
        return "students"
    if "bat dau tu dau" in q:
        return "home"
    matches = [
        (len(term), topic)
        for topic, item in GUIDES.items()
        for term in map(fold, item["keywords"])
        if re.search(r"\b" + re.escape(term) + r"\b", q)
    ]
    return max(matches)[1] if matches else "help"


def help_reply(topic, start, year, week, q):
    if topic == "help":
        return (
            "Thầy cô muốn tìm hiểu chức năng nào? Hãy thử “Cách thêm học sinh”, “Làm sao tạo đề thi?” hoặc “Hướng dẫn xuất báo giảng”.",
            [detail(start, "help", "Mở hướng dẫn sử dụng")],
        )
    item = GUIDES[topic]
    code = next((c for c in year.targets if re.search(r"\b" + re.escape(fold(c)) + r"\b", q)), "") if year else ""
    lines = [item["title"]] + [f"{i}. {step}" for i, step in enumerate(item["steps"], 1)]
    return "\n".join(lines), [
        detail(start, "help/" + topic, "Xem hướng dẫn có hình minh họa"),
        destination(topic, start, year, week, code),
    ]
