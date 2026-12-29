import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowUpIcon, Download } from "lucide-react";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";

const meta = {
  title: "UI/Button",
  component: Button,
  parameters: { layout: "centered" },
  args: {
    variant: "default",
    size: "default",
    disabled: false,
    children: "Button",
  },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "outline",
        "secondary",
        "ghost",
        "destructive",
        "link",
      ],
    },
    size: {
      control: "select",
      options: [
        "xs",
        "sm",
        "default",
        "lg",
        "icon-xs",
        "icon-sm",
        "icon",
        "icon-lg",
      ],
    },
    children: { control: "text" },
    disabled: { control: "boolean" },
    render: { control: false },
  },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Demo: Story = {
  name: "Mẫu shadcn/ui",
  args: { variant: "outline" },
  render: ({ size, children, ...props }) => (
    <div className="flex flex-wrap items-center gap-2 md:flex-row">
      <Button {...props} size={size}>
        {children}
      </Button>
      <Button {...props} size="icon" aria-label="Submit">
        <ArrowUpIcon />
      </Button>
    </div>
  ),
};
export const Default: Story = {};
export const Outline: Story = { args: { variant: "outline" } };
export const Secondary: Story = { args: { variant: "secondary" } };
export const Ghost: Story = { args: { variant: "ghost" } };
export const Destructive: Story = {
  args: { variant: "destructive", children: "Xóa tệp" },
};
export const Link: Story = {
  args: { variant: "link", children: "Xem chi tiết" },
};
export const Icon: Story = {
  args: { variant: "outline", size: "icon", "aria-label": "Gửi" },
  render: (args) => (
    <Button {...args}>
      <ArrowUpIcon />
    </Button>
  ),
};
export const WithIcon: Story = {
  args: { children: "Tải báo giảng" },
  render: ({ children, ...args }) => (
    <Button {...args}>
      <Download data-icon="inline-start" />
      {children}
    </Button>
  ),
};
export const Loading: Story = {
  args: { disabled: true, children: "Đang lưu…" },
  render: ({ children, ...args }) => (
    <Button {...args} aria-busy>
      <Spinner aria-hidden data-icon="inline-start" />
      {children}
    </Button>
  ),
};
export const Sizes: Story = {
  render: ({ size: _, ...args }) => (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {(["xs", "sm", "default", "lg"] as const).map((size) => (
        <Button key={size} {...args} size={size} />
      ))}
    </div>
  ),
};
