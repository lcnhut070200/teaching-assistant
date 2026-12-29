import type { Meta, StoryObj } from "@storybook/react-vite";
import { Textarea } from "../ui/textarea";
const meta = {
  title: "UI/Textarea",
  component: Textarea,
  parameters: { layout: "centered" },
  args: {
    "aria-label": "Ghi chú",
    placeholder: "Ghi lại thay đổi lịch dạy trong tuần…",
    disabled: false,
    rows: 4,
    className: "w-80 max-w-[85vw] resize-y",
  },
} satisfies Meta<typeof Textarea>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Ghi chú" };
export const Disabled: Story = {
  name: "Đã khóa",
  args: {
    disabled: true,
    defaultValue: "Lớp 4C1 chuyển sang tiết 2 sáng thứ Tư.",
  },
};
