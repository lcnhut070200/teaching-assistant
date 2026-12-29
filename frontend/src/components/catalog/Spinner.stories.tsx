import type { Meta, StoryObj } from "@storybook/react-vite";
import { Spinner } from "../ui/spinner";
const meta = {
  title: "UI/Spinner",
  component: Spinner,
  parameters: { layout: "centered" },
  args: { "aria-label": "Đang tải giáo án", className: "size-5" },
  argTypes: {
    className: {
      name: "Kích thước",
      options: ["size-4", "size-5", "size-8"],
      control: "radio",
    },
  },
} satisfies Meta<typeof Spinner>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Đang tải" };
export const Large: StoryObj<typeof meta> = {
  name: "Cỡ lớn",
  args: { className: "size-8" },
};
