import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "../ui/card";
const meta = {
  title: "UI/Card",
  component: Card,
  parameters: { layout: "centered" },
  args: { size: "default" },
  argTypes: { size: { options: ["default", "sm"], control: "radio" } },
  render: (args) => (
    <Card {...args} className="w-80 max-w-[85vw]">
      <CardHeader>
        <CardTitle>Báo giảng tuần 15</CardTitle>
        <CardDescription>14 – 18 tháng 12, 2026</CardDescription>
      </CardHeader>
      <CardContent>Khối 4 · Lớp 4C1 và 4C2</CardContent>
      <CardFooter>8 tiết dạy · 4 giáo án</CardFooter>
    </Card>
  ),
} satisfies Meta<typeof Card>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Tóm tắt tuần" };
export const Compact: StoryObj<typeof meta> = {
  name: "Thu gọn",
  args: { size: "sm" },
};
