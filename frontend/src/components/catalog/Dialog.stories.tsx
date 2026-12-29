import { useState } from "react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";

export default { title: "UI/Dialog", parameters: { layout: "centered" } };

export function Confirmation() {
  const [approved, setApproved] = useState(false);
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button>{approved ? "Mở lại lịch tuần" : "Duyệt báo giảng"}</Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {approved ? "Mở lại lịch tuần?" : "Duyệt báo giảng tuần 15?"}
          </DialogTitle>
          <DialogDescription>
            {approved
              ? "Bạn có thể tiếp tục chỉnh sửa lịch dạy."
              : "Đã có đủ 8 tiết cho lớp 4C1 và 4C2."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Hủy</Button>} />
          <DialogClose
            render={
              <Button onClick={() => setApproved(!approved)}>
                {approved ? "Mở lại" : "Duyệt"}
              </Button>
            }
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
Confirmation.storyName = "Xác nhận";
