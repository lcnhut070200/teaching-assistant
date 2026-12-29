import { useId } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "../ui/checkbox";
import { Label } from "../ui/label";
const meta = {
  title: "UI/Checkbox",
  component: Checkbox,
  parameters: { layout: "centered" },
  args: { disabled: false },
  render: function Example(args) {
    const id = useId();
    return (
      <div className="flex items-center gap-3">
        <Checkbox {...args} id={id} />
        <Label className="leading-snug" htmlFor={id}>
          Dùng mẫu Word của trường
        </Label>
      </div>
    );
  },
} satisfies Meta<typeof Checkbox>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Tùy chọn" };
export const Disabled: Story = {
  name: "Đã khóa",
  args: { defaultChecked: true, disabled: true },
};
