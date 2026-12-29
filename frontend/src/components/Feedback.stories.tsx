import { toast, Toaster } from "./ui/toast";

import { expect, within, waitFor } from "storybook/test";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";
import {
  Empty as EmptyPanel,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
  EmptyDescription,
} from "./ui/empty";
import { Spinner } from "./ui/spinner";
import { FolderOpen } from "lucide-react";

export default { title: "Core/Phản hồi" };

function ConfirmDemo() {
  return (
    <Toaster timeout={6000}>
      <Dialog>
        <DialogTrigger render={<Button>Khôi phục lịch mặc định</Button>} />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Khôi phục lịch tuần 15?</DialogTitle>
            <DialogDescription>
              Dùng lại thời khóa biểu năm học. Các tiết nghỉ sẽ bị xóa.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Hủy</Button>} />
            <DialogClose
              render={
                <Button
                  onClick={() =>
                    toast.add({
                      type: "success",
                      title: "Đã khôi phục lịch tuần",
                      description: "Báo giảng tuần 15",
                    })
                  }
                >
                  Khôi phục
                </Button>
              }
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Toaster>
  );
}
export const Confirmation = {
  name: "Xác nhận và thông báo",
  render: () => <ConfirmDemo />,
  play: async ({
    canvasElement,
    userEvent,
  }: {
    canvasElement: HTMLElement;
    userEvent: typeof import("storybook/test").userEvent;
  }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const trigger = screen.getByRole("button", {
      name: "Khôi phục lịch mặc định",
    });
    await userEvent.click(trigger);
    await expect(screen.getByRole("dialog")).toHaveAccessibleName(
      "Khôi phục lịch tuần 15?",
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "Khôi phục" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Đóng thông báo" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Đóng thông báo" }),
      ).not.toBeInTheDocument(),
    );
  },
};
function ErrorDemo() {
  return (
    <Toaster timeout={6000}>
      <Button
        variant="outline"
        onClick={() =>
          toast.add({
            type: "error",
            title: "Không thể đọc tệp",
            description: "Hãy kiểm tra tệp PDF và thử lại.",
          })
        }
      >
        Xem thông báo lỗi
      </Button>
    </Toaster>
  );
}
export const ErrorMessage = {
  name: "Thông báo lỗi",
  render: () => <ErrorDemo />,
};
export const Loading = {
  name: "Đang xử lý",
  render: () => (
    <Card className="max-w-lg">
      <div
        role="status"
        className="flex items-center justify-center gap-2 text-sm"
      >
        <Spinner aria-hidden />
        Đang đọc giáo án khối 4…
      </div>
    </Card>
  ),
};
export const Empty = {
  name: "Chưa có tài liệu",
  render: () => (
    <Card className="max-w-lg">
      <EmptyPanel>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FolderOpen aria-hidden />
          </EmptyMedia>
          <EmptyTitle>Chưa có giáo án</EmptyTitle>
          <EmptyDescription>
            Chọn tệp PDF từ máy của bạn để thêm giáo án cho khối 4.
          </EmptyDescription>
        </EmptyHeader>
      </EmptyPanel>
    </Card>
  ),
};
