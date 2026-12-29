import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "../ui/input";
const meta = {
  title: "UI/Input",
  component: Input,
  parameters: { layout: "centered" },
  args: {
    placeholder: "Tìm giáo án theo tên bài…",
    type: "search",
    disabled: false,
    "aria-label": "Tìm giáo án",
    className: "w-72 max-w-[85vw]",
  },
  argTypes: {
    type: {
      control: "select",
      options: ["search", "text", "email", "password"],
    },
  },
} satisfies Meta<typeof Input>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Tìm giáo án" };
export const Disabled: Story = {
  name: "Đã khóa",
  args: { defaultValue: "Unit 9", disabled: true },
};
