import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "../ui/badge";
const meta = {
  title: "UI/Badge",
  component: Badge,
  parameters: { layout: "centered" },
  argTypes: {
    variant: {
      options: [
        "default",
        "secondary",
        "outline",
        "destructive",
        "ghost",
        "link",
      ],
      control: "select",
    },
  },
  args: { variant: "default", children: "Đã xác nhận" },
} satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Variants: Story = {
  name: "Mẫu shadcn/ui",
  render: () => (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {(
        ["default", "secondary", "destructive", "outline", "ghost"] as const
      ).map((variant) => (
        <Badge key={variant} variant={variant}>
          {variant[0].toUpperCase() + variant.slice(1)}
        </Badge>
      ))}
    </div>
  ),
};
export const Default: Story = { name: "Đã xác nhận" };
export const Draft: Story = {
  name: "Xem trước",
  args: { variant: "secondary", children: "Xem trước" },
};
export const Missing: Story = {
  name: "Thiếu tệp",
  args: { variant: "destructive", children: "Thiếu giáo án" },
};
