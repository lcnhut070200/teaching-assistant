import { Notice } from "../../Notice";
export default { title: "UI/Alert", component: Notice };
export const Feedback = {
  render: () => (
    <div className="grid gap-3">
      <Notice tone="error" title="Khối 3 chưa thể xuất Word">
        Kiểm tra lại số tiết trong tuần.
      </Notice>
      <Notice tone="warning" title="Kiểm tra tiết dự phòng">
        Đối chiếu bài học trước khi xuất.
      </Notice>
      <Notice tone="info" title="Mẫu Word của trường">
        Dùng chung cho các khối trong năm học.
      </Notice>
      <Notice tone="success" title="Đã lưu giáo án" />
    </div>
  ),
};
