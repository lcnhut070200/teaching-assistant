import { useId } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
const meta = {
  title: "UI/Label",
  component: Label,
  parameters: { layout: "centered" },
  args: { children: "Tên lớp" },
  render: function Example(args) {
    const id = useId();
    return (
      <div className="grid w-64 max-w-[85vw] gap-2">
        <Label {...args} htmlFor={id} />
        <Input id={id} placeholder="Ví dụ 4C1" />
      </div>
    );
  },
} satisfies Meta<typeof Label>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  name: "Nhãn liên kết với ô nhập",
};
