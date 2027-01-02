import { Brand, appName } from "./Brand";
import { usePageTitle } from "./usePageTitle";
import { LEGAL_VERSION } from "./legalVersion";

const source = "https://github.com/lcnhut070200/teaching-assistant/tree/main";
const pages = {
  terms: {
    title: "Điều khoản sử dụng",
    sections: [
      [
        "Phạm vi",
        appName +
          " là dự án cộng đồng hỗ trợ giáo viên lập báo giảng. Hãy kiểm tra từng tiết, nội dung và bố cục Word trước khi nộp. Ứng dụng không tự gửi báo giảng cho nhà trường.",
      ],
      [
        "Tài khoản và tài liệu",
        "Giữ kín mã mời, mật khẩu và liên kết riêng của học sinh. Chỉ tải lên tài liệu bạn có quyền sử dụng và dữ liệu học sinh tối thiểu cần cho lớp học. Không tải mã độc, thông tin đăng nhập, địa chỉ, mã định danh hoặc dữ liệu nhạy cảm.",
      ],
      [
        "Giới hạn dịch vụ",
        "Kết quả có thể sai hoặc khác mẫu trường. Dịch vụ có thể gián đoạn hoặc thay đổi do giới hạn hạ tầng. Hãy giữ bản gốc và bản đã nộp trên thiết bị của bạn. Quản trị viên có thể khóa tài khoản để xử lý hành vi lạm dụng hoặc rủi ro bảo mật.",
      ],
      [
        "Hỗ trợ",
        "Liên hệ riêng với người gửi mã mời để được hỗ trợ hoặc yêu cầu xóa tài khoản. Không gửi mật khẩu hay tài liệu riêng lên GitHub.",
      ],
    ],
  },
  privacy: {
    title: "Chính sách bảo mật",
    sections: [
      [
        "Đăng ký và đăng nhập",
        "Chúng tôi lưu tên đăng nhập, mật khẩu đã băm và mã mời đã băm. Khi đăng ký, hệ thống ghi nhận tài khoản, thời điểm và phiên bản điều khoản, chính sách bạn xác nhận. Cookie phiên duy trì đăng nhập và cookie bảo mật giúp ngăn yêu cầu giả mạo. Lựa chọn giao diện được lưu trên trình duyệt.",
      ],
      [
        "Quản trị và hỗ trợ",
        "Quản trị viên được xem thông tin tài khoản, trường, lịch sử đăng nhập, mã tham chiếu lời mời và số liệu tổng hợp. Hệ thống lưu nhóm, nhãn, ghi chú nội bộ và trao đổi hỗ trợ. Với thông báo trong ứng dụng, hệ thống lưu nội dung, tài khoản nhận tin và thời điểm mở lần đầu. Quản trị cấp cao thấy tổng số người đã đọc. Không gửi dữ liệu học sinh trong phản hồi hoặc thông báo. Nhật ký giữ mã số tài khoản, thao tác và thời gian sau khi xóa tài khoản.",
      ],
      [
        "Dữ liệu báo giảng",
        "Hệ thống lưu trường, giáo viên, năm học, lớp, thời khóa biểu, ghi chú, PPCT, giáo án, mẫu Word, bản xuất, danh sách học sinh tối thiểu, bài tập và trạng thái nộp. Giáo viên có thể lưu giới tính và ngày sinh khi có quyền và sự đồng ý cần thiết. Hai trường này có trong danh sách Excel tải về và không công khai qua liên kết học sinh. Tệp Excel chỉ được xử lý để xem trước. Khi xác nhận, hệ thống lưu danh sách, tên tệp và bản trước để hoàn tác. Liên kết riêng cho phép đọc và sửa bài của học sinh. Hãy đổi liên kết nếu bị lộ. Xóa danh sách sẽ xóa cả bài tập và bài nộp. Chỉ nhập dữ liệu khi có quyền và sự đồng ý cần thiết.",
      ],
      [
        "Nơi xử lý",
        "Ứng dụng dùng HTTPS và kiểm tra quyền theo tài khoản. Google Cloud Run chạy ứng dụng và Neon lưu cơ sở dữ liệu tại Singapore. Cloudflare R2 lưu tệp riêng tư tại khu vực châu Á – Thái Bình Dương. Nhà cung cấp có thể xử lý dữ liệu và nhật ký kỹ thuật ngoài Việt Nam. Tệp tải lên không được công khai cùng mã nguồn.",
      ],
      [
        "Thời hạn lưu và quyền của bạn",
        "Tệp và báo giảng chưa có lịch tự xóa. Khi thay tệp, bản cũ có thể vẫn còn trong kho. Để xem, sửa, yêu cầu xóa dữ liệu hoặc ngừng sử dụng dịch vụ, hãy liên hệ quản trị viên qua kênh riêng đã nhận mã mời. Bản sao lưu nếu có có thể còn trong thời gian phục hồi của nhà cung cấp.",
      ],
    ],
  },
  licenses: {
    title: "Mã nguồn và giấy phép",
    sections: [
      [
        appName,
        "Mã nguồn ứng dụng được cung cấp theo GNU AGPL phiên bản 3 hoặc mới hơn, không kèm bảo đảm trong phạm vi pháp luật cho phép. Bạn có thể xem, tải và sửa mã theo giấy phép này.",
      ],
      [
        "Thư viện",
        "Ứng dụng sử dụng PyMuPDF của Artifex theo GNU AGPL v3. Các thành phần khác giữ giấy phép của tác giả tương ứng.",
      ],
    ],
  },
};
export function LegalLinks() {
  return (
    <footer className="mx-auto flex flex-wrap justify-center gap-x-5 gap-y-2 px-5 py-6 text-sm text-muted-foreground">
      {Object.entries(pages).map(([key, page]) => (
        <a
          className="underline underline-offset-4"
          key={key}
          href={"/" + key}
          target="_blank"
          rel="noopener noreferrer"
        >
          {page.title}
        </a>
      ))}
    </footer>
  );
}
export default function LegalPage({ kind }: { kind: keyof typeof pages }) {
  const page = pages[kind];
  usePageTitle(page.title);
  return (
    <>
      <main className="mx-auto max-w-2xl px-5 py-10">
        <a href="/" className="inline-flex rounded-lg">
          <Brand />
        </a>
        <h1 className="mt-8 text-3xl font-semibold">{page.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Phiên bản {LEGAL_VERSION}
        </p>
        {page.sections.map(([heading, body]) => (
          <section key={heading} className="mt-7">
            <h2 className="mb-2 text-lg font-semibold">{heading}</h2>
            <p className="leading-7">{body}</p>
          </section>
        ))}
        {kind === "licenses" && (
          <div className="mt-6 grid gap-3 underline underline-offset-4">
            <a href={source}>Mã nguồn {appName}</a>
            <a href={source.replace("/tree/", "/blob/") + "/LICENSE"}>
              GNU AGPL v3
            </a>
            <a
              href={
                source.replace("/tree/", "/blob/") + "/THIRD-PARTY-NOTICES.md"
              }
            >
              Giấy phép của bên thứ ba
            </a>
          </div>
        )}
      </main>
    </>
  );
}
