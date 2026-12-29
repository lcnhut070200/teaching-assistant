import { Button } from "../ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../ui/sheet";

export default { title: "UI/Sheet", parameters: { layout: "centered" } };
export function Sides() {
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {(["right", "bottom", "left", "top"] as const).map((side) => (
        <Sheet key={side}>
          <SheetTrigger
            render={
              <Button variant="outline">
                {
                  {
                    right: "Bên phải",
                    bottom: "Phía dưới",
                    left: "Bên trái",
                    top: "Phía trên",
                  }[side]
                }
              </Button>
            }
          />
          <SheetContent side={side} className="overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Chi tiết tiết dạy</SheetTitle>
              <SheetDescription>Lớp 4C1 · Tuần 15</SheetDescription>
            </SheetHeader>
            <div className="grid gap-2 px-4 text-sm">
              <strong>Unit 9 · Our sports day</strong>
              <p>Lesson 1 · Activity 4–6</p>
              <p>Thứ hai · Tiết 3 buổi sáng</p>
            </div>
            <SheetFooter>
              <SheetClose render={<Button>Đóng</Button>} />
            </SheetFooter>
          </SheetContent>
        </Sheet>
      ))}
    </div>
  );
}
Sides.storyName = "Vị trí hiển thị";
