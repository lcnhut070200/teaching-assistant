import { Button } from "../ui/button";
import { Toaster, toast } from "../ui/toast";
export default { title: "UI/Toast", parameters: { layout: "centered" } };
const examples = [
  [undefined, "Mặc định", "Đã cập nhật lịch dạy."],
  ["success", "Thành công", "Đã lưu lịch tuần."],
  ["info", "Thông tin", "Đang đọc giáo án."],
  ["warning", "Cảnh báo", "Thiếu giáo án Unit 9."],
  ["error", "Lỗi", "Không thể đọc tệp PDF."],
] as const;
export function Variants() {
  return (
    <Toaster>
      <div className="flex flex-wrap justify-center gap-2">
        {examples.map(([type, label, description]) => (
          <Button
            key={label}
            variant="outline"
            onClick={() => toast.add({ type, description })}
          >
            {label}
          </Button>
        ))}
      </div>
    </Toaster>
  );
}
Variants.storyName = "Loại thông báo";
