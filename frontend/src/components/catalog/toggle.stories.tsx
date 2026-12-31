import type { Meta, StoryObj } from "@storybook/react-vite";
import { Toggle } from "../ui/toggle";

const meta = {
  title: "UI/Toggle",
  component: Toggle,
  parameters: { layout: "centered" },
  args: { children: "Đánh dấu", variant: "outline" },
} satisfies Meta<typeof Toggle>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
