import type { Meta, StoryObj } from "@storybook/react-vite";
import { Separator } from "../ui/separator";
const meta = {
  title: "UI/Separator",
  component: Separator,
  parameters: { layout: "centered" },
  args: { orientation: "horizontal" },
  argTypes: {
    orientation: { control: "radio", options: ["horizontal", "vertical"] },
  },
  render: (args) => (
    <div
      className={
        args.orientation === "vertical"
          ? "flex h-5 items-center gap-4 text-sm"
          : "grid w-56 gap-3 text-sm"
      }
    >
      Khối 4<Separator {...args} />
      Tuần 15
    </div>
  ),
} satisfies Meta<typeof Separator>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Đường ngang" };
export const Vertical: StoryObj<typeof meta> = {
  name: "Đường dọc",
  args: { orientation: "vertical" },
};
